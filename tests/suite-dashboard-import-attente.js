/**
 * Non-regression suite : les alertes « À compléter » du Dashboard disent quand le projet attend déjà dans l'import UB Invest (04/12/2026).
 *
 * Antoine : « dans les alertes du dashboard, quand ça met « OPE manquant » ou autre, est-ce que ça peut indiquer que le projet est en fait en attente dans l'outil d'import ? ».
 * Règles pures : js/pages/import-waiting-logic.js (rejoue les fonctions de la page d'import sur l'export, Import_Lots et le brouillon de tri) ; page : tiroir d'alertes, onglet « À compléter ».
 * Données fictives.
 */
(function () {
  'use strict';

  const W = () => window.ImportWaitingLogic;
  const IH = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const exp = (id, projet, ope, extra) => Object.assign({
    id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const proj = (id, name, extra) => Object.assign({ id, Acronyme: name.replace(/\s+/g, '').slice(0, 8).toUpperCase(), Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }, extra);
  // 10 : dans l'export sous le même nom, sans ligne OPE : « à confirmer » (le rapprochement par le nom seul n'est pas tranché), prêt à écrire une fois confirmé ; 11 : l'export le nomme autrement (écart orange) → à régler ; 12 : comme 11, mis « Plus tard » ; 13 : absent de l'export.
  const PROJETS = [
    proj(10, 'Projet sans ligne'),
    proj(11, 'Projet Deux', { Ligne_OPE: ['L', 1] }),
    proj(12, 'Projet Trois', { Ligne_OPE: ['L', 2] }),
    proj(13, 'Projet Absent')
  ];
  const LIGNES = [{ id: 1, N_OPE: 'OPE-DEUX', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-TROIS', installe_chez: 1, Type_ligne_OPE: 'Projet' }];
  const EXPORT = () => [exp(1, 'Projet sans ligne', 'OPE-NEW'), exp(2, 'Projet Deux (export)', 'OPE-DEUX'), exp(3, 'Projet Trois (export)', 'OPE-TROIS')];
  const input = extra => Object.assign({ rows: EXPORT(), lots: [], projets: PROJETS, lignes: LIGNES, programmes: PROGRAMMES, structures: STRUCTURES, now: Date.UTC(2026, 11, 4) }, extra);
  // Brouillon de tri : le projet 10 confirmé (la ligne OPE sera créée à « Écrire »), le projet 12 mis « Plus tard ».
  const LATER = JSON.stringify({ v: 1, edits: [['projet trois export|later', '1']], decisions: [['projet sans ligne', { mode: 'project', projectId: 10, confirmed: true }]] });

  describe('Projets en attente dans l\'import — règles pures', function () {
    it('prêt à écrire, à régler, plus tard : le même état que le tableau de la page d\'import ; absent de l\'export ou inchangé : rien', function () {
      const result = W().compute(input({ draftJson: LATER }));
      assertTrue(result.ready);
      const status = id => (result.byProject.get(id) || {}).status || null;
      assertEqual(status(10), 'ready', 'rapprochement confirmé, ligne OPE à créer : prêt à écrire');
      assertEqual(status(11), 'todo', 'nom différent : écart orange = à régler');
      assertEqual(status(12), 'later', 'mis de côté : « Plus tard »');
      assertEqual(status(13), null, 'absent de l\'export : rien à dire');
      assertEqual(result.byProject.get(11).anomalies, 1);
      assertDeepEqual(result.byProject.get(10).opes, [{ code: 'OPE-NEW', how: 'à créer' }], 'la ligne que « Écrire » créera');
      assertDeepEqual(result.counts, { todo: 1, later: 1, ready: 1 });
    });

    it('sans le brouillon « Plus tard », le projet 12 redevient « à régler » ; un projet mis de côté (« skip ») n\'attend plus rien', function () {
      const plain = W().compute(input());
      assertEqual(plain.byProject.get(12).status, 'todo');
      assertEqual(plain.byProject.get(10).status, 'todo', 'rapprochement par le nom seul, pas encore confirmé : à régler');
      const skip = JSON.stringify({ v: 1, edits: [], decisions: [['projet deux export', { mode: 'skip' }]] });
      assertEqual(W().compute(input({ draftJson: skip })).byProject.get(11), undefined, 'écarté de l\'écriture : l\'import n\'attend rien');
    });

    it('un envoi refusé, annulé ou d\'essai ne compte pas ; export vide = rien (jamais d\'erreur)', function () {
      const refused = W().compute(input({ lots: [{ Lot: '2026-11-30T09:00:00Z', Statut: 'Refuse' }] }));
      assertEqual(refused.byProject.size, 0, 'envoi refusé : le projet n\'attend pas dans l\'import');
      const empty = W().compute(input({ rows: [] }));
      assertTrue(!empty.ready && empty.byProject.size === 0);
      assertTrue(!W().compute(null).ready);
    });

    it('brouillon : la copie du navigateur gagne quand elle est au moins aussi récente que celle de Grist, sinon Grist ; illisible = aucun choix', function () {
      const remote = [{ Contenu: 'ancien', Modifie_le: 100 }, { Contenu: LATER, Modifie_le: 200 }];
      assertEqual(W().pickDraft(remote, null), LATER, 'la dernière ligne de Import_Brouillon');
      assertEqual(W().pickDraft(remote, { json: 'local', at: 200 }), 'local', 'à égalité à la seconde, la copie locale');
      assertEqual(W().pickDraft(remote, { json: 'local', at: 150 }), LATER, 'copie locale plus ancienne : Grist');
      assertEqual(W().pickDraft([], null), '');
      const bad = W().parseDraft('{pas du json');
      assertEqual(bad.edits.size + bad.decisions.size, 0);
      assertEqual(W().readLocalDraft({ getItem() { throw new Error('bloqué'); } }), null, 'stockage bloqué : pas de copie');
    });

    it('un projet en conflit de rapprochement : les candidats sont tous « à régler »', function () {
      const projets = PROJETS.concat([proj(14, 'Projet Deux bis', { Ligne_OPE: ['L', 1] })]);
      const result = W().compute(input({ projets }));
      assertEqual((result.byProject.get(11) || {}).status, 'todo');
      assertEqual((result.byProject.get(14) || {}).status, 'todo', 'les deux projets qui portent OPE-DEUX sont concernés');
    });
  });

  // ===========================================================================================================
  // Page : tiroir des alertes, onglet « À compléter »
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const p = (id, acr, name, extra) => Object.assign({ id, Acronyme: acr, Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', c2026_M10_Fonctionnement: 50000 }, extra);
  // SANSOPE : confirmé dans l'import (prêt à écrire) ; ATTEND : rapprochement par le nom, pas confirmé (à régler) ; LIBRE : pas dans l'export.
  const PAGE_PROJETS = [p(1, 'SANSOPE', 'Projet sans ligne'), p(2, 'ATTEND', 'Projet Deux'), p(3, 'LIBRE', 'Projet Libre')];
  const BROUILLON = [{ id: 1, Contenu: JSON.stringify({ v: 1, edits: [], decisions: [['projet sans ligne', { mode: 'project', projectId: 1, confirmed: true }]] }), Nb_choix: 1, Modifie_le: 100 }];
  async function loadPage(tables) {
    window.__mockSetTable('Projets', columnar(PAGE_PROJETS));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    window.__mockSetTable('Structures', columnar(STRUCTURES));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-X', totalCPConsomme: 0, Consomme_AE: 0 }]));
    window.__mockSetTable('Depenses_OPE', columnar([]));
    Object.entries(tables || {}).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    try { localStorage.removeItem(W().DRAFT_STORAGE_KEY); } catch (err) { /* stockage bloqué */ }
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    view().classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
  }
  function unloadPage() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const openOpeTab = () => { click(byId('db-alerts-btn')); click(byId('db-alerts').querySelector('[data-db-alert-tab="ope"]')); };
  const cardOf = acr => Array.from(byId('db-alerts').querySelectorAll('.db-acard')).find(card => card.querySelector('.db-acr').textContent === acr);

  describe('Dashboard — alertes « À compléter » : le projet attend déjà dans l\'import UB Invest', function () {
    it('chaque carte dit où en est le projet dans l\'import (prêt à écrire, à régler) ; un projet absent de l\'export n\'a rien ; le résumé compte les projets concernés', async function () {
      await loadPage({ Import_Financements: [exp(1, 'Projet sans ligne', 'OPE-NEW'), exp(2, 'Projet Deux', 'OPE-DEUX')], Import_Brouillon: BROUILLON });
      window.__TEST_CALLS__.length = 0;
      openOpeTab();
      const ready = cardOf('SANSOPE').querySelector('.db-aimp');
      assertTrue(!!ready, 'la carte du projet prêt à écrire a sa ligne');
      assertEqual(norm(ready.textContent), 'Dans l\'import UB Invest : prêt à écrire · OPE-NEW à créer');
      assertTrue(ready.classList.contains('is-ready'));
      const todo = cardOf('ATTEND').querySelector('.db-aimp');
      assertTrue(/^Dans l'import UB Invest : à régler \(\d+\) · OPE-DEUX à créer$/.test(norm(todo.textContent)), norm(todo.textContent));
      assertTrue(todo.classList.contains('is-todo'));
      assertEqual(cardOf('LIBRE').querySelector('.db-aimp'), null, 'absent de l\'export : l\'alerte reste à traiter dans la fiche');
      const sums = Array.from(byId('db-alerts').querySelectorAll('.db-asr')).map(el => norm(el.textContent));
      assertTrue(sums.includes('Dans l\'import2'), 'résumé : 2 projets sur 3 sont dans l\'import : ' + sums.join(' / '));
      assertIncludes(byId('db-alerts').querySelector('.db-aleg').textContent, 'la fiche se complète alors toute seule');
      assertEqual(window.__TEST_CALLS__.filter(call => /^Import_/.test(call.table || '')).length, 0, 'lecture seule : rien n\'est écrit dans les tables de l\'import');
      unloadPage();
    });

    it('le clic ouvre l\'import et ferme le tiroir', async function () {
      await loadPage({ Import_Financements: [exp(1, 'Projet sans ligne', 'OPE-NEW')], Import_Brouillon: BROUILLON });
      const page = window.ImportHistoriquePage, original = page.open;
      let opened = 0;
      page.open = () => { opened += 1; return Promise.resolve(); };
      try {
        openOpeTab();
        click(cardOf('SANSOPE').querySelector('.db-aimp'));
        assertEqual(opened, 1, 'l\'import s\'ouvre');
        assertEqual(byId('db-alerts').hidden, true, 'le tiroir se ferme');
      } finally { page.open = original; unloadPage(); }
    });

    it('« Plus tard » est dit tel quel, et la copie locale du brouillon, plus récente que celle de Grist, fait foi', async function () {
      await loadPage({ Import_Financements: [exp(1, 'Projet sans ligne', 'OPE-NEW'), exp(2, 'Projet Deux', 'OPE-DEUX')], Import_Brouillon: BROUILLON });
      const local = JSON.stringify({ v: 1, edits: [['projet deux|later', '1']], decisions: [['projet sans ligne', { mode: 'project', projectId: 1, confirmed: true }]] });
      localStorage.setItem(W().DRAFT_STORAGE_KEY, JSON.stringify({ json: local, at: 500 }));
      openOpeTab();
      assertEqual(norm(cardOf('ATTEND').querySelector('.db-aimp').textContent), 'Dans l\'import UB Invest : mis de côté (« Plus tard ») · OPE-DEUX à créer');
      assertTrue(cardOf('ATTEND').querySelector('.db-aimp').classList.contains('is-later'));
      try { localStorage.removeItem(W().DRAFT_STORAGE_KEY); } catch (err) { /* sans objet */ }
      unloadPage();
    });

    it('sans export (table absente ou vide) : aucune mention, aucun nombre de plus, aucune erreur', async function () {
      await loadPage({});
      openOpeTab();
      assertEqual(byId('db-alerts').querySelectorAll('.db-aimp').length, 0);
      assertTrue(!Array.from(byId('db-alerts').querySelectorAll('.db-asr')).some(el => /Dans l'import/.test(el.textContent)));
      assertTrue(byId('db-alerts').querySelectorAll('.db-acard').length >= 1, 'les alertes restent affichées');
      unloadPage();
    });
  });
})();
