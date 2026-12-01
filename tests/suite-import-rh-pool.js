/**
 * Non-regression suite : séparer les postes RH de noms proches grâce à la ligne OPE RH (une par programme) — 01/12/2026.
 *
 * Antoine : « pour aider aussi à bien séparer les postes RH dont les noms sont proches, base-toi sur la ligne OPE : une ligne OPE RH par programme, ça peut aider. »
 *
 *  - l'OPE RH est partagée par tous les postes d'un programme : elle ne désigne pas UN projet, mais elle dit DANS QUEL PROGRAMME chercher ;
 *  - les projets de Grist qui portent cette ligne OPE forment le « pool » : ce sont eux qui sont comparés par le nom, et ils passent en tête des pistes ;
 *  - un poste qui porte une AUTRE ligne OPE RH (un autre programme) n'est plus proposé : un poste de même nom ailleurs n'est pas celui-ci ;
 *  - un N° de décision cité par plusieurs postes est départagé par la même ligne OPE ;
 *  - sans ligne OPE partagée dans Grist, rien ne change (un projet sans aucune ligne RH reste une piste possible).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'PUI' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const LIGNES = [
    { id: 1, N_OPE: 'OPE-RH-FARE', installe_chez: 1, Type_ligne_OPE: 'RH' },
    { id: 2, N_OPE: 'OPE-RH-PUI', installe_chez: 1, Type_ligne_OPE: 'RH' },
    { id: 3, N_OPE: 'OPE-X', installe_chez: 1 }
  ];
  const poste = (id, name, programme, lignes, extra = {}) => Object.assign({ id, Acronyme: name.slice(0, 4).toUpperCase() + id, Projet: name, Programme: programme, Ligne_OPE: ['L', ...lignes], Type_projet: 'Projet' }, extra);
  const exportLine = (name, ope, extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'RH', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31),
    Structure: 'DR', Montant_attribue: 1000
  }, extra);
  function match(journal, projets, lignes = LIGNES) {
    const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    return L().matchEntry(grouped.entries[0], ctx);
  }

  describe('Import — postes RH de noms proches : la ligne OPE RH dit dans quel programme chercher', function () {
    const fare = poste(1, 'Poste RH ingénieur de recherche données', 1, [1]);
    const pui = poste(2, 'Poste RH ingénieur de recherche données analyste', 2, [2]);

    it('le poste du programme de la ligne OPE passe devant un poste de nom plus proche d\'un AUTRE programme, qui n\'est plus proposé', function () {
      // Sans l'OPE RH : le nom de l'export est identique à celui du poste PUI.
      const result = match([exportLine('Poste RH ingénieur de recherche données analyste', 'OPE-RH-FARE')], [fare, pui]);
      assertEqual(result.status, 'maybe', 'un nom seul ne vaut jamais accord : toujours confirmé par la personne');
      assertEqual(result.projectId, 1, 'le poste du programme FARE (même ligne OPE RH)');
      assertDeepEqual(result.candidates.map(c => c.id), [1], 'le poste PUI porte une autre ligne OPE RH : il n\'est plus une piste');
      assertDeepEqual(result.pool, { opes: ['OPE-RH-FARE'], size: 1 });
      assertIncludes(result.reason, 'parmi les projets de la ligne OPE OPE-RH-FARE');
    });

    it('sans ligne OPE RH (ligne ordinaire), le comportement d\'avant : le nom le plus proche, tous programmes confondus', function () {
      const result = match([exportLine('Poste RH ingénieur de recherche données analyste', 'OPE-X')], [fare, pui]);
      assertEqual(result.projectId, 2); assertEqual(result.pool, null);
      assertFalse(result.reason.includes('parmi'));
    });

    it('aucun poste du programme ne ressemble : un homonyme d\'un autre programme n\'est pas proposé, c\'est un nouveau poste', function () {
      const result = match([exportLine('Poste RH ingénieur de recherche données analyste', 'OPE-RH-FARE')], [poste(1, 'Chargé de mission communication', 1, [1]), pui]);
      assertEqual(result.status, 'new', 'le seul poste de ce nom est dans le programme PUI (autre ligne OPE RH)');
      assertEqual(result.projectId, null);
    });

    it('un projet sans aucune ligne RH reste une piste (rien ne prouve qu\'il est d\'un autre programme)', function () {
      const libre = poste(3, 'Poste RH ingénieur de recherche données analyste', 1, [3]);
      const result = match([exportLine('Poste RH ingénieur de recherche données analyste', 'OPE-RH-FARE')], [poste(1, 'Chargé de mission communication', 1, [1]), libre]);
      assertEqual(result.status, 'maybe'); assertEqual(result.projectId, 3);
    });

    it('deux postes du même programme aux noms proches : les deux restent en piste, le plus proche en tête, jamais accordé tout seul', function () {
      const a = poste(1, 'Poste RH ingénieur données', 1, [1]), b = poste(4, 'Poste RH ingénieur développement logiciel', 1, [1]);
      const result = match([exportLine('Poste RH ingénieur données et statistiques', 'OPE-RH-FARE')], [a, b, pui]);
      assertEqual(result.status, 'maybe'); assertEqual(result.projectId, 1);
      assertTrue(result.candidates.every(c => c.id !== 2), 'le poste de l\'autre programme n\'y est pas');
      assertEqual(result.pool.size, 2);
    });

    it('un N° décision cité par deux postes est départagé par la ligne OPE RH : le poste du programme est reconnu', function () {
      const dec = { numero_descisions_OLD: 'DEC-2025-077' };
      const a = poste(1, 'Poste RH ingénieur recherche', 1, [1], dec), b = poste(2, 'Poste RH ingénieur recherche', 2, [2], dec);
      const result = match([exportLine('Poste RH ingénieur de recherche', 'OPE-RH-FARE', { N_decision: 'DEC-2025-077' })], [a, b]);
      assertEqual(result.status, 'sure'); assertEqual(result.rung, 2); assertEqual(result.projectId, 1);
      assertIncludes(result.reason, 'même ligne OPE (OPE-RH-FARE)');
    });

    it('une ligne OPE RH que Grist ne connaît pas encore ne change rien', function () {
      const result = match([exportLine('Poste RH ingénieur de recherche données analyste', 'OPE-RH-NOUVELLE', { shared: true })], [fare, pui]);
      assertEqual(result.projectId, 2); assertEqual(result.pool, null);
    });
  });
})();
