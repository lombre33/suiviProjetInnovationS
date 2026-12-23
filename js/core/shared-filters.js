/**
 * La recherche, le programme et l'instance suivent d'une page à l'autre : Projets, Administratif, Installation des fonds (23/12/2026, audit des parcours : la même recherche se tapait trois fois).
 *
 * Un seul réglage pour les trois pages : ce qui est choisi sur l'une est déjà posé sur les autres quand on y arrive, et la ligne de préférences de la personne n'en garde qu'un exemplaire
 * (colonnes `Filtre_programme`, `Filtre_instance`, `Filtre_recherche` ; les anciennes `Admin_filtre_*` et `Install_filtre_*` ne sont plus lues ni écrites). Chaque page garde ses réglages à elle
 * (Bailleur, DIESE / AUTRE, volets). La Finance n'est pas concernée : ses filtres changent des montants.
 *
 * API : share(page) après un changement ; apply(page, ligne) au chargement ; fields(page) à l'enregistrement ; matches(projet, texte) ; emptyNotice(page) quand rien ne reste ; COLUMNS (à créer) ; PAGES.
 */
(function (global) {
  'use strict';
  const PAGES = {
    projets: { view: 'view-projects', programme: 'filter-programme', instance: 'filter-instance', search: 'filter-search', clear: 'clear-filters' },
    admin: { view: 'view-administratif', programme: 'admin-filter-programme', instance: 'admin-filter-instance', search: 'admin-filter-search', clear: 'admin-clear-filters' },
    install: { view: 'view-installation-fonds', programme: 'install-filter-programme', instance: 'install-filter-instance', search: 'install-filter-search', clear: 'install-clear-filters' }
  };
  const COLUMNS = ['Filtre_programme', 'Filtre_instance', 'Filtre_recherche'].map(id => ({ id, type: 'Text' }));
  const input = id => document.getElementById(id);
  const list = id => (input(id) && input(id).dataset.selectedValues) || '';
  const read = page => ({ Filtre_programme: list(PAGES[page].programme), Filtre_instance: list(PAGES[page].instance), Filtre_recherche: (input(PAGES[page].search) || {}).value || '' });

  // Seules les valeurs retenues sont posées ; le résumé écrit dans le champ est refait par la page à son prochain dessin (combo.sync).
  // Une recherche en cours se voit (champ bleu, comme une liste cochée) : elle a pu être tapée sur une autre page.
  const highlight = page => { const field = input(PAGES[page].search); if (field) field.classList.toggle('is-active', !!field.value.trim()); };
  function write(page, values) {
    const ids = PAGES[page];
    [[ids.programme, values.Filtre_programme], [ids.instance, values.Filtre_instance]].forEach(([id, value]) => { if (input(id)) input(id).dataset.selectedValues = value || ''; });
    if (input(ids.search)) input(ids.search).value = values.Filtre_recherche || '';
    highlight(page);
  }
  function share(from) {
    const values = read(from), changed = Object.keys(PAGES).filter(page => page !== from && JSON.stringify(read(page)) !== JSON.stringify(values));
    highlight(from);
    changed.forEach(page => write(page, values));
    if (changed.length && typeof global.markViewsStale === 'function') global.markViewsStale(changed.map(page => PAGES[page].view)); // redessinées à leur ouverture, pas à chaque lettre
  }
  function apply(page, row) {
    const values = {};
    COLUMNS.forEach(({ id }) => { const value = row && row[id]; values[id] = typeof value === 'string' ? value : ''; });
    if (!COLUMNS.some(({ id }) => values[id])) return; // rien d'enregistré : ce qui vient d'être tapé pendant le chargement reste
    const lists = value => global.CoreUtils.encodeList(global.CoreUtils.decodeList(value));
    write(page, { Filtre_programme: lists(values.Filtre_programme), Filtre_instance: lists(values.Filtre_instance), Filtre_recherche: values.Filtre_recherche });
  }
  // La même recherche trouve la même chose partout : acronyme, titre, type de la ligne (« prolongation »).
  function matches(project, search) {
    const plain = value => String(value == null ? '' : value).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), wanted = plain(search);
    if (!wanted) return true;
    if (plain(project.Acronyme).includes(wanted) || plain(project.Projet).includes(wanted)) return true;
    return !!global.CoreProjectType && !!global.CoreProjectType.fold(search) && global.CoreProjectType.matches(project, search);
  }

  // Rien à montrer à cause des filtres : une ligne et son bouton, à la place de volets vides (le filtre a pu être posé sur une autre page).
  function emptyNotice(page) {
    return '<div class="absent-table" data-filters-empty><p class="absent-table-text"><strong>Aucun projet pour ces filtres.</strong> Ils sont communs à Projets et Administratif.</p>' +
      `<button type="button" class="absent-table-btn" data-shared-clear="${page}">Réinitialiser</button></div>`;
  }
  document.addEventListener('click', event => {
    const button = event.target && event.target.closest ? event.target.closest('[data-shared-clear]') : null, page = button && PAGES[button.getAttribute('data-shared-clear')];
    if (page && input(page.clear)) input(page.clear).click();
  });

  global.CoreSharedFilters = { PAGES, COLUMNS, share, apply, fields: read, matches, emptyNotice };
}(window));
