/**
 * Non-regression suite : aucun nom n'est tronqué à l'écriture — 08/12/2026.
 *
 * Antoine : « le nom Grist « 2025_INSTITUT EVERING_Création de portra » a été tronqué par le widget lui-même : « Acronyme différent » s'affiche à tort. »
 * Cause : l'import écrivait, pour un projet qu'il crée, un acronyme coupé à 40 caractères (`defaultAcronyme`). Règle générale : une valeur écrite dans Grist n'est jamais plus courte que
 * sa source (titre complet, acronyme, N° OPE, programme…) ; seule la partie « avant - » de l'acronyme est une règle voulue, et elle n'est jamais raccourcie ensuite.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const exportLine = (id, name, ope) => ({
    id, Lot: '2026-12-08T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Montant_attribue: 1000, Part_du_projet: 1, Attribue_2025: 1000, Statuts: 'Accepté', Structure: 'LAB1'
  });
  const REAL = '2025_INSTITUT EVERING_Création de portraits de la recherche et de la formation sur le site';
  // Des noms de toutes les formes : court, pile 40, 41, très long (150), accents, & @ < >, « - » avant et après le 40e caractère.
  const NAMES = [
    'Court',
    'A'.repeat(40), 'B'.repeat(41), 'C'.repeat(150),
    REAL,
    '2025_INSTITUT EVERING_Création de portra',
    'Fab Lab Coh@bit Emploi Etudiant',
    'Café & Été <spécial> « guillemets » d\'Éloïse',
    'SIGLE - Un titre long qui dépasse largement les quarante caractères du début de la ligne',
    'UN SIGLE QUI FAIT PLUS DE QUARANTE CARACTÈRES AU TOTAL - titre'
  ];

  // Le plan que « Écrire » exécuterait pour des projets NOUVEAUX (rien dans Grist) : une ligne d'export par nom.
  function planOf(names) {
    const lines = names.map((name, i) => exportLine(i + 1, name, 'OPE-LONG-' + (i + 1)));
    const grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets: [], lignes: [], programmes: [{ id: 1, Programme: 'FARE' }], structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }] });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: Date.UTC(2026, 11, 8) });
    return { table, entries: grouped.entries };
  }

  describe('Import — aucun nom n\'est tronqué à l\'écriture (acronyme, titre complet…)', function () {
    it('l\'acronyme par défaut est la partie avant « - » du nom de l\'export, jamais coupée : même 150 caractères', function () {
      NAMES.forEach(name => {
        const head = name.split(/\s+-\s+/)[0].trim() || name;
        assertEqual(L().defaultAcronyme(name), head, `« ${name.slice(0, 30)}… » : la partie avant « - », entière (${head.length} caractères)`);
      });
      assertEqual(L().defaultAcronyme('C'.repeat(150)).length, 150);
      assertEqual(L().defaultAcronyme(REAL), REAL, 'le cas d\'Antoine : le nom d\'export entier');
    });

    it('général : un projet créé par l\'import reçoit Projet ET Acronyme au moins aussi longs que leur source (le titre en entier, l\'acronyme en entier avant « - »)', function () {
      const { table, entries } = planOf(NAMES);
      const adds = table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'add');
      assertEqual(adds.length, NAMES.length, 'un projet créé par nom : ' + JSON.stringify(table.plan.phase2.map(op => op.kind)).slice(0, 200));
      adds.forEach(op => {
        const entry = entries.find(item => item.key === op.entry), name = entry.name;
        assertEqual(op.fields.Projet, name, `titre complet entier : « ${name.slice(0, 30)}… »`);
        const wanted = name.split(/\s+-\s+/)[0].trim() || name;
        assertEqual(op.fields.Acronyme, wanted, `acronyme entier (${wanted.length} caractères) : « ${name.slice(0, 30)}… »`);
        assertTrue(op.fields.Acronyme.length >= Math.min(wanted.length, name.length), 'jamais plus court que sa source');
      });
    });

    it('un ancien acronyme coupé par l\'import est reconnu (et lui seul) : le début, de 40 caractères, d\'une tête plus longue', function () {
      const cut = L().legacyAcronyme(REAL);
      assertEqual(cut.length <= 40, true, 'l\'ancienne règle coupait à 40');
      assertTrue(L().isCutAcronyme(REAL, cut), 'coupé : reconnu');
      assertTrue(L().isCutAcronyme(REAL, cut.toUpperCase()), 'à la casse près');
      assertFalse(L().isCutAcronyme(REAL, REAL), 'le nom entier n\'est pas un nom coupé');
      assertFalse(L().isCutAcronyme(REAL, 'Autre chose'), 'un autre acronyme n\'est pas un nom coupé');
      assertFalse(L().isCutAcronyme('Court', 'Cou'), 'une tête de moins de 40 caractères n\'a jamais été coupée');
      assertFalse(L().isCutAcronyme('GAMMA - Projet Gamma financé', 'GAMMA'), 'la partie avant « - » voulue n\'est pas un nom coupé');
    });
  });
})();
