/**
 * Non-regression suite : les nombres des puces disent ce que le tableau montre — 04/12/2026.
 *
 * Antoine (capture) : « fait étrange ici : Modifications dit "3" mais aucun projet listé » ; le filtre « Financeur » (InnovationS) cachait les 3 projets, la puce comptait pourtant tout. Et le pied de page
 * disait « 3 à écrire » avec un bouton « Rien à écrire ».
 *
 *  - le nombre d'une puce est celui des projets qu'elle montre AVEC les filtres en cours (financeur, recherche, filtres de colonnes) ; sans filtre, c'est le compte du pied de page ;
 *  - le pied de page compte toujours tout (ce qui s'écrit ne dépend pas de l'affichage) ;
 *  - un tableau vide dit par quoi les projets sont masqués, avec un bouton pour effacer ces filtres ;
 *  - une « Modification » que le plan n'écrit pas (colonne calculée dans Grist, valeur déjà rattachée…) n'est pas « à écrire » : elle passe en « Inchangé » avec la raison, le pied de page et le bouton disent la même chose.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const FIN_KEY = 'suiviProjetInnovationS:importFinanceur';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  // Trois projets de Grist sans programme : l'export le complète (« Modification », à écrire). Deux sont financés par InnovationS, un par la Région.
  const SPEC = [['Projet Alpha', 'InnovationS'], ['Projet Beta', 'InnovationS'], ['Projet Gamma', 'Région Test']];
  const journal = () => SPEC.map(([name, financeur], i) => ({
    id: i + 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: financeur, N_OPE: 'OPE-' + (i + 1), Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }));
  const projets = () => SPEC.map(([name], i) => ({ id: 11 + i, Acronyme: 'P' + (i + 1), Projet: name, Programme: 0, Ligne_OPE: ['L', i + 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }));
  // Le libellé et la ligne budgétaire de l'OPE sont déjà dans Grist (l'import les copie depuis le 15/12/2026 ; aucun interrupteur de test) : ces scénarios parlent d'autre chose.
  const INFO = { Libelle_Operation_IGEO: '', Ligne_Budgetaire_IGEO: 'CRB / SO' };
  const lignes = () => SPEC.map((spec, i) => Object.assign({ id: i + 1, N_OPE: 'OPE-' + (i + 1), installe_chez: 1, Type_ligne_OPE: 'Projet' }, INFO));

  async function setup() {
    window.SubNav.wire(); window.DashboardPage.setBailleurs('both'); // ces tests lisent tous les projets ; le financeur du sous-header se choisit dans le test
    try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ }
    window.__mockSetTable('Import_Financements', columnar(journal()));
    window.__mockSetTable('Projets', columnar(projets()));
    window.__mockSetTable('Lignes_OPE', columnar(lignes()));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    P().resetState();
    await P().open();
  }
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ } window.DashboardPage.setBailleurs('inn'); P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };
  const count = f => { const chip = document.querySelector(`[data-ih-filter="${f}"] .kanban-count`); return chip ? Number(chip.textContent) : null; };
  const names = () => Array.from(document.querySelectorAll('tr[data-ih-entry]')).map(tr => tr.querySelector('td.s2 .v').textContent.trim());
  // Le financeur est celui du sous-header (js/core/subnav.js ; 08/12/2026) : un nom d'export InnovationS = « InnovationS », tout autre = « Idex » ; '' = « Les deux ».
  const setFin = name => window.DashboardPage.setBailleurs(!name ? 'both' : (name === 'InnovationS' ? 'inn' : 'idex'));
  const filterBy = value => { setFin(value); P().render(); };

  describe('Import — les nombres des puces suivent les filtres d\'affichage', function () {
    it('sans filtre : les puces donnent le compte du pied de page (3 modifications, 3 à écrire)', withClean(async function () {
      await setup();
      assertEqual(P().state.table.okMod, 3, 'départ : trois modifications');
      assertEqual(count('mod'), 3);
      assertIncludes(document.querySelector('.ih-tally').textContent, '3 à écrire');
      assertEqual(P().state.table.plan.actionCount > 0, true);
    }));

    it('filtre « Financeur » : la puce Modifications annonce ce qu\'elle montre, le pied de page compte toujours tout', withClean(async function () {
      await setup();
      filterBy('Région Test');
      assertEqual(count('mod'), 1, 'un seul projet de la Région');
      click(document.querySelector('[data-ih-filter="mod"]'));
      assertDeepEqual(names(), ['Projet Gamma'], 'la liste montre ce que la puce annonce');
      assertIncludes(document.querySelector('.ih-tally').textContent, '3 à écrire', 'le pied de page ne dépend pas de l\'affichage');
      assertIncludes(document.querySelector('[data-ih-filter="mod"]').getAttribute('title'), '2 projets masqués par : financeur « Idex »');
      filterBy('InnovationS');
      assertEqual(count('mod'), 2); assertDeepEqual(names().sort(), ['Projet Alpha', 'Projet Beta']);
    }));

    it('tout est masqué : le tableau vide dit par quoi (financeur, recherche) et propose d\'effacer ; la puce annonce 0, pas 3', withClean(async function () {
      await setup();
      click(document.querySelector('[data-ih-filter="mod"]'));
      filterBy('Région Test');
      P().state.search = 'Alpha'; P().render();
      assertEqual(count('mod'), 0, 'la puce dit 0 : rien ne correspond');
      assertEqual(names().length, 0);
      const empty = document.querySelector('.ih-empty');
      assertIncludes(empty.textContent, 'Masqués par : financeur « Idex », recherche « Alpha »');
      click(empty.querySelector('[data-ih-clear-filters]'));
      assertEqual(window.DashboardPage.bailleurMode(), 'both'); assertEqual(P().state.search, '');
      assertDeepEqual(names().sort(), ['Projet Alpha', 'Projet Beta', 'Projet Gamma']);
      assertEqual(count('mod'), 3, 'les nombres reviennent');
      assertEqual(localStorage.getItem(FIN_KEY), null, 'le filtre financeur n\'est plus retenu');
    }));

    it('filtre de colonne : la puce suit aussi les filtres de colonnes', withClean(async function () {
      await setup();
      P().state.colHide = { name: new Set(['Projet Alpha']) }; P().render();
      assertEqual(count('mod'), 2);
      P().state.colHide = {}; P().render();
      assertEqual(count('mod'), 3);
    }));
  });

  describe('Import — une modification que rien ne peut écrire n\'est pas « à écrire »', function () {
    const GRIST_FORMULA = (table, col) => table === 'Projets' && col === 'Programme';
    function build(isFormula) {
      const rows = journal().map((row, i) => Object.assign({}, row, { id: i + 1 }));
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: projets(), lignes: lignes(), programmes: PROGRAMMES, structures: STRUCTURES, isFormula });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      return L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: Date.UTC(2026, 11, 4) });
    }

    it('témoin : la colonne Programme s\'écrit, les trois projets sont des modifications à écrire', function () {
      const table = build();
      assertEqual(table.okMod, 3); assertEqual(table.ready, 3); assertTrue(table.plan.actionCount > 0);
      assertFalse(table.rows.some(row => row.noOpWhy));
    });

    it('colonne Programme calculée dans Grist (jamais écrite) : rien à écrire, donc « Inchangé » avec la raison ; compteurs, plan et pied de page concordent', function () {
      const table = build(GRIST_FORMULA);
      assertEqual(table.plan.actionCount, 0, 'le plan n\'écrit rien');
      assertEqual(table.okMod, 0, 'plus de « modification » qui ne s\'écrit pas'); assertEqual(table.okSame, 3); assertEqual(table.ready, 0);
      assertEqual(table.mod, 0); assertEqual(table.same, 3);
      table.rows.forEach(row => { assertEqual(row.state, 'same'); assertIncludes(row.noOpWhy, 'colonne non écrivable dans Projets (formule ou absente) : Programme'); });
      assertEqual(table.okMod + table.okAdd + table.okSame + table.todo + table.later + table.skip, table.projects, 'chaque projet dans une seule case');
    });

    it('page : la ligne dit pourquoi, le pied de page et le bouton disent la même chose (rien à écrire)', withClean(async function () {
      await setup();
      const s = P().state;
      s.ctx.isFormula = GRIST_FORMULA; s.ctx.withAmounts = false; // les montants des OPE ne sont pas l'objet : seule la colonne calculée empêche d'écrire
      s.table = L().buildTable({ entries: s.entries, matches: s.matches, decisions: s.decisions, edits: s.edits, ctx: s.ctx, now: Date.now() });
      P().render();
      assertEqual(count('mod'), 0);
      click(document.querySelector('[data-ih-filter="same"]'));
      assertEqual(names().length, 3, 'les trois sont dans « Inchangés »');
      assertIncludes(document.querySelector('tr[data-ih-entry] td.s1.st').textContent, 'écart non écrit : colonne non écrivable dans Projets (formule ou absente) : Programme');
      assertIncludes(document.querySelector('.ih-note').textContent, 'Rien à écrire');
      assertTrue(byId('ih-write-open').disabled, 'le bouton ne propose rien à écrire');
      assertFalse(document.querySelector('.ih-tally').textContent.includes('à écrire'), 'et le pied de page ne parle plus de projets « à écrire »');
    }));
  });

  // Tableau vide (04/12/2026, Antoine, puce « Rattachements (12) » avec le financeur InnovationS : « Masqués par : financeur InnovationS » alors que les 12 étaient les lignes « Sans dossier », en bas).
  describe('Import — un tableau vide n\'accuse les filtres d\'affichage que s\'ils cachent vraiment des projets', function () {
    const FAB = 'Fab Lab Coh@bit', OPE = 'OPE-2023-0015';
    const proj = (id, name, extra = {}) => Object.assign({ id, Acronyme: 'FL' + id, Projet: name, Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2023, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }, extra);
    const journalFab = () => [{ id: 1, Lot: '2026-12-04T09:00:00Z', Programme: 'FARE', Projet: FAB, Financeur: 'InnovationS', N_OPE: OPE, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2023, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 90000 }];
    // Sans dossier seulement : le projet de l'export est seul sur son OPE ; deux postes sans OPE ni parent sont « Sans dossier ».
    const sansDossier = () => [proj(1, FAB), proj(6, 'Technicien laboratoire', { Type_projet: 'Ingenierie_creation', Ligne_OPE: ['L'] }), proj(7, 'Gestionnaire de données', { Type_projet: 'Ingenierie_creation', Ligne_OPE: ['L'] })];
    // Avec un projet à rattacher : deux postes sans parent portent la même OPE que le projet de l'export.
    const aRattacher = () => [proj(1, FAB), proj(3, 'Poste technicien 1'), proj(4, 'Poste technicien 2')];
    async function open(projetsRows) {
      window.SubNav.wire(); window.DashboardPage.setBailleurs('both');
      try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ }
      window.__mockSetTable('Import_Financements', columnar(journalFab()));
      window.__mockSetTable('Projets', columnar(projetsRows));
      window.__mockSetTable('Lignes_OPE', columnar([Object.assign({ id: 1, N_OPE: OPE, installe_chez: 1, Type_ligne_OPE: 'Projet' }, INFO)]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const emptyText = () => (document.querySelector('.ih-t td.ih-empty') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim();
    const gotoChip = id => { P().state.filter = id; P().render(); };

    it('puce Rattachements : seules des lignes « Sans dossier » existent, le tableau est vide et le dit, sans accuser le filtre financeur', withClean(async function () {
      await open(sansDossier());
      assertEqual(P().state.table.rows.filter(row => row.rattach && (row.rattach.pending || row.rattach.todo || row.rattach.toAttach)).length, 0, 'aucun projet à rattacher');
      setFin('InnovationS'); gotoChip('rat');
      assertEqual(document.querySelector('[data-ih-filter="rat"] .kanban-count').textContent, '2', 'la puce compte les 2 lignes « Sans dossier »');
      const text = emptyText();
      assertTrue(!/Masqués par/.test(text), 'le filtre financeur ne cache rien : pas de « Masqués par »');
      assertIncludes(text, 'Aucun projet d\'UB Invest n\'a de ligne de Grist à rattacher');
      assertIncludes(text, 'Les 2 lignes « Sans dossier » sont juste en dessous');
      assertEqual(document.querySelectorAll('[data-ih-ra-orph-line]').length, 2, 'et elles y sont');
      assertEqual(document.querySelector('[data-ih-clear-filters]'), null, 'rien à effacer');
    }));

    it('la recherche cache les lignes « Sans dossier » : on ne dit pas qu\'elles sont en dessous', withClean(async function () {
      await open(sansDossier());
      P().state.search = 'zzz-introuvable'; gotoChip('rat');
      assertTrue(!/juste en dessous/.test(emptyText()), 'le bloc est vide : rien « en dessous »');
      assertTrue(!!document.querySelector('.ih-t td.ih-empty'), 'un message reste affiché');
    }));

    it('un projet à rattacher caché par le filtre financeur : là, « Masqués par » est vrai et le bouton efface le filtre', withClean(async function () {
      await open(aRattacher());
      assertEqual(P().state.table.rows[0].rattach.pending, 2, 'deux postes à rattacher');
      setFin('Région Test'); gotoChip('rat');
      const text = emptyText();
      assertIncludes(text, 'Masqués par : financeur « Idex »');
      click(document.querySelector('[data-ih-clear-filters]'));
      assertEqual(window.DashboardPage.bailleurMode(), 'both', 'le financeur est levé avec les autres filtres');
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 1, 'le projet à rattacher revient');
    }));

    it('puce vide sans rien de caché : « Aucun projet dans cette catégorie », même avec un filtre qui ne change rien', withClean(async function () {
      await open(sansDossier());
      gotoChip('skip');
      assertEqual(emptyText(), 'Aucun projet ne correspond à ce filtre.');
      setFin('InnovationS'); P().render();
      const text = emptyText();
      assertTrue(!/Masqués par/.test(text), 'aucun projet écarté, filtre ou non');
      assertIncludes(text, 'Aucun projet dans cette catégorie');
    }));
  });
}());
