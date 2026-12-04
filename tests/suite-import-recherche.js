/**
 * Non-regression suite : la recherche de l'outil de review lit tout ce que le tableau montre — 04/12/2026.
 *
 * Antoine : « dans le tableau de review, possible d'avoir un champ de recherche en haut ? filtre tout : nom, OPE, etc. ». Le champ est dans la barre du haut ; il cherche maintenant dans le statut, le nom, l'acronyme,
 * le programme, la structure et le N° OPE de chaque ligne, les financeurs, les N° de décision, le projet de Grist relié, les lignes « Dans Grist » du dossier et le bloc « Sans dossier ».
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const FIN_KEY = 'suiviProjetInnovationS:importFinanceur';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const line = (id, name, ope, structure, extra = {}) => Object.assign({
    id, Lot: '2026-12-04T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: structure, Montant_attribue: 50000
  }, extra);
  const proj = (id, name, extra = {}) => Object.assign({ id, Acronyme: 'P' + id, Projet: name, Programme: 1, Ligne_OPE: ['L'], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }, extra);

  async function setup() {
    try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ }
    window.__mockSetTable('Import_Financements', columnar([
      line(1, 'Alpha Quantique', 'OPE-A1', 'LABQ', { N_decision: 'DEC-111' }), line(2, 'Beta Marine', 'OPE-B1', 'LABM'), line(3, 'Fab Lab Coh@bit', 'OPE-F', 'LABQ')
    ]));
    window.__mockSetTable('Projets', columnar([
      proj(10, 'Alpha Quantique', { Acronyme: 'ALPHAQ', Programme: 0, Ligne_OPE: ['L', 1] }),
      proj(12, 'Fab Lab Coh@bit', { Acronyme: 'FABL', Ligne_OPE: ['L', 3] }),
      proj(13, 'Poste technicien de laboratoire', { Acronyme: 'POSTE-TECH', Ligne_OPE: ['L', 3] }),
      proj(14, 'Poste Gestionnaire de données', { Acronyme: 'POSTE-GEST', Type_projet: 'Ingenierie_creation' })
    ]));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-A1', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 3, N_OPE: 'OPE-F', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LABQ', Nom_Complet: 'Laboratoire quantique' }, { id: 2, Acronyme: 'LABM', Nom_Complet: 'Laboratoire marin' }]));
    P().resetState();
    await P().open();
  }
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };
  const shown = () => Array.from(document.querySelectorAll('tr[data-ih-entry]')).map(tr => P().state.table.rows.find(row => row.key === tr.dataset.ihEntry).entry.name).sort();
  const search = value => { P().state.search = value; P().render(); };
  const ALPHA = 'Alpha Quantique', BETA = 'Beta Marine', FAB = 'Fab Lab Coh@bit';

  describe('Import — la recherche de la review lit tout ce que le tableau montre', function () {
    it('le champ est dans la barre du haut, avec une invite et une bulle qui disent ce qui est cherché', withClean(async function () {
      await setup();
      const input = document.querySelector('.ih-bar #ih-search');
      assertTrue(!!input, 'le champ est dans la barre du haut');
      assertIncludes(input.getAttribute('placeholder'), 'N° OPE');
      assertIncludes(input.getAttribute('title'), 'Sans dossier');
      assertEqual(document.querySelectorAll('#ih-search').length, 1, 'un seul champ, aucune ligne de plus');
    }));

    it('structure, programme, N° de décision, statut, acronyme et nom du projet de Grist : chacun retrouve le projet', withClean(async function () {
      await setup();
      assertDeepEqual(shown(), [ALPHA, BETA, FAB].sort(), 'sans recherche : tous les projets à voir');
      search('labm'); assertDeepEqual(shown(), [BETA], 'structure de la ligne OPE');
      search('DEC-111'); assertDeepEqual(shown(), [ALPHA], 'N° de décision');
      search('alphaq'); assertDeepEqual(shown(), [ALPHA], 'acronyme du projet de Grist relié');
      search('ajout'); assertDeepEqual(shown(), [BETA], 'le statut affiché (Beta est absent de Grist : « Ajout »)');
      search('fare'); assertEqual(shown().length, 3, 'programme');
      search('OPE-F'); assertDeepEqual(shown(), [FAB], 'N° OPE');
      search('zzz-introuvable'); assertDeepEqual(shown(), []);
    }));

    it('les lignes « Dans Grist » du dossier comptent : chercher le nom d\'un poste rattaché retrouve le projet de l\'export', withClean(async function () {
      await setup();
      const fab = P().state.table.rows.find(row => row.entry.name === FAB);
      assertTrue(fab.rattach && fab.rattach.lines.some(item => item.name === 'Poste technicien de laboratoire'), 'le poste porte la même OPE : il est proposé au rattachement');
      search('technicien'); assertDeepEqual(shown(), [FAB]);
    }));

    it('le bloc « Sans dossier » suit la recherche : nom, type, « sans dossier » ; une recherche sans résultat le cache', withClean(async function () {
      await setup();
      const orphans = () => document.querySelectorAll('[data-ih-ra-orph-line]').length;
      assertEqual(orphans(), 1, 'le poste de gestionnaire est sans dossier');
      search('gestionnaire'); assertEqual(orphans(), 1);
      search('ingénierie'); assertEqual(orphans(), 1, 'le type');
      search('sans dossier'); assertEqual(orphans(), 1);
      search('zzz-introuvable'); assertEqual(orphans(), 0, 'rien ne correspond : le bloc disparaît');
    }));
  });
}());
