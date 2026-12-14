/**
 * Non-regression suite : mesure des décisions d'instances (js/core/structure-audit.js, famille « Décisions d'instances ») — demande d'Antoine du 14/12/2026
 * (« est-ce que tu récupères les numéros de décision ? […] en ayant bien en tête la façon dont ils sont gérés dans le Grist : table suivi décisions instances
 * et numéro rattaché aux instances »), puis « Oui, lire puis te proposer » : on LIT d'abord `Suivi_Descisions_Instances` et on compte, sans rien écrire.
 *
 *  - les numéros du DERNIER envoi d'UB Invest (« N° décision » + « Détail des décisions ») sont relevés tels quels, sans doublon, un texte libre ou un JSON cassé ne fait rien ;
 *  - la table : nombre de décisions, colonnes (noms et types), projets reliés par `numero_decision`, décisions sans séance ;
 *  - combien de numéros d'UB Invest se retrouvent tels quels dans une colonne texte de la table, lesquels non, et à quoi ressemblent les valeurs des colonnes « numéro » ;
 *  - jamais une personne : une colonne de noms ou de commentaires n'est ni citée en exemple ni montrée ;
 *  - une table illisible est dite « non mesurable » ; rien n'est écrit dans Grist.
 */
(function () {
  'use strict';

  const SA = () => window.StructureAudit;
  const item = (result, key) => result.checks.find(check => check.key === key);
  const PROJETS = (extra = {}) => ({ id: [1, 2, 3], Acronyme: ['ALPHA', 'BETA', 'GAMMA'], Projet: ['Alpha', 'Beta', 'Gamma'], Type_projet: ['Projet', 'Projet', 'Projet'], Programme: [1, 1, 1], numero_decision: [10, 10, 0], ...extra });
  // Une table de décisions fictive : le numéro est du texte, le nom de la personne et le commentaire ne doivent jamais sortir.
  const DECISIONS = () => ({
    id: [10, 11, 12],
    Numero: ['20240601_1', '20250115_1', 'D-2025-07'],
    Edition_de_l_instance: [5, 6, 0],
    Personne: ['Camille Fictive', 'Dominique Fictif', 'Camille Fictive'],
    Commentaire: ['secret-une', 'secret-deux', 'secret-trois'],
    Numero_telephone: ['06 00 00 00 01', '06 00 00 00 02', '06 00 00 00 03'],
    Decideur: ['Alex Fictif', 'Alex Fictif', 'Alex Fictif']
  });
  const META = () => ({
    tables: { id: [1, 2], tableId: ['Projets', 'Suivi_Descisions_Instances'] },
    columns: {
      id: [1, 2, 3, 4, 5, 6], parentId: [2, 2, 2, 2, 1, 1], colId: ['Numero', 'Edition_de_l_instance', 'Personne', 'Commentaire', 'numero_decision', 'Acronyme'],
      type: ['Text', 'Ref:Suivi_Instance', 'Text', 'Text', 'Ref:Suivi_Descisions_Instances', 'Text'], isFormula: [false, false, false, false, false, false]
    }
  });
  const run = decisions => SA().analyse({ projets: PROJETS(), lignes: null, programmes: null, grands: null, meta: META(), decisions, at: Date.now() });
  const reportOf = result => SA().reportLines(result).join('\n');

  describe('Mesure des décisions d\'instances — numéros d\'UB Invest et table de Grist', function () {
    it('les numéros du dernier envoi : « N° décision » en liste et « Détail des décisions » en JSON, tels quels, sans doublon', function () {
      const found = SA().ubDecisionNumbers([
        { N_decision: '20240601_1; 20250115_1', Detail_decisions: JSON.stringify([{ n: '20240601_1', d: '2024-06-01', a: 100, s: 'Accepté' }, { n: 'DEC-2023-045', d: '2023-03-01', a: 5, s: 'Accepté' }]) },
        { N_decision: '20250115_1\nD-2025-07', Detail_decisions: '' },
        { N_decision: '', Detail_decisions: 'pas du json' }
      ]);
      assertDeepEqual(found.slice().sort(), ['20240601_1', '20250115_1', 'D-2025-07', 'DEC-2023-045'].sort());
      assertDeepEqual(SA().ubDecisionNumbers(null), []);
    });

    it('sans le réglage « decisions » (anciens appelants), la mesure n\'a pas de famille « Décisions d\'instances »', function () {
      const result = SA().analyse({ projets: PROJETS(), lignes: null, programmes: null, grands: null, meta: null, at: Date.now() });
      assertFalse(result.checks.some(check => check.family === 'Décisions d\'instances'));
    });

    it('table illisible : « non mesurable », jamais un 0 trompeur', function () {
      const result = run({ table: null, failed: true, ub: ['20240601_1'] });
      const check = item(result, 'dec-table');
      assertEqual(check.level, 'na'); assertIncludes(check.note, 'illisible');
    });

    it('la table : nombre de décisions, colonnes avec leur type, projets reliés (une décision peut porter plusieurs projets), décisions sans séance', function () {
      const result = run({ table: DECISIONS(), ub: [] });
      const table = item(result, 'dec-table');
      assertIncludes(table.note, '3 décisions');
      assertIncludes(table.note, 'Numero (Text)'); assertIncludes(table.note, 'Edition_de_l_instance (Ref:Suivi_Instance)');
      const linked = item(result, 'dec-linked');
      assertEqual(linked.count, 2, 'deux projets reliés à la MÊME décision'); assertEqual(linked.of, 3);
      const orphans = item(result, 'dec-no-session');
      assertEqual(orphans.count, 1); assertEqual(orphans.of, 3);
    });

    it('les numéros d\'UB Invest retrouvés : colonne la plus parlante, ceux qui manquent cités, casse et espaces ignorés', function () {
      const table = DECISIONS(); table.Numero[0] = ' 20240601_1 ';
      const result = run({ table, ub: ['20240601_1', '20250115_1', '20260119_1', 'DEC-2023-045'] });
      const check = item(result, 'dec-ub');
      assertEqual(check.of, 4); assertEqual(check.count, 2, 'deux numéros d\'UB Invest sont absents de la table');
      assertIncludes(check.note, 'colonne « Numero »'); assertIncludes(check.note, '2 sur 4');
      assertDeepEqual(check.examples.map(example => example.label).sort(), ['20260119_1', 'DEC-2023-045']);
      assertEqual(check.level, 'warn');
    });

    it('tous retrouvés : ✓ ; aucun retrouvé : le dit (la table n\'utilise pas les numéros d\'UB Invest)', function () {
      const all = item(run({ table: DECISIONS(), ub: ['20240601_1', 'D-2025-07'] }), 'dec-ub');
      assertEqual(all.level, 'ok'); assertEqual(all.count, 0);
      const none = item(run({ table: DECISIONS(), ub: ['X-1', 'X-2'] }), 'dec-ub');
      assertEqual(none.level, 'warn'); assertIncludes(none.note, 'aucune colonne texte');
    });

    it('jamais une personne : la forme des valeurs ne montre que les colonnes « numéro », ni la colonne de noms ni les commentaires ne sortent', function () {
      const text = reportOf(run({ table: DECISIONS(), ub: ['20240601_1'] }));
      assertIncludes(text, 'Forme des valeurs de « Numero »'); assertIncludes(text, '20250115_1');
      ['Camille', 'Dominique', 'secret-une', 'secret-deux', '06 00 00', 'Alex'].forEach(word => assertFalse(text.includes(word), `« ${word} » ne doit pas sortir`));
    });

    it('sans numéro dans le dernier envoi : « non mesurable », pas un faux ✓', function () {
      const check = item(run({ table: DECISIONS(), ub: [] }), 'dec-ub');
      assertEqual(check.level, 'na'); assertIncludes(check.note, 'aucun numéro');
    });

    // Le vrai document d'Antoine (14/12/2026) : une ligne par décision d'instance, et UNE cellule « Decisions_associes » qui liste plusieurs numéros d'UB Invest.
    const LISTED = () => ({
      id: [20, 21, 22],
      Edition_de_l_instance: [5, 6, 7],
      Decisions_associes: ['20240601_1, 20250115_1\n20260119_1', '20250115_1 ; D-2025-07', ''],
      ProgrammeUB_Invest: ['FARE', 'FARE', 'SPARK'],
      Personne: ['Camille Fictive', 'Dominique Fictif', 'Alex Fictif']
    });

    it('une cellule qui LISTE plusieurs numéros : chacun est compté (séparés par espace, virgule, point-virgule ou retour à la ligne), un numéro cité par deux décisions est dit', function () {
      const result = run({ table: LISTED(), ub: ['20240601_1', '20250115_1', '20260119_1', 'D-2025-07', 'X-404'] });
      const check = item(result, 'dec-ub');
      assertEqual(check.of, 5); assertEqual(check.count, 1, 'un seul numéro manque');
      assertIncludes(check.note, '« Decisions_associes » : 4 sur 5'); assertIncludes(check.note, '1 numéro cité par plusieurs décisions');
      assertDeepEqual(check.examples.map(example => example.label), ['X-404']);
      const rows = item(result, 'dec-rows-ub');
      assertIncludes(rows.note, '2 sur 3 portent au moins un numéro d\'UB Invest');
    });

    it('avant la correction du 14/12, une cellule-liste donnait « 0 sur N » : le même numéro seul dans sa cellule ou noyé dans une liste est retrouvé pareil', function () {
      const alone = item(run({ table: { id: [1], Decisions_associes: ['20240601_1'] }, ub: ['20240601_1'] }), 'dec-ub');
      const listed = item(run({ table: { id: [1], Decisions_associes: ['A-1 20240601_1 B-2'] }, ub: ['20240601_1'] }), 'dec-ub');
      assertEqual(alone.count, 0); assertEqual(listed.count, 0);
    });

    it('les projets reliés : vers combien de décisions distinctes, et le plus gros partage (une décision peut porter plusieurs projets)', function () {
      const linked = item(run({ table: LISTED(), ub: [] }), 'dec-linked');
      assertEqual(linked.count, 2); assertIncludes(linked.note, 'vers 1 décision distincte'); assertIncludes(linked.note, 'au plus 2 projets sur la même');
    });

    it('la forme des cellules : « Decisions_associes » et « ProgrammeUB_Invest » sont montrées (début seulement), jamais la colonne de personnes', function () {
      const long = LISTED(); long.Decisions_associes[0] = Array.from({ length: 40 }, (_, i) => `2024${String(i + 10).padStart(2, '0')}01_1`).join(', ');
      const text = reportOf(run({ table: long, ub: ['20240601_1'] }));
      assertIncludes(text, 'Forme des valeurs de « Decisions_associes »'); assertIncludes(text, 'Forme des valeurs de « ProgrammeUB_Invest »'); assertIncludes(text, 'SPARK');
      assertFalse(/202450/.test(text), 'la cellule est coupée : le début seulement');
      ['Camille', 'Dominique', 'Alex'].forEach(word => assertFalse(text.includes(word), word));
    });

    it('de bout en bout : measure() lit la table et le DERNIER envoi seulement, et n\'écrit rien dans Grist', async function () {
      window.__mockSetTable('Projets', PROJETS());
      window.__mockSetTable('Suivi_Descisions_Instances', DECISIONS());
      window.__mockSetTable('_grist_Tables', META().tables); window.__mockSetTable('_grist_Tables_column', META().columns);
      window.__mockSetTable('Import_Lots', { id: [1, 2], Lot: ['2026-12-01T09:00:00Z', '2026-12-10T09:00:00Z'], Statut: ['Valide', 'Valide'] });
      window.__mockSetTable('Import_Financements', {
        id: [1, 2, 3], Lot: ['2026-12-01T09:00:00Z', '2026-12-10T09:00:00Z', '2026-12-10T09:00:00Z'], N_decision: ['ANCIEN-1', '20240601_1', ''],
        Detail_decisions: ['', '', JSON.stringify([{ n: '20260119_1', d: '2026-01-19', a: 10, s: 'Accepté' }])]
      });
      window.__TEST_CALLS__.length = 0;
      const result = await SA().measure();
      const check = item(result, 'dec-ub');
      assertEqual(check.of, 2, 'seuls les numéros du dernier envoi (l\'ancien ANCIEN-1 n\'est plus UB Invest)');
      assertEqual(check.count, 1); assertDeepEqual(check.examples.map(example => example.label), ['20260119_1']);
      assertEqual(window.__TEST_CALLS__.filter(call => /^(AddRecord|UpdateRecord|BulkAddRecord|BulkUpdateRecord|RemoveRecord|AddColumn|ModifyColumn)/.test(call.type || '')).length, 0, 'lecture seule');
    });

    it('le panneau « Diagnostic » (Alt+Maj+D) a un onglet « Décisions » : « Mesurer les décisions » lit, affiche et n\'écrit rien ; « Copier » le garde dans le rapport complet', async function () {
      window.__mockSetTable('Projets', PROJETS());
      window.__mockSetTable('Suivi_Descisions_Instances', DECISIONS());
      window.__mockSetTable('_grist_Tables', META().tables); window.__mockSetTable('_grist_Tables_column', META().columns);
      window.__mockSetTable('Import_Lots', { id: [1], Lot: ['2026-12-10T09:00:00Z'], Statut: ['Valide'] });
      window.__mockSetTable('Import_Financements', { id: [1], Lot: ['2026-12-10T09:00:00Z'], N_decision: ['20240601_1; 20260119_1'], Detail_decisions: [''] });
      window.PerfTrace._reset(); SA()._reset();
      const panel = window.PerfTrace.open({ tab: 'decisions' });
      try {
        const area = () => panel.querySelector('textarea').value;
        assertIncludes(area(), 'rien de mesuré', 'avant la mesure, le panneau dit quoi faire');
        const button = panel.querySelector('[data-perf-decisions]');
        assertTrue(!!button && !button.hidden, 'bouton « Mesurer les décisions »'); assertEqual(button.textContent, 'Mesurer les décisions');
        window.__TEST_CALLS__.length = 0;
        button.click();
        await waitFor(() => /Table des décisions d'instances/.test(area()), 'rapport des décisions', 8000);
        assertIncludes(area(), '3 décisions'); assertIncludes(area(), '1 / 2'); // un des deux numéros d'UB Invest est absent de la table
        assertIncludes(area(), '20260119_1');
        ['Camille', 'Dominique', 'secret-une'].forEach(word => assertFalse(area().includes(word), word));
        assertFalse(/Structure de Projets/.test(area()), 'seulement la famille des décisions');
        assertEqual(window.__TEST_CALLS__.filter(call => /Record|Column/.test(call.type || '')).length, 0, 'lecture seule');
        assertIncludes(window.PerfTrace.report(), 'Table des décisions d\'instances', 'le rapport complet (« Copier ») reprend la mesure');
      } finally { window.PerfTrace.close(); SA()._reset(); }
    });
  });
})();
