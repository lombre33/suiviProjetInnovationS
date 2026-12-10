/**
 * Non-regression suite : l'installé d'une OPE, « Montant total » d'UB Invest lu tel quel par le script — 10/12/2026 (règle R5 d'Antoine).
 *
 *  - le script envoie une colonne FACULTATIVE « Installé » (montantHtOpe) : lue quand elle est là, jamais « inconnue » (sinon chaque envoi afficherait un avertissement) ;
 *  - un export sans elle reste accepté (rien n'est inventé à sa place) ;
 *  - la colonne et le champ du formulaire sont créés par le widget (Numeric, libellé exact de l'export).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const HEADERS = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
    'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
  const rowOf = (headers, installe) => headers.map(h => (h === 'N° OPE' ? 'OPE-2026-0001' : h === 'Projet' ? 'P' : h === 'Installé' ? installe : /Date/.test(h) ? 45000 : /^(Montant|Part|Attribué|Consommé|Disponible)/.test(h) ? 1 : 'x'));
  const NOW = new Date(Date.UTC(2026, 11, 10, 12, 0, 0));

  describe('Import — l\'installé d\'UB Invest (« Montant total ») : colonne facultative lue telle quelle', function () {
    it('« Installé » est lu quand l\'export la porte, en nombre, et n\'est pas une colonne inconnue', function () {
      const headers = HEADERS.concat(['Installé']);
      const result = L().readExport([headers, rowOf(headers, 158400)], NOW, () => UTC(2024, 1, 1));
      assertEqual(result.missing.length, 0); assertEqual(result.records.length, 1);
      assertEqual(result.records[0].Installe, 158400, 'la valeur d\'UB Invest, sans calcul');
      assertEqual(result.unknown.length, 0, 'aucun avertissement « colonne inconnue »');
    });

    it('un export sans « Installé » reste accepté : rien n\'est inventé à sa place', function () {
      const result = L().readExport([HEADERS, rowOf(HEADERS)], NOW, () => UTC(2024, 1, 1));
      assertEqual(result.missing.length, 0); assertEqual(result.records.length, 1);
      assertEqual(result.records[0].Installe, undefined);
    });

    it('la colonne et le champ du formulaire sont créés par le widget (Numeric, libellé « Installé »)', function () {
      const col = L().SOURCE_COLUMNS.find(item => item.id === 'Installe');
      assertTrue(!!col, 'colonne Installe créée'); assertEqual(col.label, 'Installé'); assertEqual(col.type, 'Numeric');
    });
  });
})();
