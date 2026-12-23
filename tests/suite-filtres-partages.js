/**
 * Non-regression suite : la recherche, le programme et l'instance suivent entre Projets, Administratif et Installation des fonds (js/core/shared-filters.js, 23/12/2026 : la même recherche se tapait
 * trois fois). Règle testée pour CHAQUE page de départ et chaque page d'arrivée, jamais pour un seul trajet.
 */
(function () {
  'use strict';
  const S = () => window.CoreSharedFilters, NAMES = ['projets', 'admin', 'install'];
  const RENDER = { projets: () => window.renderProjectsKanban(), admin: () => window.renderAdministratif(), install: () => window.renderInstallation() };
  const LOAD = { projets: () => window.loadKanbanUserPreferences(), admin: () => window.loadAdministratifUserPreferences(), install: () => window.loadInstallationUserPreferences() };
  const CLEAR = { projets: 'clear-filters', admin: 'admin-clear-filters', install: 'install-clear-filters' };
  const el = id => document.getElementById(id);
  const type = (page, value) => { const input = el(S().PAGES[page].search); input.value = value; fire(input, 'input'); };
  function pick(page, kind, at) {
    const id = S().PAGES[page][kind];
    fire(el(id), 'focus');
    const button = el(`${id}-list`).querySelectorAll('[data-value]')[at];
    fireMouse(button, 'mousedown'); return button.dataset.value;
  }
  async function state() {
    window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
    try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* sans objet */ }
    Object.entries(await window.CoreGrist.loadAllTables()).forEach(([name, data]) => window.CoreState.setTable(name, data));
    NAMES.forEach(page => { const ids = S().PAGES[page]; [ids.programme, ids.instance].forEach(id => { el(id).dataset.selectedValues = ''; }); el(ids.search).value = ''; });
    for (const page of NAMES) { await LOAD[page](); RENDER[page](); }
  }
  const clean = () => { el(CLEAR.projets).click(); };

  describe('Filtres partagés — Projets, Administratif, Installation des fonds', function () {
    NAMES.forEach(from => it(`posés sur « ${from} » (recherche, programme, instance), ils sont déjà là sur les deux autres pages, champs et projets compris ; « Réinitialiser » aussi`, async function () {
      await state();
      type(from, 'inno'); const programme = pick(from, 'programme', 0), instance = pick(from, 'instance', 0);
      NAMES.forEach(page => {
        RENDER[page]();
        assertDeepEqual(S().fields(page), S().fields(from), page);
        assertEqual(el(S().PAGES[page].search).value, 'inno', page);
        assertTrue(el(S().PAGES[page].search).classList.contains('is-active'), `${page} : la recherche en cours se voit`);
        assertEqual(el(S().PAGES[page].programme).value, programme, `${page} : le champ dit le programme`);
        assertEqual(el(S().PAGES[page].instance).value, instance, `${page} : le champ dit l'instance`);
        assertFalse(el(CLEAR[page]).hidden, `${page} : « Réinitialiser » est là`);
      });
      const other = NAMES.find(page => page !== from);
      el(CLEAR[other]).click();
      NAMES.forEach(page => { RENDER[page](); assertDeepEqual(S().fields(page), { Filtre_programme: '', Filtre_instance: '', Filtre_recherche: '' }, page); assertEqual(el(S().PAGES[page].programme).value, '', page); assertFalse(el(S().PAGES[page].search).classList.contains('is-active'), page); });
    }));

    it('un seul exemplaire enregistré : chaque page écrit les mêmes trois colonnes, plus aucune Admin_filtre_* ni Install_filtre_* ; à la réouverture les trois pages le relisent', async function () {
      for (const from of NAMES) {
        await state();
        const before = window.__TEST_CALLS__.length;
        const programme = pick(from, 'programme', 0); await wait(20);
        const written = window.__TEST_CALLS__.slice(before).filter(c => c.type === 'UpdateRecord' && c.table === 'Preferences_Widget');
        assertEqual(written.length, 1, `${from} : une écriture, pas trois`);
        assertEqual(written[0].fields.Filtre_programme, window.CoreUtils.encodeList([programme]));
        assertFalse(Object.keys(written[0].fields).some(col => /^(Admin|Install)_filtre_/.test(col)), from);
        NAMES.forEach(page => { const ids = S().PAGES[page]; el(ids.programme).dataset.selectedValues = ''; });
        for (const page of NAMES) { await LOAD[page](); RENDER[page](); assertEqual(el(S().PAGES[page].programme).value, programme, `${from} → ${page}`); }
      }
      clean();
    });

    it('la même recherche trouve les mêmes projets partout : acronyme, titre, type, avec ou sans accent', async function () {
      await state();
      const projects = window.CoreState.getTable('Projets'), one = projects.find(p => p.Acronyme === 'INNOVX');
      one.Projet = 'Étude des sédiments';
      ['innovx', 'sediments', 'ÉTUDE DES'].forEach(words => { assertTrue(S().matches(one, words), words); assertEqual(projects.filter(p => S().matches(p, words)).length, 1, words); });
      const shown = { projets: '#projects-kanban .project-acronym', admin: '#admin-col-notif .project-acronym', install: '#install-zones .install-acronym' };
      type('projets', 'sédiments');
      NAMES.forEach(page => { RENDER[page](); assertDeepEqual(Array.from(document.querySelectorAll(shown[page])).map(node => node.textContent), ['INNOVX'], page); });
      clean();
    });

    it('taper ne redessine pas les pages cachées : elles sont marquées à refaire, une fois ouvertes elles montrent le filtre', async function () {
      await state();
      const real = window.markViewsStale, calls = [], admin = document.getElementById('admin-col-notif'), before = admin.innerHTML;
      window.markViewsStale = ids => calls.push(ids);
      try { type('projets', 'zz'); type('projets', 'zzz'); } finally { window.markViewsStale = real; }
      assertDeepEqual(calls, [['view-administratif', 'view-installation-fonds'], ['view-administratif', 'view-installation-fonds']]);
      assertEqual(admin.innerHTML, before, 'Administratif n\'a pas bougé');
      clean();
    });

    it('rien ne correspond : une ligne et « Réinitialiser », à la place des volets vides (Administratif, chaque onglet ; Installation) ; le bouton efface partout', async function () {
      const roots = { admin: ['#admin-col-notif', '#admin-col-conv'], install: ['#install-zones'] };
      for (const page of Object.keys(roots)) for (const root of roots[page]) {
        await state();
        assertEqual(document.querySelector(`${root} [data-filters-empty]`), null, `${root} : sans filtre, pas de message`);
        type('projets', 'zzz-introuvable'); RENDER[page]();
        const box = document.querySelector(`${root} [data-filters-empty]`);
        assertTrue(!!box, root); assertEqual(document.querySelector(root).children.length, 1, `${root} : rien d'autre`);
        box.querySelector('button').click();
        NAMES.forEach(name => assertEqual(S().fields(name).Filtre_recherche, '', name));
        assertEqual(document.querySelector(`${root} [data-filters-empty]`), null, `${root} : les projets reviennent`);
        assertTrue(!!document.querySelector(`${root} [data-project-id], ${root} .admin-panel, ${root} .install-ms`), root);
      }
    });

    it('la Finance ne reçoit rien : aucun champ de ses pages n\'est dans le partage', function () {
      const ids = NAMES.flatMap(page => Object.values(S().PAGES[page]));
      assertFalse(ids.some(id => /^(fv|dash|cg|ih|ope)[-_]/.test(id) || /dashboard|finance/.test(id)));
    });
  });
})();
