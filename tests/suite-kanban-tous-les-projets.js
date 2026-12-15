/**
 * Non-regression suite : TOUS les projets sont dans le Kanban quand aucun filtre n'est choisi (15/12/2026, Antoine : « j'ai encore des projets qui n'apparaissent pas dans le
 * kanban quand aucun filtre n'est sélectionné… ils doivent TOUS y être »).
 *
 * Chemins par lesquels un projet pouvait sortir du tableau, un test chacun :
 *  1. une valeur piégée dans N'IMPORTE quel champ affiché (pas seulement le statut) : la carte échouait et emportait toutes les autres → carte minimale, jamais une exception ;
 *  2. un statut illisible : classé « À classer », jamais une exception ;
 *  3. un filtre que la ligne ne sait pas évaluer : la ligne reste affichée ;
 *  4. des lignes homonymes (même nom, même type), des projets fils, des types inconnus : une carte chacune ;
 *  5. une colonne MASQUÉE (préférence retenue) : le nombre de projets cachés est dit sur son bouton et au diagnostic ; une colonne repliée garde toutes ses cartes ;
 *  6. un filtre retenu dans les préférences : « Réinitialiser » est à l'écran et rend tous les projets ;
 *  7. un dessin qui échoue : l'erreur est dite avec « Réessayer » (jamais un tableau vide ou périmé en silence) ;
 *  8. la table Projets qui n'est pas un tableau : pas d'exception.
 * La règle générale : sans filtre ni colonne masquée, le nombre de cartes = le nombre de lignes de Projets, quelles que soient les données (jeux tirés au hasard, graine fixe).
 *
 * La mise en page (une colonne au-delà du bord droit à 1100 px, « Projet en cours » hors de l'écran avec « À classer ») est gardée par le parcours (kind `colonne-hors-ecran`).
 */
