/**
 * Non-regression suite : « Appliquer aussi aux N autres » règle TOUTES les lignes, et « Renommer comme UB Invest » renomme avec le nom de l'export — 07/12/2026 (point 19).
 *
 * Antoine (fenêtre « Programme », projet AQUA-K) : « je clique sur Valider et pouf, projet suivant juste en dessous, encore ça ». Il choisit « Renommer comme UB Invest », coche « Appliquer aux 61 autres »,
 * valide : la ligne suivante garde le même souci orange. La fenêtre disait « Pré-maturation devient Pré-maturation » (le nom de l'export n'apparaissait pas) :
 *  - le renommage prenait le nom de Grist (`cell.e`, ramené au programme de Grist par une correspondance) au lieu de celui de la ligne d'export : il ne faisait rien ;
 *  - 62 lignes gardaient au brouillon une correction périmée (« Prematuration », plus dans la liste) alors que l'export et Grist disaient déjà « Pré-maturation » : orange sans qu'aucun choix ne la règle.
 * Règles : le nom écrit par « Renommer » est celui de la ligne d'export ; une correction périmée (plus dans la liste de Grist, alors que la valeur de l'export l'est) est ignorée ;
 * quel que soit le choix (la suggestion, ou renommer) « Appliquer aux autres » ne laisse aucune case orange pour ce nom d'export.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
  const N = 6;

  // N projets de Grist ; `gristProgramme(i)` : leur programme (0 = aucun). Attention : au moins DEUX projets reliés sans doute au même programme font « déduire » la correspondance (l'export inconnu est ramené
  // à ce programme, rien d'orange) : pour avoir des lignes à régler, au plus un projet porte le programme. L'export donne `exportName` à chacun ; le brouillon peut garder une correction périmée sur chaque programme.
  async function setup({ exportName, gristProgramme = i => (i === 1 ? 1 : 0), staleEdit = null }) {
    const lines = [], projets = [], lignes = [];
    for (let i = 1; i <= N; i++) {
      lines.push({ id: i, Lot: '2026-12-07T09:00:00Z', Programme: exportName, Projet: 'Projet ' + i, Financeur: 'InnovationS', N_OPE: 'OPE-' + i, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2026, 3, 5), Date_fin: UTC(2028, 12, 31), Structure: 'DIESE', Montant_attribue: 1000 });
      projets.push({ id: 10 + i, Acronyme: 'P' + i, Projet: 'Projet ' + i, Programme: gristProgramme(i), Ligne_OPE: ['L', i], Statut_operationnel_projet: 'En cours' });
      lignes.push({ id: i, N_OPE: 'OPE-' + i, installe_chez: 1, Type_ligne_OPE: 'Projet' });
    }
    window.__mockSetTable('Import_Financements', columnar(lines)); window.__mockSetTable('Projets', columnar(projets)); window.__mockSetTable('Lignes_OPE', columnar(lignes));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'Pré-maturation' }, { id: 2, Programme: 'Maturation' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'DIESE' }])); window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
    window.__mockSetTable('Import_Lots', columnar([]));
    P().resetState();
    await P().open();
    if (staleEdit) await P().applyChoices('correction périmée', st => { st.table.rows.forEach(row => st.edits.set(row.cells.prog.id, staleEdit)); return true; });
  }
  const rows = () => P().state.table.rows;
  const progStates = () => rows().map(row => row.cells.prog.state);
  const openProg = () => { const bad = rows().find(row => row.cells.prog.state === 'bad'); document.querySelector(`[data-ih-cell="${bad.cells.prog.id}"]`).click(); return bad; };
  const validate = ({ quick, applyAll }) => {
    const panel = document.getElementById('ih-edit');
    if (quick) { const button = panel.querySelector(`[data-ih-quick^="${quick}"]`); assertTrue(!!button, 'le choix « ' + quick + ' » est proposé : ' + norm(panel.textContent)); click(button); }
    const all = panel.querySelector('[data-ih-all]');
    if (applyAll !== null) { assertTrue(!!all, '« Appliquer aussi aux autres » est proposé'); all.checked = !!applyAll; fire(all, 'change'); } // la case garde son état d'un tableau à l'autre : on la pose dans les deux sens
    click(document.querySelector('[data-ih-edit-ok]'));
  };

  describe('Import — « Appliquer aux N autres » règle toutes les lignes ; « Renommer comme UB Invest » prend le nom de l\'export (point 19)', function () {
    it('cas d\'Antoine : le brouillon garde « Prematuration » sur toutes les lignes alors que l\'export et Grist disent « Pré-maturation » : plus rien d\'orange, sans choix', async function () {
      await setup({ exportName: 'Pré-maturation', gristProgramme: () => 1, staleEdit: 'Prematuration' });
      assertDeepEqual(progStates(), Array(N).fill('same'), 'une correction qui n\'est plus dans la liste de Grist est ignorée tant que la valeur de l\'export est valide');
      assertEqual(P().state.table.todo, 0, 'aucun projet à régler'); assertEqual(P().state.table.ready, N);
    });

    it('une correction hors liste choisie quand l\'export est lui aussi hors liste reste refusée (rien n\'est ignoré à tort)', async function () {
      await setup({ exportName: 'Programme fictif', gristProgramme: () => 0, staleEdit: 'Prematuration' });
      assertDeepEqual(progStates(), Array(N).fill('bad'), 'l\'export et la correction sont hors liste : orange');
    });

    it('« Renommer comme UB Invest » : la fenêtre dit le nom de l\'export, le programme de Grist le prend, « Appliquer aux autres » ou non toutes les lignes sont réglées', async function () {
      for (const applyAll of [true, false]) {
        await setup({ exportName: 'Prematuration' });
        assertDeepEqual(progStates(), Array(N).fill('bad'), 'départ : toutes les lignes orange');
        openProg();
        const panel = document.getElementById('ih-edit'), card = panel.querySelector('[data-ih-quick^="__rename"]');
        assertTrue(!!card, 'le renommage est proposé');
        const said = norm(card.textContent);
        assertIncludes(said, '« Pré-maturation » devient « Prematuration »'); // le nom de Grist, puis celui de l'EXPORT (jamais « Pré-maturation devient Pré-maturation »)
        assertIncludes(norm(panel.textContent), 'Dans UB Invest'); assertIncludes(norm(panel.textContent), 'Prematuration');
        validate({ quick: '__rename', applyAll });
        assertDeepEqual(P().state.table.renames, [{ id: 1, from: 'Pré-maturation', to: 'Prematuration' }], 'le programme est renommé comme l\'export');
        assertTrue(progStates().every(state => state !== 'bad'), 'aucune ligne n\'est restée orange (applyAll=' + applyAll + ') : ' + progStates().join(','));
        assertEqual(P().state.table.todo, 0, 'aucun projet à régler (applyAll=' + applyAll + ')');
      }
    });

    it('« Renommer » règle aussi les lignes qui gardaient une correction périmée sur ce nom d\'export (« projet suivant, encore ça »)', async function () {
      await setup({ exportName: 'Prematuration' });
      await P().applyChoices('corrections périmées', st => { st.table.rows.forEach((row, i) => { if (i) st.edits.set(row.cells.prog.id, 'Pre-prematuration'); }); return true; });
      openProg();
      validate({ quick: '__rename', applyAll: null }); // pas de case : les corrections périmées diffèrent entre elles
      assertTrue(progStates().every(state => state !== 'bad'), 'toutes les lignes sont réglées : ' + progStates().join(','));
    });

    it('la suggestion « Pré-maturation » avec « Appliquer aux autres » règle toutes les lignes d\'un coup, et l\'écart est retenu comme correspondance', async function () {
      for (const gristProgramme of [() => 0, i => (i === 1 ? 1 : 0)]) {
        await setup({ exportName: 'Prematuration', gristProgramme });
        assertDeepEqual(progStates(), Array(N).fill('bad'));
        openProg();
        validate({ quick: 'Pré-maturation', applyAll: true });
        assertTrue(progStates().every(state => state !== 'bad'), 'toutes les lignes sont réglées (programme de Grist : aucun, ou un seul projet) : ' + progStates().join(','));
        assertEqual(P().state.table.todo, 0);
        assertEqual(P().state.table.plan.counts.correspondances, 1, 'l\'écart « Prematuration » = « Pré-maturation » est retenu pour les imports suivants');
      }
    });

    it('sans « Appliquer aux autres », seule la ligne ouverte est réglée : les autres restent orange (le choix ne déborde pas)', async function () {
      await setup({ exportName: 'Prematuration', gristProgramme: () => 0 });
      openProg();
      validate({ quick: 'Pré-maturation', applyAll: false });
      assertEqual(progStates().filter(state => state === 'bad').length, N - 1, 'une seule ligne réglée : ' + progStates().join(','));
    });
  });
})();
