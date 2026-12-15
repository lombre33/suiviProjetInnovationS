/**
 * Non-regression suite: mesure de la structure de Projets (js/core/structure-audit.js, moteur de lecture seule) — demande d'Antoine
 * du 07/12/2026 (point 13) : savoir, dans son vrai document, ce qui n'est pas encore proprement stocké dans la table Projets (parent non rempli,
 * homonymes que rien ne relie, dates et bailleurs qui se contredisent…), sans jamais rien écrire ni afficher une personne.
 */
(function () {
  'use strict';

  const SA = () => window.StructureAudit;
  async function ensure() {
    if (window.StructureAudit) return;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '../js/core/structure-audit.js';
      script.onload = resolve; script.onerror = () => reject(new Error('structure-audit.js introuvable'));
      document.head.appendChild(script);
    });
  }

  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const D1 = day(2025, 1, 15), D0 = day(2024, 1, 10), DLIMIT = day(2027, 3, 1), DEND = day(2025, 12, 31);
  // Un mini-document au format de docApi.fetchTable (colonnes → tableaux). Une ligne = un objet ; les colonnes absentes d'une ligne valent vide.
  const TEXT_COLS = ['Acronyme', 'Projet', 'Type_projet', 'Bailleur', 'prolongation_numeroDecisionInitial', 'numero_descisions_OLD'];
  const table = (rows, columns) => { const out = { id: rows.map(row => row.id) }; columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? (TEXT_COLS.includes(col) ? '' : 0) : row[col])); }); return out; };
  const PROJET_COLS = ['Acronyme', 'Projet', 'Type_projet', 'Programme', 'Projet_Parent_le_cas_echeant_', 'Instance_ratachee', 'Instance_ratache_date', 'Date_debut_Projet', 'Date_de_fin_Projet', 'Date_limite_financement',
    'prolongation_DateCTOInitial', 'prolongation_numeroDecisionInitial', 'numero_descisions_OLD', 'Ligne_OPE', 'Bailleur'];
  const PROJETS = () => table([
    { id: 1, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1, Instance_ratachee: 5, Instance_ratache_date: D1, Date_debut_Projet: D1, Ligne_OPE: ['L', 10] },
    { id: 2, Acronyme: 'ALPHA', Type_projet: 'reattribution', Programme: 1, Projet_Parent_le_cas_echeant_: 1, prolongation_DateCTOInitial: D0, Ligne_OPE: ['L', 10] },
    { id: 3, Acronyme: 'BETA', Type_projet: 'prolongation', Programme: 1, prolongation_numeroDecisionInitial: 'D-1' },
    { id: 4, Acronyme: 'GAMMA', Type_projet: 'Projet', Programme: 1 },
    { id: 5, Acronyme: 'GAMMA', Type_projet: 'Projet', Programme: 1 },
    { id: 6, Acronyme: 'DELTA', Type_projet: 'Projet', Programme: 1, Projet_Parent_le_cas_echeant_: 6 },
    { id: 7, Acronyme: 'EPS', Type_projet: 'Projet', Programme: 1, Projet_Parent_le_cas_echeant_: 8 },
    { id: 8, Acronyme: 'EPS-BIS', Type_projet: 'Projet', Programme: 1, Projet_Parent_le_cas_echeant_: 7 },
    { id: 9, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1, Projet_Parent_le_cas_echeant_: 1 },
    { id: 10, Acronyme: 'ETA', Type_projet: 'Projet', Programme: 2, Projet_Parent_le_cas_echeant_: 1 },
    { id: 11, Acronyme: 'THETA', Type_projet: 'Projet', Programme: 1, Instance_ratachee: 6, Instance_ratache_date: D1, Date_debut_Projet: day(2025, 3, 1), Date_limite_financement: DLIMIT, Ligne_OPE: ['L', 20], Bailleur: 'Idex', Date_de_fin_Projet: DEND },
    { id: 12, Acronyme: 'IOTA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 20], Bailleur: 'InnovationS' },
    { id: 13, Acronyme: 'KAPPA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 30] },
    { id: 14, Acronyme: 'LAMBDA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 30] },
    { id: 15, Acronyme: '[à compléter]', Type_projet: 'Projet', Programme: 1 },
    { id: 16, Acronyme: '[à compléter]', Type_projet: 'Projet', Programme: 1 }
  ], PROJET_COLS);
  const LIGNES = () => ({
    id: [10, 20, 30], N_OPE: ['OPE-2024-0001', 'OPE-2024-0020', 'OPE-2024-0030'], Type_ligne_OPE: ['', '', 'RH'], Date_fin_OPE: [0, DEND, 0],
    Bailleur: [['L'], ['L', 1], ['L']]
  });
  const PROGRAMMES = () => ({ id: [1, 2], Programme: ['Booster', 'Ingénierie'] });
  const GRANDS = () => ({ id: [1, 2], Nom: ['InnovationS', 'IdEx'] });
  const META = () => ({
    tables: { id: [1, 2], tableId: ['Projets', 'Notifications'] },
    columns: {
      id: [11, 12, 13, 14, 15, 16, 21],
      parentId: [1, 1, 1, 1, 1, 1, 2],
      colId: ['Projet_Parent_le_cas_echeant_', 'Acronyme', 'remplissage_automatique_Notifications', 'Duplica_dans_Projet', 'Part_Idex', 'Type_projet', 'Duplica_dans_Projet'],
      type: ['Ref:Projets', 'Text', 'Ref:Notifications', 'Bool', 'Int', 'Choice', 'Bool'],
      isFormula: [false, false, false, true, false, false, true],
      formula: ['', '', 'return Notifications.lookupOrAddDerived(Projet=$Projet) if $Projet else None', 'return len(Projets.lookupRecords(Projet=$Projet)) > 1', '', '', 'return len(Notifications.lookupRecords(Projet=$Projet)) > 1'],
      visibleCol: [12, 0, 0, 0, 0, 0, 0]
    }
  });
  const run = overrides => SA().analyse(Object.assign({ projets: PROJETS(), lignes: LIGNES(), programmes: PROGRAMMES(), grands: GRANDS(), meta: META(), at: Date.UTC(2026, 11, 7, 12) }, overrides || {}));
  const item = (result, key) => result.checks.find(check => check.key === key);

  describe('Mesure de la structure — règles', function () {
    it('le module est chargé', async function () { await ensure(); assertTrue(!!SA()); });

    it('lignes rattachées : la part de lignes qui ont un parent, et la hauteur des chaînes', function () {
      const fill = item(run(), 'parent-fill');
      assertEqual(fill.count, 6, 'lignes 2, 6, 7, 8, 9, 10 ont un parent rempli');
      assertEqual(fill.of, 16);
      assertEqual(fill.level, 'info');
    });

    it('réattribution ou prolongation sans parent : le Type dit « suite de », le parent manque', function () {
      const found = item(run(), 'derived-no-parent');
      assertEqual(found.count, 1, 'BETA (prolongation) n\'a pas de parent ; la réattribution ALPHA en a un');
      assertEqual(found.of, 2, 'deux lignes dérivées');
      assertEqual(found.examples[0].label, 'BETA');
      assertEqual(found.level, 'warn');
    });

    it('un Arrêt (Type « Arret », 15/12/2026) est un projet fils : sans parent il est compté avec les prolongations et réattributions, rattaché il ne l\'est pas ; un projet ordinaire sans parent ne l\'est jamais', function () {
      const projets = table([
        { id: 1, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1 },
        { id: 2, Acronyme: 'ALPHA-STOP', Type_projet: 'Arret', Programme: 1 },
        { id: 3, Acronyme: 'BETA', Type_projet: 'prolongation', Programme: 1 },
        { id: 4, Acronyme: 'GAMMA-STOP', Type_projet: 'Arret', Programme: 1, Projet_Parent_le_cas_echeant_: 1 },
        { id: 5, Acronyme: 'DELTA-STOP', Type_projet: 'Arrêt', Programme: 1 }
      ], PROJET_COLS);
      const found = item(run({ projets }), 'derived-no-parent');
      assertEqual(found.count, 3, 'deux Arrêts (« Arret » et « Arrêt ») et la prolongation, sans parent');
      assertEqual(found.of, 4, 'les quatre lignes qui exigent un parent');
      assertDeepEqual(found.examples.map(example => example.label).sort(), ['ALPHA-STOP', 'BETA', 'DELTA-STOP']);
    });

    it('homonymes que rien ne relie : GAMMA ×2 sans parent ; ALPHA ×3 est relié ; les acronymes génériques « [à compléter] » ne comptent pas', function () {
      const found = item(run(), 'homonyms-unlinked');
      assertEqual(found.count, 1, 'un seul groupe non relié : GAMMA');
      assertEqual(found.of, 2, 'deux groupes d\'homonymes : ALPHA et GAMMA');
      assertEqual(found.examples[0].label, 'GAMMA');
    });

    it('« à qualifier » : un parent de même nom et un Type resté « Projet » ; une réattribution déjà qualifiée n\'en est pas une', function () {
      const found = item(run(), 'to-qualify');
      assertEqual(found.count, 1, 'la ligne 9 (ALPHA, Type Projet, parent ALPHA)');
      assertEqual(found.examples[0].label, 'ALPHA');
      assertTrue(found.examples[0].note.includes('ALPHA'), 'dit de quel parent il s\'agit');
    });

    it('parent invalide : sur soi-même, boucle, autre programme (chaque ligne comptée une fois)', function () {
      const found = item(run(), 'parent-invalid');
      assertEqual(found.count, 4, 'DELTA (soi-même), EPS et EPS-BIS (boucle), ETA (autre programme)');
      assertTrue(found.note.includes('sur soi-même 1') && found.note.includes('boucle 2') && found.note.includes('autre programme 1'), found.note);
    });

    it('un parent qui n\'existe plus est signalé « absent »', function () {
      const projets = PROJETS();
      projets.Projet_Parent_le_cas_echeant_[projets.id.indexOf(4)] = 999;
      const found = item(run({ projets }), 'parent-invalid');
      assertTrue(found.note.includes('absent 1'), found.note);
    });

    it('OPE portée par des lignes sans lien : THETA et IOTA ; ALPHA et sa réattribution (même racine) et l\'OPE de type RH ne comptent pas', function () {
      const found = item(run(), 'ope-shared');
      assertEqual(found.count, 1);
      assertEqual(found.of, 2, 'deux OPE partagées hors RH : celle d\'ALPHA et celle de THETA / IOTA');
      assertEqual(found.examples[0].label, 'OPE-2024-0020');
      assertTrue(found.examples[0].note.includes('THETA') && found.examples[0].note.includes('IOTA'));
    });

    it('date d\'origine ≠ instance du parent, ligne dérivée sans date d\'origine, date d\'origine sans parent', function () {
      const result = run();
      assertEqual(item(result, 'origin-date-differs').count, 1, 'la réattribution ALPHA a D0, son parent est à D1');
      assertEqual(item(result, 'derived-no-origin').count, 1, 'BETA n\'a pas de date d\'origine');
      assertEqual(item(result, 'origin-no-parent').count, 0);
      const projets = PROJETS();
      projets.prolongation_DateCTOInitial[projets.id.indexOf(4)] = D0;
      assertEqual(item(run({ projets }), 'origin-no-parent').count, 1, 'GAMMA a une date d\'origine mais aucun parent');
    });

    it('N° de décision d\'origine en texte : compté, jamais écrit', function () {
      assertEqual(item(run(), 'decision-text').count, 1);
      assertEqual(item(run(), 'decision-text').level, 'info');
    });

    it('dates : début saisi ≠ instance, sans instance, fin saisie, date limite ≠ fin d\'OPE', function () {
      const result = run();
      const start = item(result, 'start-differs');
      assertEqual(start.count, 1, 'THETA : début saisi le 01/03, instance le 15/01');
      assertEqual(start.of, 2, 'deux lignes ont un début saisi');
      assertEqual(item(result, 'no-instance').count, 14, 'seules ALPHA et THETA ont une instance');
      assertEqual(item(result, 'end-project').count, 1);
      const gap = item(result, 'limit-vs-end');
      assertEqual(gap.count, 1, 'THETA : date limite en mars 2027, fin d\'OPE fin 2025');
      assertEqual(gap.of, 1);
    });

    it('bailleur : le choix saisi dans Projets contre la liste de Grands programmes de la ligne OPE', function () {
      const found = item(run(), 'bailleur-differs');
      assertEqual(found.count, 1, 'THETA dit Idex, l\'OPE dit InnovationS');
      assertEqual(found.of, 2, 'THETA et IOTA ont les deux');
      assertEqual(found.examples[0].label, 'THETA');
      assertTrue(found.examples[0].note.includes('Idex') && found.examples[0].note.includes('InnovationS'));
    });

    it('colonnes : type et colonne affichée de « Projet parent », valeur par défaut de la notification, formules « doublon par nom »', function () {
      const result = run();
      const parent = item(result, 'parent-type');
      assertEqual(parent.level, 'info');
      assertTrue(parent.note.includes('Ref:Projets') && parent.note.includes('affiche Acronyme'), parent.note);
      assertEqual(item(result, 'notif-default').count, 1, 'le nom du projet sert de clé');
      assertEqual(item(result, 'duplica').count, 2, 'Projets et Notifications');
      assertTrue(item(result, 'types').note.includes('Part_Idex : Int'));
    });

    it('une notification créée avec l\'identifiant de ligne n\'est pas signalée', function () {
      const meta = META();
      meta.columns.formula[2] = 'return Notifications.lookupOrAddDerived(Projet=$id)';
      assertEqual(item(run({ meta }), 'notif-default').count, 0);
    });

    it('un parent saisi en texte (colonne devenue Texte) est signalé', function () {
      const projets = PROJETS();
      projets.Projet_Parent_le_cas_echeant_[projets.id.indexOf(4)] = 'ALPHA';
      assertEqual(item(run({ projets }), 'parent-text').count, 1);
    });

    it('ce qui est illisible ou absent est dit « non mesurable », jamais deviné', function () {
      const result = run({ lignes: null, meta: null, programmes: null });
      assertEqual(item(result, 'ope-shared').level, 'na');
      assertEqual(item(result, 'limit-vs-end').level, 'na');
      assertEqual(item(result, 'bailleur-differs').level, 'na');
      assertEqual(item(result, 'meta').level, 'na');
      assertTrue(result.unavailable.lignes && result.unavailable.meta && result.unavailable.programmes);
      const projets = PROJETS(); delete projets.Projet_Parent_le_cas_echeant_;
      const noParent = run({ projets });
      assertEqual(item(noParent, 'parent-column').level, 'na', 'colonne Projet parent absente');
      assertEqual(item(noParent, 'derived-no-parent'), undefined, 'aucune mesure de parent sans la colonne');
    });

    it('un document sans aucun défaut ne signale rien : tout est « rien à signaler »', function () {
      const projets = table([
        { id: 1, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1, Instance_ratachee: 5, Instance_ratache_date: D1, Ligne_OPE: ['L', 10] },
        { id: 2, Acronyme: 'ALPHA', Type_projet: 'reattribution', Programme: 1, Projet_Parent_le_cas_echeant_: 1, prolongation_DateCTOInitial: D1, Ligne_OPE: ['L', 10] }
      ], PROJET_COLS);
      const meta = META(); meta.columns.formula[2] = ''; meta.columns.colId[3] = 'Autre'; meta.columns.colId[6] = 'Autre';
      const result = run({ projets, lignes: { id: [10], N_OPE: ['OPE-1'], Type_ligne_OPE: [''], Date_fin_OPE: [0], Bailleur: [['L']] }, meta });
      assertEqual(result.counts.warn, 0, result.checks.filter(check => check.level === 'warn').map(check => check.key).join(', '));
    });
  });

  describe('Mesure de la structure — rapport', function () {
    const report = () => SA().reportLines(run()).join('\n');

    it('dit que rien n\'est modifié, compte les lignes et range les mesures par famille', function () {
      const text = report();
      assertTrue(text.includes('Lecture seule : rien n\'a été modifié'));
      assertTrue(text.includes('16 lignes de Projets lues, 3 lignes OPE'));
      ['LIEN ENTRE LIGNES', 'DÉCISION D\'ORIGINE', 'DATES', 'BAILLEUR', 'COLONNES'].forEach(family => assertTrue(text.includes(family), `famille ${family}`));
      assertTrue(text.includes('⚠ Réattribution, prolongation ou arrêt sans parent : 1 / 2'));
      assertTrue(text.includes('- BETA · Prolongation · Booster (#3)'), 'exemple : acronyme, type, programme, numéro de ligne');
    });

    it('jamais une personne ni une adresse : seulement des acronymes de projets', function () {
      const projets = PROJETS();
      projets.Projet = projets.Projet.map(() => 'Titre confidentiel');
      const text = SA().reportLines(run({ projets })).join('\n');
      assertFalse(text.includes('Titre confidentiel'), 'les titres ne sortent pas du rapport quand l\'acronyme existe');
      assertFalse(/@/.test(text), 'aucune adresse');
      assertTrue(text.includes('ni personne, ni adresse'));
    });

    it('pas de mesure : une invitation, pas un rapport vide', function () {
      assertTrue(SA().reportLines(null)[0].includes('rien de mesuré'));
    });

    it('aucune ligne du rapport ne dépasse la largeur du panneau, et la coupure ne perd rien', function () {
      const names = Array.from({ length: 12 }, (_, i) => `Table_${i}.Colonne`);
      const parts = SA()._wrap('  · Colonnes qui pointent vers Projets : ' + names.join(' · '));
      assertTrue(parts.length > 1 && parts.every(part => part.length <= 92), parts.map(part => part.length).join(','));
      names.forEach(name => assertTrue(parts.join('').includes(name), `${name} conservé`));
      const real = SA().reportLines(run()).join('\n').split('\n');
      assertEqual(real.filter(line => line.length > 92).length, 0, real.filter(line => line.length > 92).join(' | '));
    });

    it('limite les exemples et dit combien d\'autres', function () {
      const rows = [];
      for (let i = 1; i <= 12; i += 1) rows.push({ id: i, Acronyme: `D${i}`, Type_projet: 'prolongation', Programme: 1 });
      const projets = table(rows, PROJET_COLS);
      const text = SA().reportLines(run({ projets, lignes: null })).join('\n');
      assertTrue(text.includes('Réattribution, prolongation ou arrêt sans parent : 12 / 12'));
      assertTrue(text.includes('… et 4 autres'), 'huit exemples, puis le reste en nombre');
    });
  });

  describe('Mesure de la structure — doublons (point 14, 07/12)', function () {
    const DUP_COLS = PROJET_COLS.concat(['c2025_M10_Fonctionnement']);
    // Un document d'import répété : ALPHA ×3 (même OPE + une ligne vide), BETA ×2 (mêmes montants), GAMMA ×2 (rien en commun), IOTA ×2 (vides),
    // un projet de même nom mais autre Type (DELTA), un autre programme (ETA), deux noms contenus l'un dans l'autre (FABLAB COHABIT, ZETA STUDIO).
    const DUPS = () => table([
      { id: 1, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 5000, Instance_ratachee: 5 },
      { id: 2, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] },
      { id: 3, Acronyme: 'ALPHA', Type_projet: 'Projet', Programme: 1 },
      { id: 4, Acronyme: 'BETA', Type_projet: 'Projet', Programme: 1, c2025_M10_Fonctionnement: 7000 },
      { id: 5, Acronyme: 'BETA', Type_projet: 'Projet', Programme: 1, c2025_M10_Fonctionnement: 7000 },
      { id: 6, Acronyme: 'GAMMA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 50], c2025_M10_Fonctionnement: 100 },
      { id: 7, Acronyme: 'GAMMA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 51], c2025_M10_Fonctionnement: 200 },
      { id: 8, Acronyme: 'DELTA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 60] },
      { id: 9, Acronyme: 'DELTA', Type_projet: 'reattribution', Programme: 1, Projet_Parent_le_cas_echeant_: 8, Ligne_OPE: ['L', 60] },
      { id: 10, Acronyme: 'FABLAB COHABIT', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 20] },
      { id: 11, Acronyme: 'FABLAB COHABIT EMPLOI ETUDIANT', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 20] },
      { id: 12, Acronyme: 'ZETA STUDIO', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 30] },
      { id: 13, Acronyme: 'ZETA STUDIO TECHNICIEN', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 30] },
      { id: 14, Acronyme: 'ETA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 40] },
      { id: 15, Acronyme: 'ETA', Type_projet: 'Projet', Programme: 2, Ligne_OPE: ['L', 40] },
      { id: 16, Acronyme: 'THETA', Type_projet: 'Projet', Programme: 1 },
      { id: 17, Acronyme: 'THETA', Type_projet: 'prolongation', Programme: 1 },
      { id: 18, Acronyme: 'IOTA', Type_projet: 'Projet', Programme: 1 },
      { id: 19, Acronyme: 'IOTA', Type_projet: 'Projet', Programme: 1 }
    ], DUP_COLS);
    const DUP_LIGNES = () => ({ id: [10, 20, 30, 40, 50, 51, 60], N_OPE: ['OPE-1', 'OPE-2', 'OPE-RH', 'OPE-4', 'OPE-5', 'OPE-6', 'OPE-7'], Type_ligne_OPE: ['', '', 'RH', '', '', '', ''], Date_fin_OPE: [0, 0, 0, 0, 0, 0, 0], Bailleur: [['L'], ['L'], ['L'], ['L'], ['L'], ['L'], ['L']] });
    // Notifications.Projet (Ref) : la ligne 2 d'ALPHA en porte 3, la ligne 1 une ; Instance_Points.Projets (RefList) vise BETA #4.
    const INCOMING = () => [
      { table: 'Notifications', column: 'Projet', values: [2, 2, 2, 1, 0] },
      { table: 'Instance_Points', column: 'Projets', values: [['L', 4], ['L'], ['L', 8, 9]] }
    ];
    const dup = overrides => run(Object.assign({ projets: DUPS(), lignes: DUP_LIGNES(), incoming: INCOMING(), incomingFailed: [] }, overrides || {}));

    it('doublons quasi sûrs : même nom, même Type, même OPE ou mêmes montants ; la ligne gardée est celle que le plus de références visent', function () {
      const found = item(dup(), 'dup-sure');
      assertEqual(found.count, 2, 'ALPHA (même OPE) et BETA (mêmes montants)');
      assertEqual(found.of, 7, 'sept noms portés par plusieurs lignes');
      assertEqual(found.clusters[0].ids[0], 2, 'ALPHA : la ligne 2 porte 3 notifications, la ligne 1 une seule');
      assertEqual(found.clusters[0].ids.slice().sort().join(','), '1,2');
      assertEqual(found.clusters[0].signals.join(','), 'même OPE');
      assertEqual(found.clusters[1].signals.join(','), 'mêmes montants');
      assertTrue(found.examples[0].note.startsWith('#2 garder · #1'), found.examples[0].note);
      assertEqual(found.note, '4 lignes, dont 2 en trop');
      assertEqual(found.level, 'warn');
    });

    it('une réattribution ou une prolongation de même nom n\'est pas un doublon ; un autre programme non plus', function () {
      const result = dup();
      const every = ['dup-sure', 'dup-shell', 'dup-same', 'dup-near'].flatMap(key => item(result, key).clusters.flatMap(cluster => cluster.ids));
      [8, 9, 16, 17].forEach(id => assertFalse(every.includes(id), `la ligne ${id} (Type différent) n'est pas un doublon`));
      [14, 15].forEach(id => assertFalse(every.includes(id), `la ligne ${id} (programmes différents) n'est pas un doublon`));
    });

    it('une ligne rattachée à la même racine n\'est jamais un doublon de son parent', function () {
      const projets = DUPS();
      projets.Projet_Parent_le_cas_echeant_[projets.id.indexOf(2)] = 1;
      const found = item(dup({ projets }), 'dup-sure');
      assertEqual(found.clusters.filter(cluster => cluster.ids.includes(1) && cluster.ids.includes(2)).length, 0, 'ALPHA 2 est rattachée à ALPHA 1');
    });

    it('lignes vides : sans OPE, montant, instance ni référence, face à une ligne fournie ou à d\'autres lignes vides', function () {
      const found = item(dup(), 'dup-shell');
      assertEqual(found.count, 2, 'ALPHA #3 face à la ligne gardée, et IOTA ×2');
      const alpha = found.clusters.find(cluster => cluster.ids.includes(3));
      assertEqual(alpha.ids[0], 2, 'la ligne gardée est la plus fournie du groupe');
      assertEqual(alpha.ids.join(','), '2,3');
      assertEqual(found.clusters.find(cluster => cluster.ids.includes(18)).ids.join(','), '18,19', 'deux lignes vides : la plus ancienne reste');
      assertEqual(found.note, '4 lignes, dont 2 en trop');
    });

    it('une ligne qui porte une notification n\'est pas vide', function () {
      const incoming = INCOMING(); incoming[0].values.push(3);
      const found = item(dup({ incoming }), 'dup-shell');
      assertFalse(found.clusters.some(cluster => cluster.ids.includes(3)), 'ALPHA #3 a maintenant une notification');
      assertEqual(item(dup({ incoming }), 'dup-same').count, 1, 'et elle reste signalée comme ligne de même nom : GAMMA seul ; ALPHA est déjà un doublon');
    });

    it('même nom, même Type, rien en commun : à regarder', function () {
      const found = item(dup(), 'dup-same');
      assertEqual(found.count, 1);
      assertEqual(found.examples[0].label, 'GAMMA');
    });

    it('un même acronyme sur plusieurs lignes est un signal, même quand les titres, les OPE et les montants diffèrent : les trois « NanoVectors » d\'Antoine ressortent « à vérifier » (aucun faux négatif ; « Pas un doublon » écarte les faux positifs)', function () {
      // Le cas réel (Antoine, 07/12 14:53) : trois lignes d'acronyme « NanoVectors », chacune rapprochée par son N° OPE d'un projet différent de l'export (NanOVEctors_Lysoso 13 000, NLOptics, Nouvelles céramiques 14 000). Un vrai doublon.
      const nano = table([
        { id: 1, Acronyme: 'NanoVectors', Projet: 'NanOVEctors_Lysoso', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 13000 },
        { id: 2, Acronyme: 'NanoVectors', Projet: 'NLOptics', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 11] },
        { id: 3, Acronyme: 'NanoVectors', Projet: 'Nouvelles céramiques', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 12], c2025_M10_Fonctionnement: 14000 }
      ], DUP_COLS);
      const out = dup({ projets: nano });
      const same = item(out, 'dup-same');
      assertTrue(!!same && same.count === 1, 'un groupe « à vérifier »');
      assertEqual(same.clusters[0].ids.slice().sort((a, b) => a - b).join(','), '1,2,3', 'les trois lignes dans le même groupe');
      // « 2025_VAGUE 2_IDE AGEN_CEREMONIE DIPLOME » / « … LP » : mêmes acronyme et OPE, titres presque identiques = quasi sûr.
      const withOpe = table([
        { id: 8, Acronyme: 'IDE AGEN', Projet: '2025_VAGUE 2_IDE AGEN_CEREMONIE DIPLOME', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 275] },
        { id: 9, Acronyme: 'IDE AGEN', Projet: '2025_VAGUE 2_IDE AGEN_CEREMONIE DIPLOME LP', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 275] }
      ], DUP_COLS);
      assertEqual(item(dup({ projets: withOpe }), 'dup-sure').count, 1, 'même OPE : doublon quasi sûr');
      // Acronymes différents, même titre : un doublon aussi ; un titre vide ne départage pas.
      const sameTitle = table([
        { id: 4, Acronyme: 'FL3', Projet: 'Poste technicien 1', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] },
        { id: 5, Acronyme: 'FL5', Projet: 'Poste technicien 1', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] }
      ], DUP_COLS);
      assertEqual(item(dup({ projets: sameTitle }), 'dup-sure').count, 1, 'même titre, même OPE');
      const noTitle = table([
        { id: 6, Acronyme: 'ECO', Projet: '', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] },
        { id: 7, Acronyme: 'ECO', Projet: 'Écologie', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] }
      ], DUP_COLS);
      assertEqual(item(dup({ projets: noTitle }), 'dup-sure').count, 1, 'un titre vide ne départage pas');
    });

    it('nom contenu dans un autre sur la même OPE ; l\'OPE RH est dite', function () {
      const found = item(dup(), 'dup-near');
      assertEqual(found.count, 2, 'FABLAB COHABIT / … EMPLOI ETUDIANT et ZETA STUDIO / … TECHNICIEN');
      const signals = found.clusters.map(cluster => cluster.signals.join(','));
      assertTrue(signals.includes('même OPE') && signals.includes('même OPE (RH)'), signals.join(' | '));
    });

    it('les acronymes trop courts ne sont pas des noms contenus (« ALPHA » dans « ALPHA 2 » compte, « IA » non)', function () {
      const projets = table([
        { id: 1, Acronyme: 'IA', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] },
        { id: 2, Acronyme: 'IA EDU NUMERIQUE', Type_projet: 'Projet', Programme: 1, Ligne_OPE: ['L', 10] }
      ], DUP_COLS);
      assertEqual(item(dup({ projets }), 'dup-near').count, 0);
    });

    it('lignes en trop et références à reporter : seulement ce qui est sur les lignes qui disparaîtraient', function () {
      const result = dup();
      assertEqual(item(result, 'dup-extra').count, 4, '2 doublons + 2 lignes vides');
      assertEqual(item(result, 'dup-extra').level, 'info');
      const refs = item(result, 'dup-refs');
      assertEqual(refs.count, 1, 'une notification sur ALPHA #1 serait à reporter sur #2 ; #3 n\'en porte aucune');
      assertTrue(refs.note.includes('Notifications 1'), refs.note);
      const columns = item(result, 'dup-columns');
      assertTrue(columns.note.includes('Notifications.Projet') && columns.note.includes('Instance_Points.Projets'), 'dit quelles colonnes ont été lues : ' + columns.note);
    });

    it('références illisibles ou métadonnées absentes : « non mesurable », jamais deviné', function () {
      const noMeta = dup({ incoming: null });
      assertEqual(item(noMeta, 'dup-shell').level, 'na');
      assertEqual(item(noMeta, 'dup-refs').level, 'na');
      assertEqual(item(noMeta, 'dup-sure').count, 2, 'les doublons par OPE et montants ne dépendent pas des références');
      const failed = item(dup({ incomingFailed: ['Postes2'] }), 'dup-columns');
      assertTrue(failed.note.includes('illisibles : Postes2'), failed.note);
    });

    it('sans table Lignes_OPE : les doublons par montants restent mesurés', function () {
      const found = item(dup({ lignes: null }), 'dup-sure');
      assertEqual(found.count, 2, 'l\'OPE partagée se lit dans Projets lui-même');
    });

    it('le rapport range les doublons dans leur famille, la ligne gardée en premier, sans numéro en double', function () {
      const text = SA().reportLines(dup()).join('\n');
      assertTrue(text.includes('DOUBLONS'), 'famille Doublons');
      assertTrue(text.includes('⚠ Doublons quasi sûrs : 2 / 7 — 4 lignes, dont 2 en trop'), text);
      assertTrue(text.includes('- ALPHA · Booster · #2 garder · #1 · même OPE\n'), 'une ligne par groupe, sans « (#2) » répété');
      assertTrue(text.includes('· Références à reporter : 1'), 'une description, pas une alerte');
    });
  });

  describe('Mesure de la structure — lecture du document', function () {
    function installDocument() {
      const meta = META();
      window.__mockSetTable('_grist_Tables', meta.tables);
      window.__mockSetTable('_grist_Tables_column', meta.columns);
      window.__mockSetTable('Projets', PROJETS());
      window.__mockSetTable('Lignes_OPE', LIGNES());
      window.__mockSetTable('Programmes', PROGRAMMES());
      window.__mockSetTable('Grands_Programmes', GRANDS());
    }

    it('une table illisible n\'empêche pas la mesure : Lignes_OPE absente = mesures « non mesurables »', async function () {
      await ensure();
      installDocument();
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === 'Lignes_OPE') return Promise.reject(new Error('Blocked by table read access rules')); return original.call(docApi, name, ...rest); };
      try {
        const result = await SA().measure();
        assertTrue(result.unavailable.lignes, 'table signalée illisible');
        assertEqual(item(result, 'ope-shared').level, 'na');
        assertEqual(item(result, 'homonyms-unlinked').count, 1, 'les mesures qui ne lisent que Projets continuent');
      } finally { docApi.fetchTable = original; }
    });

    it('Projets illisible : la mesure le dit, elle n\'invente rien', async function () {
      await ensure();
      installDocument();
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === 'Projets') return Promise.reject(new Error('Blocked')); return original.call(docApi, name, ...rest); };
      try {
        let message = '';
        try { await SA().measure(); } catch (err) { message = err.message; }
        assertTrue(message.includes('Projets illisible'), message);
      } finally { docApi.fetchTable = original; }
    });

    it('les colonnes de tout le document qui pointent vers Projets sont lues, les formules et la colonne « Projet parent » non', async function () {
      await ensure();
      installDocument();
      const meta = META();
      meta.tables.id.push(3); meta.tables.tableId.push('Instance_Points');
      ['id', 'parentId', 'colId', 'type', 'isFormula', 'formula', 'visibleCol'].forEach(key => meta.columns[key] = meta.columns[key].slice());
      [[31, 2, 'Projet', 'Ref:Projets', false], [32, 2, 'Projet_calcule', 'Ref:Projets', true], [33, 3, 'Projets', 'RefList:Projets', false]].forEach(([id, parentId, colId, type, isFormula]) => {
        meta.columns.id.push(id); meta.columns.parentId.push(parentId); meta.columns.colId.push(colId); meta.columns.type.push(type); meta.columns.isFormula.push(isFormula); meta.columns.formula.push(''); meta.columns.visibleCol.push(0);
      });
      window.__mockSetTable('_grist_Tables', meta.tables);
      window.__mockSetTable('_grist_Tables_column', meta.columns);
      const reads = [], docApi = window.grist.docApi, original = docApi.fetchTable;
      window.__mockSetTable('Notifications', { id: [1, 2, 3], Projet: [4, 4, 5], Projet_calcule: [4, 4, 4] });
      window.__mockSetTable('Instance_Points', { id: [1], Projets: [['L', 4, 5]] });
      docApi.fetchTable = function (name, ...rest) { reads.push(name); return original.call(docApi, name, ...rest); };
      try {
        const result = await SA().measure();
        assertTrue(reads.includes('Notifications') && reads.includes('Instance_Points'), 'tables qui pointent vers Projets : ' + reads.join(', '));
        assertEqual(reads.filter(name => name === 'Projets').length, 1, 'Projets n\'est lu qu\'une fois');
        const columns = item(result, 'dup-columns');
        assertTrue(columns.note.includes('Notifications.Projet') && columns.note.includes('Instance_Points.Projets'), columns.note);
        assertFalse(columns.note.includes('Projet_calcule'), 'une colonne formule n\'est pas reportable');
        assertEqual(result.unavailable.incoming, false);
      } finally { docApi.fetchTable = original; }
    });

    it('une table qui pointe vers Projets mais illisible est dite, le reste de la mesure continue', async function () {
      await ensure();
      installDocument();
      const meta = META();
      ['id', 'parentId', 'colId', 'type', 'isFormula', 'formula', 'visibleCol'].forEach(key => meta.columns[key] = meta.columns[key].slice());
      meta.columns.id.push(31); meta.columns.parentId.push(2); meta.columns.colId.push('Projet'); meta.columns.type.push('Ref:Projets'); meta.columns.isFormula.push(false); meta.columns.formula.push(''); meta.columns.visibleCol.push(0);
      window.__mockSetTable('_grist_Tables_column', meta.columns);
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === 'Notifications') return Promise.reject(new Error('Blocked by table read access rules')); return original.call(docApi, name, ...rest); };
      try {
        const result = await SA().measure();
        assertTrue(item(result, 'dup-columns').note.includes('illisibles : Notifications'), item(result, 'dup-columns').note);
        assertEqual(item(result, 'homonyms-unlinked').count, 1, 'les autres mesures continuent');
      } finally { docApi.fetchTable = original; }
    });
  });
})();
