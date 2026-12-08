/**
 * Non-regression suite : une fenêtre de case ne dit pas deux fois la même chose — 07/12/2026.
 *
 * Antoine (point 15, capture de la fenêtre « Nom » de « The Hub - étude de positionnement ») : « la première ligne "Projet", elle correspond à quoi ? j'ai l'impression qu'elle alourdit et fausse plus qu'autre chose ».
 * Elle reprenait le nom de l'export, déjà dit par « Dans l'export » juste dessous.
 *
 *  - aucune fenêtre n'a de ligne « Projet » : si elle doit dire de quel projet il s'agit, c'est dans le TITRE (sous-titre), jamais pour la case « Nom » dont le nom du projet est la valeur ;
 *  - dans une même fenêtre, deux lignes ne portent jamais le même texte (« Dans Grist » et « Dans l'export » identiques : une seule ligne « Dans Grist et l'export ») ;
 *  - le nom du projet de l'export apparaît au plus une fois dans l'en-tête et les lignes de la fenêtre ;
 *  - le test ouvre TOUTES les cases d'un tableau qui montre tous les états (nom différent, programme, structure, instance, financeur, case à régler, statut) : une nouvelle fenêtre qui redit une ligne fait échouer le test.
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  // [nom dans l'export, nom dans Grist (null = pas dans Grist), N° OPE, financeur, programme de l'export, structure de l'export]
  const SPEC = [
    ['The Hub - étude de positionnement', 'Etude de positionnement The Hub', 'OPE-HUB', 'InnovationS', 'FARE', 'LAB1'], // le cas d'Antoine : même projet, nom écrit autrement
    ['Observatoire marin des usages', 'Observatoire marin des usages', 'OPE-MER', 'InnovationS', 'FARE', 'LAB1'], // inchangé
    ['Atelier numérique territorial', 'Atelier numérique territorial', 'OPE-ATE', 'MESRI', 'FARE', 'LAB1'], // financeur absent de Grands programmes
    ['Cartographie des risques côtiers', null, 'OPE-CAR', 'InnovationS', 'Programme inconnu', 'Structure inconnue'], // à créer : programme et structure en erreur
    ['Fab Lab Coh@bit', 'Fab Lab Coh@bit', 'OPE-FAB', 'InnovationS', 'FARE', 'LAB1'] // Grist : autre fin d'OPE
  ];
  async function setup() {
    const lines = SPEC.map(([name, , ope, fin, prog, struct], i) => ({ id: i + 1, Lot: '2026-12-07T09:00:00Z', Programme: prog, Projet: name, Financeur: fin, Financeurs_du_projet: fin, N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: struct, Montant_attribue: 40000 + i * 1000, Instance: 'CTO FARE', Date_instance: '2025-11-18' }));
    window.__mockSetTable('Import_Financements', columnar(lines));
    const here = SPEC.map((spec, i) => ({ spec, i })).filter(item => item.spec[1]);
    window.__mockSetTable('Projets', columnar(here.map(({ spec, i }) => ({ id: 10 + i, Acronyme: 'P' + (i + 1), Projet: spec[1], Programme: 1, Ligne_OPE: ['L', i + 1], Statut_operationnel_projet: 'en cours', Instance_ratachee: i === 4 ? null : 1 }))));
    window.__mockSetTable('Lignes_OPE', columnar(here.map(({ spec, i }) => ({ id: i + 1, N_OPE: spec[2], installe_chez: 1, Date_fin_OPE: i === 4 ? UTC(2027, 1, 31) : UTC(2027, 12, 31), Bailleur: ['L', 1] }))));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }]));
    window.__mockSetTable('Instances', columnar([{ id: 1, Instances: 'CTO FARE' }]));
    window.__mockSetTable('Suivi_Instance', columnar([{ id: 1, Instance: 1, Numero: '12', date: UTC(2025, 11, 18), Nom: 'CTO FARE#12 - 2025-11-18' }]));
    P().resetState();
    await P().open();
    const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click();
  }
  const norm = value => String(value || '').replace(/\s+/g, ' ').trim();

  // Ouvre chaque case (une à la fois) et rend ce que sa fenêtre dit : titre, sous-titre, lignes (libellé, valeur), nom du projet de l'export.
  function openAll() {
    const ids = Array.from(document.querySelectorAll('[data-ih-cell]')).map(el => el.getAttribute('data-ih-cell'));
    const panels = [];
    ids.forEach(id => {
      const el = document.querySelector(`[data-ih-cell="${id}"]`);
      if (!el) return;
      el.click();
      const panel = document.getElementById('ih-edit');
      if (panel) {
        panels.push({
          id, title: norm(panel.querySelector('.ih-edit-title').firstChild && panel.querySelector('.ih-edit-title').firstChild.textContent), sub: norm((panel.querySelector('.ih-edit-title-sub') || {}).textContent),
          facts: Array.from(panel.querySelectorAll('.ih-edit-fact')).map(fact => ({ label: norm(fact.querySelector('dt').textContent), value: norm(fact.querySelector('dd').textContent) })),
          head: norm(panel.querySelector('.ih-edit-head').textContent + ' ' + Array.from(panel.querySelectorAll('.ih-edit-fact')).map(f => f.textContent).join(' '))
        });
        const close = panel.querySelector('[data-ih-edit-cancel]'); if (close) close.click();
      }
    });
    return panels;
  }

  describe('Import : une fenêtre de case ne dit rien deux fois', function () {
    it('le cas d\'Antoine : la fenêtre « Projet » (nom différent) n\'a plus de ligne « Projet » ni de « Dans Grist / Dans l\'export » : le tableau de contexte dit les deux noms, chacun une fois', async function () {
      await setup();
      const row = P().state.table.rows.find(item => item.entry.name === SPEC[0][0]);
      document.querySelector(`[data-ih-cell="${row.cells.name.id}"]`).click();
      const panel = document.getElementById('ih-edit');
      assertTrue(!!panel, 'la fenêtre s\'ouvre');
      assertEqual(panel.querySelectorAll('.ih-edit-fact').length, 0, 'plus aucune ligne : ' + Array.from(panel.querySelectorAll('.ih-edit-fact dt')).map(dt => dt.textContent).join(' | '));
      assertEqual(panel.querySelector('.ih-edit-title-sub'), null, 'le nom est la valeur de cette case : pas de sous-titre');
      // En-tête, tableau de contexte et lignes (les choix de la liste, en dessous, citent les noms : ce sont des choix, pas des informations).
      const info = norm(['.ih-edit-head', '.ih-ctx', '.ih-edit-facts', '.ih-edit-problem'].map(sel => (panel.querySelector(sel) || { textContent: '' }).textContent).join(' '));
      assertEqual(info.split(SPEC[0][0]).length - 1, 1, 'le nom de l\'export est dit une seule fois (dans le tableau de contexte)');
      assertEqual(info.split(SPEC[0][1]).length - 1, 1, 'le nom de Grist aussi');
    });

    it('la case « Nom » d\'un projet à créer (rien dans Grist) : « Dans Grist (vide) » et « Dans l\'export », sans ligne « Projet »', async function () {
      await setup();
      const row = P().state.table.rows.find(item => item.entry.name === SPEC[3][0]);
      document.querySelector(`[data-ih-cell="${row.cells.name.id}"]`).click();
      const panel = document.getElementById('ih-edit');
      const labels = Array.from(panel.querySelectorAll('.ih-edit-fact dt')).map(dt => norm(dt.textContent));
      assertFalse(labels.includes('Projet'), labels.join(' | '));
      assertEqual(norm(panel.querySelector('.ih-edit-head').textContent + ' ' + Array.from(panel.querySelectorAll('.ih-edit-fact')).map(f => f.textContent).join(' ')).split(SPEC[3][0]).length - 1, 1, 'le nom n\'est dit qu\'une fois');
    });

    it('une case qui n\'est pas le nom dit de quel projet il s\'agit dans le TITRE (sous-titre), une seule fois, jamais en ligne', async function () {
      await setup();
      const row = P().state.table.rows.find(item => item.entry.name === SPEC[4][0]);
      const cellEl = document.querySelector(`[data-ih-cell="${row.cells.stat.id}"]`) || document.querySelector(`[data-ih-cell="${row.lines[0].cell.id}"]`);
      cellEl.click();
      const panel = document.getElementById('ih-edit');
      assertEqual(norm((panel.querySelector('.ih-edit-title-sub') || {}).textContent), 'Titre complet : ' + SPEC[4][0], 'le projet est dans le titre, avec le mot qui dit de quel nom il s\'agit');
      assertFalse(Array.from(panel.querySelectorAll('.ih-edit-fact dt')).some(dt => norm(dt.textContent) === 'Projet'), 'pas de ligne « Projet »');
      assertEqual(norm(panel.textContent).split(SPEC[4][0]).length - 1, 1, 'le nom du projet n\'est dit qu\'une fois dans toute la fenêtre');
    });

    it('le fait « Bailleur » ne redit pas le bailleur déjà noté dans Grist : seul ce qui sera ajouté est annoncé', async function () {
      await setup();
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-HUB', installe_chez: 1, Bailleur: ['L', 1] }, { id: 2, N_OPE: 'OPE-MER', installe_chez: 1, Date_fin_OPE: UTC(2027, 12, 31), Bailleur: ['L', 1] }, { id: 3, N_OPE: 'OPE-ATE', installe_chez: 1, Date_fin_OPE: UTC(2026, 6, 30), Bailleur: ['L', 1] }, { id: 5, N_OPE: 'OPE-FAB', installe_chez: 1, Date_fin_OPE: UTC(2027, 1, 31), Bailleur: ['L', 1] }]));
      window.__mockSetTable('Import_Financements', columnar([{ id: 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Fab Lab Coh@bit', Financeur: 'InnovationS', N_OPE: 'OPE-FAB', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000 }, { id: 2, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Fab Lab Coh@bit', Financeur: 'IdEx', N_OPE: 'OPE-FAB', Ligne_budgetaire: 'CRB / SO 2', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000 }]));
      window.__mockSetTable('Projets', columnar([{ id: 14, Acronyme: 'FAB', Projet: 'Fab Lab Coh@bit', Programme: 1, Ligne_OPE: ['L', 5], Statut_operationnel_projet: 'en cours' }]));
      P().resetState(); await P().open();
      const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click();
      const line = P().state.table.rows[0].lines[0];
      assertDeepEqual(line.bailleur.add, ['IdEx']);
      document.querySelector(`[data-ih-cell="${line.cell.id}"]`).click();
      const bailleur = Array.from(document.querySelectorAll('#ih-edit .ih-edit-fact')).find(fact => norm(fact.querySelector('dt').textContent) === 'Bailleur');
      assertTrue(!!bailleur, 'le fait Bailleur est là');
      assertIncludes(norm(bailleur.textContent), 'sera complété : IdEx'); assertFalse(/sera complété : InnovationS/.test(norm(bailleur.textContent)), norm(bailleur.textContent));
    });

    it('Grist et l\'export disent la même chose : UNE ligne « Grist et UB Invest », pas deux lignes identiques', async function () {
      await setup();
      const row = P().state.table.rows.find(item => item.entry.name === SPEC[4][0]);
      document.querySelector(`[data-ih-cell="${row.cells.prog.id}"]`).click();
      const labels = Array.from(document.querySelectorAll('#ih-edit .ih-edit-fact dt')).map(dt => norm(dt.textContent));
      assertEqual(labels.filter(label => /Grist/.test(label)).length, 1, labels.join(' | '));
      assertIncludes(labels.join('|'), 'Grist et UB Invest');
    });

    it('TOUTES les cases du tableau : aucune ligne « Projet », aucune ligne en double, le nom du projet de l\'export au plus une fois dans l\'en-tête et les lignes', async function () {
      await setup();
      const panels = openAll();
      assertTrue(panels.length >= 20, `beaucoup de cases ouvertes : ${panels.length}`);
      const problems = [];
      panels.forEach(item => {
        if (item.facts.some(fact => fact.label === 'Projet')) problems.push(`${item.id} : ligne « Projet »`);
        const seen = new Map();
        item.facts.forEach(fact => { if (seen.has(fact.value)) problems.push(`${item.id} : « ${seen.get(fact.value)} » et « ${fact.label} » disent la même chose (${fact.value})`); else seen.set(fact.value, fact.label); });
        SPEC.forEach(([name]) => { const times = item.head.split(name).length - 1; if (times > 1) problems.push(`${item.id} : « ${name} » dit ${times} fois`); });
      });
      assertEqual(problems.length, 0, problems.slice(0, 6).join(' ; '));
    });

    it('les fenêtres de statut et de N° OPE déjà utilisé (tableau de contexte) n\'ont pas non plus de ligne « Projet » ni de ligne en double', async function () {
      await setup();
      const status = P().state.table.rows.map(row => document.querySelector(`[data-ih-cell="${row.cells.status ? row.cells.status.id : row.key + '|status'}"]`)).filter(Boolean);
      assertTrue(status.length > 0, 'des cases de statut sont ouvertes par le test');
      status.forEach(el => {
        el.click();
        const panel = document.getElementById('ih-edit');
        if (!panel) return;
        const labels = Array.from(panel.querySelectorAll('.ih-edit-fact dt')).map(dt => norm(dt.textContent));
        assertFalse(labels.includes('Projet'), 'ligne « Projet » : ' + labels.join(' | '));
        const values = Array.from(panel.querySelectorAll('.ih-edit-fact dd')).map(dd => norm(dd.textContent));
        assertEqual(new Set(values).size, values.length, 'lignes en double : ' + values.join(' | '));
        const close = panel.querySelector('[data-ih-edit-cancel]'); if (close) close.click();
      });
    });
  });
})();