(function () {
  'use strict';

  async function loadState(edit) {
    const tables = await window.CoreGrist.loadAllTables();
    if (edit) edit(tables);
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    resetFilters();
    window.renderProjectsKanban();
    return tables;
  }
  function resetFilters() {
    ['filter-bailleur', 'filter-programme', 'filter-instance'].forEach(id => { const el = document.getElementById(id); if (el) { el.dataset.selectedValues = ''; el.value = ''; } });
    const search = document.getElementById('filter-search'); if (search) search.value = '';
  }
  const cards = () => Array.from(document.querySelectorAll('#projects-kanban .project-card'));
  const ids = () => cards().map(card => String(card.dataset.projectId));
  const column = label => Array.from(document.querySelectorAll('#projects-kanban .kanban-column')).find(section => section.querySelector('h3')?.textContent.trim() === label) || null;
  const noBanner = () => assertEqual(document.querySelectorAll('#projects-kanban .kanban-error').length, 0, 'aucune erreur de dessin');
  function assertAll(tables, label) {
    const expected = tables.Projets.map(p => String(p.id));
    const shown = ids();
    assertEqual(shown.length, expected.length, `${label} : autant de cartes que de lignes de Projets`);
    assertEqual(expected.filter(id => !shown.includes(id)).length, 0, `${label} : projets absents du Kanban`);
    noBanner();
  }
  // Valeurs de toute sorte qu'une cellule Grist (ou une ligne abîmée) peut contenir.
  const NASTY = () => [null, undefined, '', ' ', 0, -1, 1e21, true, false, 'x'.repeat(3000), '<img src=x onerror=alert(1)>', '"\'&<>', {}, [], ['L'], ['L', 999999], ['E', 'NameError', 'x'], ['C'], ['d', 1e12], { id: 77 }, { id: null }, ['L', { id: 5 }], 'Ligne\nsur\nplusieurs'];
  const DISPLAYED = ['Acronyme', 'Projet', 'Programme', 'Programme_Axe_InnovationS', 'Porteur_1', 'Porteur', 'porteur_1', 'Accompagnateur', 'Instance_ratachee', 'Instance', 'Type_projet', 'Convention_de_reversement',
    'Conventions_statut', 'Statut_operationnel_projet', 'Statut_Financier', 'Statut_Macro', 'Description_rapide_projet', 'Projet_parent'];

  describe('Kanban — sans filtre, TOUS les projets sont là (15/12/2026)', function () {
    it('des valeurs piégées dans TOUS les champs affichés (graine fixe, 400 projets) : autant de cartes que de lignes de Projets, aucune erreur', async function () {
      let seed = 20261215;
      const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
      const nasty = NASTY();
      const tables = await loadState(t => {
        const base = t.Projets[0];
        t.Projets = Array.from({ length: 400 }, (_, i) => {
          const row = Object.assign({}, base, { id: 5000 + i });
          DISPLAYED.forEach(name => { if (rand() < 0.35) { const v = nasty[Math.floor(rand() * nasty.length)]; if (v === undefined) delete row[name]; else row[name] = JSON.parse(JSON.stringify(v === undefined ? null : v)); } });
          return row;
        });
      });
      assertAll(tables, '400 projets piégés');
    });

    it('une carte qui échoue (valeur dont la lecture lève) ne retire pas les autres : carte minimale, cliquable, avec sa raison', async function () {
      const hostile = { toString() { throw new Error('valeur illisible'); } };
      const tables = await loadState(t => { t.Projets[1].Acronyme = hostile; t.Projets[2].Projet = hostile; t.Projets[2].Acronyme = ''; t.Projets[3].Statut_Macro = hostile; t.Projets[4].Porteur_1 = hostile; });
      assertAll(tables, 'valeurs qui lèvent');
      const broken = cards().find(card => String(card.dataset.projectId) === String(tables.Projets[1].id));
      assertIncludes(broken.textContent, 'Carte illisible');
      assertIncludes(broken.querySelector('.project-substatus').className, 'is-unclassified');
      const opened = []; const original = window.ProjectModal.open;
      window.ProjectModal.open = project => opened.push(project.id);
      try { broken.click(); } finally { window.ProjectModal.open = original; }
      assertDeepEqual(opened, [tables.Projets[1].id]);
    });

    it('un statut dont la lecture lève : le projet reste affiché (dans une colonne ou dans « À classer »), jamais perdu', async function () {
      const hostile = { toString() { throw new Error('statut illisible'); } };
      const tables = await loadState(t => { t.Projets[0].Statut_Macro = hostile; t.Projets[0].Statut_operationnel_projet = hostile; });
      assertAll(tables, 'statut qui lève');
    });

    it('lignes homonymes (même nom, même type), projets fils et types inconnus : une carte chacun', async function () {
      const tables = await loadState(t => {
        const base = t.Projets[0];
        const types = ['Prolongation', 'Réattribution', 'Initiale', 'À qualifier', 'Zorglub', '', null, undefined, ['L', 1], 'prolongation '];
        t.Projets = Array.from({ length: 30 }, (_, i) => {
          const row = Object.assign({}, base, { id: 9000 + i, Acronyme: 'MEME', Projet: 'Même titre', Type_projet: types[i % types.length], Projet_parent: i % 3 ? 9000 + (i - 1) : 0, Statut_Macro: 'En cours' });
          if (row.Type_projet === undefined) delete row.Type_projet;
          return row;
        });
      });
      assertAll(tables, 'homonymes, fils, types');
    });

    it('les préférences retenues : un filtre en mémoire se voit (« Réinitialiser » à l\'écran) et le lever rend TOUS les projets', async function () {
      const tables = await loadState();
      const input = document.getElementById('filter-programme');
      input.dataset.selectedValues = 'Programme disparu'; window.renderProjectsKanban();
      assertTrue(ids().length < tables.Projets.length, 'le filtre retenu écarte des projets');
      const reset = document.getElementById('clear-filters');
      assertFalse(reset.hidden, 'le bouton « Réinitialiser » est affiché dès qu\'un filtre est actif');
      reset.click();
      assertAll(tables, 'filtre levé');
      assertTrue(reset.hidden, 'et le bouton disparaît');
    });

    it('un filtre que la ligne ne sait pas évaluer (la recherche lève sur cette ligne) : la ligne reste affichée, jamais retirée en silence', async function () {
      const tables = await loadState();
      const PT = window.CoreProjectType; const original = PT.matches; const target = tables.Projets[0];
      PT.matches = (project, search) => { if (project === target) throw new Error('type illisible'); return original(project, search); };
      try {
        const search = document.getElementById('filter-search');
        search.value = 'zzz-aucun-projet-ne-porte-ce-nom'; window.renderProjectsKanban();
        assertDeepEqual(ids(), [String(target.id)], 'seule la ligne que le filtre ne sait pas lire reste affichée');
      } finally { PT.matches = original; resetFilters(); window.renderProjectsKanban(); }
      assertAll(tables, 'filtre levé');
    });

    it('colonne repliée : toutes ses cartes restent dans le tableau (seul le dépliage est caché) et son compteur dit combien', async function () {
      const tables = await loadState(t => t.Projets.forEach(p => { p.Statut_Macro = 'En cours'; p.Statut_operationnel_projet = 'En cours'; p.Convention_de_reversement = false; }));
      const running = column('Projet en cours');
      assertTrue(running.classList.contains('is-collapsed'), 'repliée par défaut');
      assertTrue(running.querySelectorAll('.project-card').length > 0, 'des projets sont dans « Projet en cours »');
      assertEqual(running.querySelector('.kanban-count').textContent, String(running.querySelectorAll('.project-card').length), 'le compteur dit combien de cartes elle garde');
      assertAll(tables, 'colonne repliée');
    });

    it('colonne masquée : le bouton qui la rend dit combien de projets elle cache, et le diagnostic l\'écrit', async function () {
      const tables = await loadState(t => t.Projets.forEach((p, i) => { p.Statut_Macro = i % 2 ? 'Finance_En Attente Gestionnaire' : 'En cours'; p.Statut_operationnel_projet = i % 2 ? 'En attente des dispo des fonds' : 'En cours'; p.Convention_de_reversement = false; }));
      const target = column('Installation des fonds');
      const hiddenCount = Number(target.querySelector('.kanban-count').textContent);
      assertTrue(hiddenCount > 0, 'des projets sont dans « Installation des fonds »');
      target.querySelector('[data-hide-column]').click();
      assertEqual(ids().length, tables.Projets.length - hiddenCount, 'les projets de la colonne masquée ne sont plus à l\'écran');
      const chip = document.querySelector('#kanban-hidden-columns .kanban-restore-chip');
      assertIncludes(chip.textContent, `(${hiddenCount})`, 'le bouton dit le nombre de projets cachés');
      assertIncludes(chip.getAttribute('aria-label'), String(hiddenCount));
      await window.CoreGrist.loadAllTables();
      const check = window.CoreAccess.problems().find(p => p.scope === 'check' && p.pages.includes('Kanban') && /masquées/.test(p.headline));
      assertTrue(!!check, 'le diagnostic signale les colonnes masquées');
      assertIncludes(check.headline, String(hiddenCount));
      assertIncludes(check.detail, `Installation des fonds (${hiddenCount})`);
      assertIncludes(check.detail, `${tables.Projets.length} ligne`, 'et le nombre de lignes lues dans Projets, à comparer avec Grist');
      chip.click();
      assertAll(tables, 'colonne rendue');
      assertTrue(!window.CoreAccess.problems().find(p => p.scope === 'check' && p.pages.includes('Kanban') && /masquées/.test(p.headline)), 'plus rien à signaler une fois rendue');
    });

    it('le dessin échoue : l\'erreur est dite avec « Réessayer », et le bouton remet tout le tableau', async function () {
      const tables = await loadState(t => { t.Projets[0].Statut_Macro = ['E', 'NameError', 'x']; });
      const KS = window.CoreKanbanStatus; const original = KS.summary;
      KS.summary = () => { throw new Error('panne simulée'); };
      try { window.renderProjectsKanban(); } finally { KS.summary = original; }
      const banner = document.querySelector('#projects-kanban .kanban-error');
      assertTrue(!!banner, 'une erreur est affichée au lieu d\'un tableau vide ou périmé');
      assertIncludes(banner.textContent, 'panne simulée');
      const retry = banner.querySelector('[data-kanban-retry]');
      assertTrue(!!retry && retry.textContent.trim() === 'Réessayer', 'avec un bouton qui règle le problème');
      retry.click();
      assertAll(tables, 'après « Réessayer »');
    });

    it('la table Projets n\'est pas un tableau (lecture ratée) : pas d\'exception, tableau vide sans erreur de dessin', async function () {
      await loadState();
      window.CoreState.setTable('Projets', null); window.renderProjectsKanban();
      assertEqual(ids().length, 0);
      noBanner();
      window.CoreState.setTable('Projets', { oups: true }); window.renderProjectsKanban();
      assertEqual(ids().length, 0);
      noBanner();
      await loadState();
    });
  });
})();
