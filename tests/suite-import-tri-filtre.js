/**
 * Non-regression suite : filtre par colonne et tri sur le tableau de review — 03/12/2026.
 *
 * Antoine : « il me faudrait un moyen de filtrer par colonne et de trier sur le tableau de review ».
 *
 *  - un petit ▾ dans l'en-tête de chaque colonne du tableau (aucune ligne de plus) ouvre une fenêtre : trier (A → Z / Z → A, plus ancien d'abord pour une date), chercher une valeur
 *    (champ de recherche quand la liste est longue), cocher les valeurs à garder ; ça agit tout de suite ;
 *  - un filtre MASQUE des valeurs : une valeur nouvelle d'un prochain import s'affiche d'office ; une ligne reste affichée si une de ses valeurs (plusieurs OPE, plusieurs structures) n'est pas masquée ;
 *  - une préférence d'affichage retenue dans ce navigateur (par utilisateur), qui ne change jamais ce qui s'écrit ; un résumé dit qu'elle est active et l'efface d'un clic.
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'PIA' }, { id: 3, Programme: 'ANR' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }, { id: 2, Acronyme: 'LAB2', Nom_Complet: 'Second laboratoire' }];
  // Neuf projets nouveaux (rien dans Grist) : noms avec accents, deux programmes, des dates qui ne se rangent pas pareil en texte jj/mm/aaaa et en chronologie.
  const SPEC = [
    ['Étude des marées', 'FARE', UTC(2025, 12, 1)], ['Atelier numérique', 'FARE', UTC(2024, 11, 20)], ['Zèbre', 'PIA', UTC(2025, 3, 5)], ['Observatoire marin', 'FARE', UTC(2023, 6, 15)],
    ['Cartographie', 'PIA', UTC(2026, 1, 9)], ['Data campus', 'FARE', UTC(2024, 2, 2)], ['Fab Lab', 'FARE', UTC(2025, 9, 30)], ['Médiation', 'PIA', UTC(2023, 1, 31)], ['Plateforme', 'FARE', UTC(2024, 8, 8)]
  ];
  const journal = (extra = []) => SPEC.map(([name, programme, start], i) => ({
    id: i + 1, Lot: '2026-11-30T09:00:00Z', Programme: programme, Projet: name, Financeur: 'InnovationS', N_OPE: 'OPE-' + (i + 1), Ligne_budgetaire: 'CRB / SO',
    Date_debut: start, Date_fin: start + 1000 * 86400, Structure: 'LAB1', Montant_attribue: 1000 + i
  })).concat(extra);

  async function setup(extra) {
    try { localStorage.removeItem(VIEW_KEY); } catch (err) { /* pas de stockage */ }
    window.__mockSetTable('Import_Financements', columnar(journal(extra)));
    window.__mockSetTable('Projets', columnar([{ id: 90, Acronyme: 'ZZ', Projet: 'Un autre projet', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet' }]));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'AUTRE', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    window.SubNav.wire(); window.DashboardPage.setBailleurs('both'); // ces tests portent sur le tri et les filtres de COLONNES : le financeur du sous-header ne doit rien masquer
    P().resetState();
    await P().open();
  }
  // Le tri et les filtres sont retenus dans le navigateur : on les efface à la fin de chaque test, pour ne rien laisser aux suites suivantes.
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };

  const names = () => Array.from(document.querySelectorAll('tr[data-ih-entry]')).map(tr => tr.querySelector('td.s2 .v').textContent.trim());
  const openMenu = col => click(document.querySelector(`[data-ih-colmenu="${col}"]`));
  const pop = () => byId('ih-colpop');
  const sortBtn = dir => pop().querySelector(`[data-ih-sort="${dir}"]`);
  const box = value => Array.from(pop().querySelectorAll('[data-ih-colval]')).find(item => item.getAttribute('data-ih-colval') === value);
  const toggle = value => { const item = box(value); item.checked = !item.checked; fire(item, 'change'); };
  const listed = () => Array.from(pop().querySelectorAll('[data-ih-colval]')).map(item => item.getAttribute('data-ih-colval'));
  const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

  describe('Import — tri et filtres par colonne dans le tableau de review', function () {
    it('chaque colonne du tableau a son ▾ dans l\'en-tête, sans ligne de plus ; le texte des en-têtes ne change pas', withClean(async function () {
      await setup();
      assertEqual(document.querySelectorAll('.ih-t thead tr').length, 1, 'une seule ligne d\'en-tête');
      assertDeepEqual(Array.from(document.querySelectorAll('.ih-t thead [data-ih-colmenu]')).map(item => item.getAttribute('data-ih-colmenu')), ['status', 'name', 'acr', 'prog', 'start', 'end', 'stat', 'amount', 'lines']);
      assertEqual(document.querySelector('.ih-t thead th').textContent.trim(), 'Statut', 'le ▾ est dessiné en CSS : le texte de l\'en-tête ne change pas');
      assertEqual(document.querySelector('.ih-t thead th.s2').textContent.trim(), 'Titre complet');
      assertEqual(pop(), null, 'rien ne s\'ouvre tout seul');
    }));

    it('trier par Projet : A → Z (les accents à leur place), Z → A ; un second clic sur le même tri le retire', withClean(async function () {
      await setup();
      const original = names();
      openMenu('name');
      assertTrue(!!pop(), 'la fenêtre s\'ouvre');
      click(sortBtn('asc'));
      const az = SPEC.map(item => item[0]).sort((a, b) => collator.compare(a, b));
      assertDeepEqual(names(), az, 'Étude se range avec les E, pas après Z');
      assertEqual(document.querySelector('[data-ih-colmenu="name"]').getAttribute('data-sort'), 'asc');
      assertTrue(!!pop(), 'la fenêtre reste ouverte (on peut enchaîner)');
      click(sortBtn('desc'));
      assertDeepEqual(names(), az.slice().reverse());
      click(sortBtn('desc'));
      assertDeepEqual(names(), original, 'second clic : retour à l\'ordre d\'origine');
      assertEqual(document.querySelector('[data-ih-colmenu="name"]').getAttribute('data-sort'), null);
    }));

    // 07/12/2026 : « Début (instance) » est la date de la séance rattachée (aucune ici) ; la fin d'OPE d'UB Invest (début de l'export + 1 000 jours) sert à vérifier le tri chronologique des dates.
    it('trier par Fin OPE : l\'ordre des dates, pas celui des textes jj/mm/aaaa', withClean(async function () {
      await setup();
      openMenu('end');
      assertIncludes(sortBtn('asc').textContent, 'Plus ancien d\'abord');
      click(sortBtn('asc'));
      assertDeepEqual(names(), SPEC.slice().sort((a, b) => a[2] - b[2]).map(item => item[0]), 'Médiation (fin 2025) en premier, Cartographie (fin 2028) en dernier');
      click(sortBtn('desc'));
      assertEqual(names()[0], 'Cartographie');
    }));

    it('trier par Statut : les projets à régler d\'abord', withClean(async function () {
      await setup([{ id: 20, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Structure inconnue', Financeur: 'InnovationS', N_OPE: 'OPE-X', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2025, 1, 1), Date_fin: UTC(2028, 12, 31), Structure: 'ZZZ', Montant_attribue: 5 }]);
      assertTrue(names().indexOf('Structure inconnue') > 0 || names().length === 10);
      openMenu('status');
      assertIncludes(sortBtn('asc').textContent, 'Urgent d\'abord');
      click(sortBtn('asc'));
      assertEqual(names()[0], 'Structure inconnue', 'À régler avant les ajouts');
      click(sortBtn('desc'));
      assertEqual(names()[names().length - 1], 'Structure inconnue');
    }));

    it('filtrer : décocher une valeur masque ses projets ; les nombres de la liste suivent les autres filtres ; le résumé le dit, « effacer » remet tout', withClean(async function () {
      await setup();
      assertEqual(names().length, 9);
      openMenu('prog');
      assertDeepEqual(listed(), ['FARE', 'PIA'], 'seules les valeurs présentes sont listées (ANR n\'a aucun projet)');
      assertEqual(pop().querySelector('.ih-colpop-item .ih-muted').textContent, '6', 'FARE : 6 projets');
      toggle('PIA');
      assertEqual(names().length, 6); assertFalse(names().includes('Zèbre'));
      assertTrue(document.querySelector('[data-ih-colmenu="prog"]').classList.contains('is-filter'), 'l\'en-tête de la colonne filtrée est en couleur');
      assertIncludes(document.querySelector('.ih-summary').textContent, '1 filtre de colonne');
      assertTrue(!!pop(), 'la fenêtre reste ouverte après chaque case');
      assertEqual(box('PIA').checked, false);
      openMenu('prog'); openMenu('status');
      assertEqual(pop().querySelector('.ih-colpop-item .ih-muted').textContent, '6', 'Statut : seuls les 6 projets que le filtre Programme laisse voir sont comptés');
      click(document.querySelector('[data-ih-colclear-all]'));
      assertEqual(names().length, 9); assertEqual(localStorage.getItem(VIEW_KEY), null, 'plus rien de retenu');
      assertFalse(!!document.querySelector('[data-ih-colclear-all]'), 'le résumé ne parle plus de filtre');
    }));

    it('Lignes OPE · structure (plusieurs valeurs par projet) : un projet reste affiché tant qu\'une de ses structures n\'est pas masquée', withClean(async function () {
      const second = { id: 21, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Étude des marées', Financeur: 'InnovationS', N_OPE: 'OPE-1B', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2025, 12, 1), Date_fin: UTC(2028, 12, 31), Structure: 'LAB2', Montant_attribue: 7 };
      await setup([second]);
      openMenu('lines');
      assertDeepEqual(listed(), ['LAB1', 'LAB2']);
      toggle('LAB1');
      assertDeepEqual(names(), ['Étude des marées'], 'seul le projet qui a aussi une ligne LAB2 reste');
      toggle('LAB2');
      assertEqual(names().length, 0, 'tout masqué');
    }));

    it('plus de sept valeurs : un champ de recherche ; il ne redessine que la liste, et « Tout décocher » agit sur les valeurs trouvées', withClean(async function () {
      await setup();
      openMenu('prog'); assertEqual(pop().querySelector('[data-ih-colsearch]'), null, 'deux valeurs : pas de champ de recherche');
      openMenu('prog'); openMenu('name');
      const search = pop().querySelector('[data-ih-colsearch]');
      assertTrue(!!search, 'neuf valeurs : un champ de recherche');
      assertIncludes(search.getAttribute('placeholder'), '9');
      search.value = 'atelier'; fire(search, 'input');
      assertDeepEqual(listed(), ['Atelier numérique']);
      assertEqual(names().length, 9, 'chercher ne filtre pas le tableau');
      search.value = 'accents-inconnus'; fire(search, 'input');
      assertIncludes(pop().querySelector('.ih-colpop-none').textContent, 'Aucune valeur');
      search.value = 'ATELIER'; fire(search, 'input');
      click(pop().querySelector('[data-ih-colall="none"]'));
      assertEqual(names().length, 8); assertFalse(names().includes('Atelier numérique'), 'seule la valeur trouvée est masquée');
      assertEqual(pop().querySelector('[data-ih-colsearch]').value, 'ATELIER', 'la recherche est gardée après le choix');
    }));

    it('retenu dans ce navigateur : après un nouvel import le tri et les filtres sont encore là ; une valeur nouvelle s\'affiche d\'office', withClean(async function () {
      await setup();
      openMenu('prog'); toggle('PIA'); openMenu('prog'); openMenu('name'); click(sortBtn('asc'));
      assertTrue(!!localStorage.getItem(VIEW_KEY), 'préférence enregistrée');
      const nouveau = { id: 30, Lot: '2026-11-30T09:00:00Z', Programme: 'ANR', Projet: 'Zone humide', Financeur: 'InnovationS', N_OPE: 'OPE-Z', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2025, 5, 5), Date_fin: UTC(2028, 12, 31), Structure: 'LAB1', Montant_attribue: 9 };
      window.__mockSetTable('Import_Financements', columnar(journal([nouveau])));
      P().resetState(); await P().open();
      const expected = SPEC.filter(item => item[1] !== 'PIA').map(item => item[0]).concat(['Zone humide']).sort((a, b) => collator.compare(a, b));
      assertDeepEqual(names(), expected, 'PIA toujours masqué, ANR (valeur nouvelle) affichée, ordre alphabétique gardé');
      assertEqual(P().state.sort.col, 'name');
    }));

    it('Échap ou un clic ailleurs ferme la fenêtre ; un second clic sur le ▾ aussi', withClean(async function () {
      await setup();
      openMenu('name'); assertTrue(!!pop());
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(pop(), null, 'Échap');
      openMenu('name'); assertTrue(!!pop());
      click(document.querySelector('.ih-summary'));
      assertEqual(pop(), null, 'clic ailleurs');
      openMenu('name'); openMenu('name');
      assertEqual(pop(), null, 'second clic sur le ▾');
      openMenu('name'); openMenu('prog');
      assertEqual(pop().getAttribute('aria-label'), 'Trier et filtrer : Programme', 'un autre ▾ ouvre sa propre fenêtre');
    }));

    it('tout masquer : un message avec un bouton pour effacer ; rien de ce qui s\'écrit ne change', withClean(async function () {
      await setup();
      const actions = P().state.table.plan.actionCount;
      assertTrue(actions > 0, 'départ : des écritures prévues');
      openMenu('prog'); click(pop().querySelector('[data-ih-colall="none"]'));
      assertEqual(names().length, 0);
      assertIncludes(document.querySelector('.ih-empty').textContent, 'Masqués par : 1 filtre de colonne');
      assertEqual(P().state.table.plan.actionCount, actions, 'le filtre ne retire rien de l\'écriture');
      click(document.querySelector('.ih-empty [data-ih-clear-filters]'));
      assertEqual(names().length, 9);
    }));

    it('« Effacer ici » ne retire que le tri et les filtres de cette colonne', withClean(async function () {
      await setup();
      openMenu('prog'); toggle('PIA'); openMenu('prog'); openMenu('name'); click(sortBtn('asc'));
      assertEqual(pop().querySelector('[data-ih-colclear]') !== null, true);
      click(pop().querySelector('[data-ih-colclear]'));
      assertEqual(P().state.sort, null, 'le tri de cette colonne est retiré');
      assertEqual(names().length, 6, 'le filtre Programme reste');
      openMenu('name'); openMenu('prog'); click(pop().querySelector('[data-ih-colclear]'));
      assertEqual(names().length, 9);
    }));
  });
}());
