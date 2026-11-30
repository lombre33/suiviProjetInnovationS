/**
 * Non-regression suite : champ de recherche des longues listes du panneau de revue de l'import financier (composant SearchSelect) — 30/11/2026.
 *
 * Antoine : « ici besoin de pouvoir avoir un champ pour taper le texte en mode recherche et filtre dynamique des valeurs qui correspondent » (liste de 216 structures),
 * puis « j'ai fait « ce n'est pas celui-là, choisir un autre projet de Grist » : ça a ouvert la liste, c'est top mais il me faut un champ de texte pour sélection dynamique
 * sinon impossible à trouver », puis « possible d'avoir aussi le nom complet ? quand il est rempli dans Structures » (« CRPP — Centre de Recherche Paul Pascal »).
 *
 *  - le <select> reste la source de vérité : sa valeur et ses événements `change` sont ceux que la page lit ;
 *  - le texte tapé garde les options qui contiennent tous ses mots (sans casse ni accents) ; la première est choisie ; aucun résultat : plus de choix ;
 *  - une liste de moins de 10 valeurs n'a pas de champ de recherche ;
 *  - dans le panneau : structures (acronyme + nom complet), « Autre projet… » (acronyme, nom, type), projet parent d'une ligne fille.
 */
(function () {
  'use strict';

  const SS = () => window.SearchSelect;
  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  const mount = html => {
    const host = document.createElement('div');
    host.className = 'ih-edit-body';
    host.innerHTML = html;
    document.body.appendChild(host);
    return host;
  };
  const optionsHtml = items => items.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  const PEOPLE = [['1', 'Dupont — Électrochimie'], ['2', 'Durand — Optique'], ['3', 'Martin — Chimie des surfaces'], ['4', 'Léa Martin — Physique'], ['5', 'Bernard — Génétique'],
    ['6', 'Petit — Microscopie'], ['7', 'Robert — Robotique agricole'], ['8', 'Richard — Chimie verte'], ['9', 'Moreau — Réseaux'], ['10', 'Simon — Photonique'], ['11', 'Laurent — Plasmas'], ['12', 'Lefebvre — Optique quantique']];
  const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (el, name) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  const shownValues = select => Array.from(select.options).filter(o => o.value !== '' && !o.disabled).map(o => o.value);

  describe('Champ de recherche des longues listes — le composant', function () {
    let host, changes;
    const dispose = () => { if (host) host.remove(); host = null; }; // la suite n'a pas d'afterEach : chaque test nettoie celui d'avant, le dernier nettoie lui-même
    const setup = (mode, extra = '') => {
      dispose();
      host = mount(`<select data-ss="${mode}"${mode === 'open' ? ' size="6"' : ''} aria-label="Personne">${extra}${optionsHtml(PEOPLE)}</select>`);
      changes = [];
      const select = host.querySelector('select');
      select.addEventListener('change', () => changes.push(select.value));
      assertEqual(SS().enhanceAll(host), 1);
      return { select, input: host.querySelector('.ih-ss-input'), wrap: host.querySelector('.ih-ss') };
    };

    it('un champ est ajouté au-dessus du <select>, qui garde toutes ses options ; une seconde amélioration ne double rien', function () {
      const { select, input, wrap } = setup('open');
      assertTrue(wrap.contains(input) && wrap.contains(select) && wrap.firstElementChild === input);
      assertEqual(shownValues(select).length, 12);
      assertIncludes(input.placeholder, '12');
      assertEqual(SS().enhanceAll(host), 0, 'déjà amélioré');
      assertEqual(host.querySelectorAll('.ih-ss-input').length, 1);
    });

    it('le texte retient les options qui contiennent TOUS les mots, sans casse ni accents', function () {
      const { select, input } = setup('open');
      type(input, 'MARTIN');
      assertDeepEqual(shownValues(select), ['3', '4'], 'les deux Martin');
      type(input, 'martin chimie');
      assertDeepEqual(shownValues(select), ['3'], 'tous les mots');
      type(input, 'electro');
      assertDeepEqual(shownValues(select), ['1'], 'sans accents : « electro » trouve « Électrochimie »');
      type(input, 'opt');
      assertDeepEqual(shownValues(select), ['2', '12']);
      assertEqual(host.querySelector('.ih-ss-count').textContent, '2 sur 12');
    });

    it('la première proposition est choisie d\'office et la page est prévenue par un événement change ; effacer le texte rend la liste entière et garde le choix', function () {
      const { select, input } = setup('open');
      type(input, 'chimie');
      assertEqual(select.value, '1', 'la première proposition'); assertEqual(changes.length, 1); assertEqual(changes[0], '1');
      type(input, 'chimie v');
      assertEqual(select.value, '8'); assertDeepEqual(changes, ['1', '8']);
      type(input, '');
      assertEqual(shownValues(select).length, 12, 'liste entière'); assertEqual(select.value, '8', 'le choix est gardé');
      assertEqual(host.querySelector('.ih-ss-count').textContent, '');
    });

    it('aucun résultat : la liste le dit, plus rien n\'est choisi (la page garde Valider grisé) ; la frappe suivante rend les résultats', function () {
      const { select, input } = setup('open');
      type(input, 'plasma'); assertEqual(select.value, '11');
      type(input, 'zzz');
      assertDeepEqual(shownValues(select), []); assertEqual(select.value, ''); assertEqual(select.selectedIndex, -1);
      assertIncludes(host.querySelector('.ih-ss-none').textContent, 'Aucun résultat pour « zzz »');
      assertEqual(changes[changes.length - 1], '');
      type(input, 'plasma');
      assertEqual(select.value, '11'); assertEqual(host.querySelector('.ih-ss-none'), null);
    });

    it('↑/↓ changent de proposition (change à chaque pas, circulaire) ; Échap abandonne la recherche et rend la valeur d\'avant, sans fermer le panneau', function () {
      const { select, input } = setup('open');
      select.value = '5';
      type(input, 'optique');
      assertDeepEqual(shownValues(select), ['2', '12']); assertEqual(select.value, '2');
      key(input, 'ArrowDown'); assertEqual(select.value, '12');
      key(input, 'ArrowDown'); assertEqual(select.value, '2', 'retour au début');
      key(input, 'ArrowUp'); assertEqual(select.value, '12');
      let reached = false;
      host.addEventListener('keydown', () => { reached = true; });
      key(input, 'Escape');
      assertEqual(reached, false, 'le premier Échap ne remonte pas à la page (qui annulerait le panneau)');
      assertEqual(select.value, '5', 'la valeur d\'avant la recherche'); assertEqual(shownValues(select).length, 12); assertEqual(input.value, '');
      key(input, 'Escape');
      assertTrue(reached, 'sans recherche en cours, Échap remonte : la page annule');
    });

    it('les groupes sont conservés ; un groupe sans résultat disparaît ; l\'invite désactivée n\'est jamais filtrée', function () {
      dispose();
      host = mount(`<select data-ss="closed" aria-label="Valeur"><option value="" selected disabled hidden>Choisir…</option><optgroup label="Suggestion"><option value="s1">Sciences Po Paris</option></optgroup><optgroup label="Tous les autres">${optionsHtml(PEOPLE)}</optgroup></select>`);
      SS().enhanceAll(host);
      const select = host.querySelector('select'), input = host.querySelector('.ih-ss-input');
      assertEqual(select.value, '', 'rien n\'est choisi au départ');
      type(input, 'sciences');
      assertDeepEqual(Array.from(select.querySelectorAll('optgroup')).map(g => g.label), ['Suggestion']);
      assertEqual(select.value, 's1');
      type(input, 'plasma');
      assertDeepEqual(Array.from(select.querySelectorAll('optgroup')).map(g => g.label), ['Tous les autres']);
      assertEqual(select.options[0].value, '', 'l\'invite reste en tête');
      type(input, '');
      assertDeepEqual(Array.from(select.querySelectorAll('optgroup')).map(g => g.label), ['Suggestion', 'Tous les autres']);
    });

    it('liste fermée : une ligne (le libellé choisi) ; un clic dans le champ ouvre la liste ; un clic sur une valeur la referme et montre le libellé ; le focus perdu aussi', async function () {
      const { select, input, wrap } = setup('closed', '<option value="" selected disabled hidden>Choisir…</option>');
      assertTrue(wrap.classList.contains('is-closed') && !wrap.classList.contains('is-open'));
      assertEqual(input.value, '', 'rien de choisi');
      input.click();
      assertTrue(wrap.classList.contains('is-open')); assertEqual(input.getAttribute('aria-expanded'), 'true');
      const option = Array.from(select.options).find(o => o.value === '3');
      select.value = '3'; select.dispatchEvent(new Event('change', { bubbles: true }));
      option.click();
      assertTrue(!wrap.classList.contains('is-open'), 'liste refermée'); assertEqual(input.value, 'Martin — Chimie des surfaces');
      type(input, 'robot');
      assertTrue(wrap.classList.contains('is-open'), 'la frappe ouvre la liste'); assertEqual(select.value, '7');
      input.focus(); input.blur();
      await wait(30);
      assertTrue(!wrap.classList.contains('is-open'), 'focus perdu : liste refermée');
      assertEqual(input.value, 'Robert — Robotique agricole', 'le champ montre la valeur retenue'); assertEqual(shownValues(select).length, 12);
    });

    it('SearchSelect.refresh remet le libellé choisi ailleurs (raccourci de suggestion) dans le champ', function () {
      const { select, input } = setup('closed', '<option value="" selected disabled hidden>Choisir…</option>');
      select.value = '9';
      SS().refresh(host);
      assertEqual(input.value, 'Moreau — Réseaux');
    });

    it('focusIn donne le focus au champ de recherche d\'un bloc visible, pas d\'un bloc caché', function () {
      const { input } = setup('open');
      assertTrue(SS().focusIn(host)); assertTrue(document.activeElement === input);
      input.blur();
      host.hidden = true;
      assertTrue(!SS().focusIn(host), 'bloc caché : le champ ne prend pas le focus'); assertTrue(document.activeElement !== input);
      const empty = document.createElement('div'); host.appendChild(empty);
      assertTrue(!SS().focusIn(empty), 'bloc sans champ');
      dispose();
    });
  });

  // ——— Dans le panneau de revue ———
  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id'))));
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const byId = id => document.getElementById(id);

  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }, { id: 2, Acronyme: 'CRPP', Nom_Complet: 'Centre de Recherche Paul Pascal' }, { id: 3, Acronyme: 'NOFULL', Nom_Complet: '' }]
    .concat(Array.from({ length: 12 }, (_, i) => ({ id: 10 + i, Acronyme: `S${i}`, Nom_Complet: i === 5 ? 'Sciences Po Paris' : `Structure numéro ${i}` })));
  const NAMES = ['Development of NanoVectors for Lysosomal-based therapy', 'Advancing Ebselen toward clinical translation', 'Antennes IRM interventionnelles', 'Anticorps monoclonal anti-Slit2', 'Fab Lab Coh@bit',
    'Capteurs de sols', 'Robotique agricole', 'Laser femtoseconde', 'Biocapteurs', 'Chaire IA', 'Imagerie 7T', 'Quantum Sensing'];
  const PROJETS = NAMES.map((n, i) => ({ id: 10 + i, Acronyme: n.split(' ')[0].toUpperCase().slice(0, 8), Projet: n, Programme: 1, Ligne_OPE: ['L'], Type_projet: i === 3 ? 'prolongation' : 'Projet', Projet_Parent_le_cas_echeant_: 0 }));
  const exportLine = (extra = {}) => Object.assign({ id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet inconnu', Financeur: 'InnovationS', N_OPE: 'INC-1', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, N_decision: 'DEC-INC' }, extra);

  describe('Champ de recherche des longues listes — dans le panneau de revue', function () {
    async function setup(line, { projets = PROJETS, structures = STRUCTURES } = {}) {
      window.__mockSetTable('Import_Financements', toTable([exportLine(line)]));
      window.__mockSetTable('Projets', toTable(projets));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable([{ id: 1, Programme: 'FARE' }]));
      window.__mockSetTable('Structures', toTable(structures));
      P().resetState();
      await P().open();
    }
    const row = () => P().state.table.rows[0];
    const open = id => document.querySelector(`[data-ih-cell="${id}"]`).click();
    const panel = () => byId('ih-edit');
    const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
    const ok = () => document.querySelector('[data-ih-edit-ok]');
    const structureCell = () => row().lines[0].cell;
    // La page de tests cache #app-dom (display:none) : rien n'y peut prendre le focus. Les tests du focus l'affichent le temps du test.
    const showApp = () => { const app = byId('app-dom'), before = app.style.display; app.style.display = 'block'; return () => { app.style.display = before; }; };

    it('structure inconnue : le panneau montre le nom complet dans la suggestion, la liste et le message ; la recherche trouve par le nom et la valeur écrite reste l\'acronyme', async function () {
      await setup({ Structure: 'CRPPP' });
      const cell = structureCell();
      assertEqual(cell.state, 'bad'); assertEqual(cell.hint, 'CRPP');
      open(cell.id);
      assertIncludes(panel().querySelector('.ih-edit-problem').textContent, 'proche : CRPP — Centre de Recherche Paul Pascal');
      assertIncludes(panel().querySelector('.ih-quick-btn b').textContent, 'CRPP — Centre de Recherche Paul Pascal', 'la suggestion porte le nom complet');
      assertIncludes(byId('ih-root').textContent, 'proche : CRPP — Centre de Recherche Paul Pascal');
      const select = inEl(cell.id), input = panel().querySelector('.ih-ss-input');
      assertTrue(!!input, 'champ de recherche sur la liste de 15 structures');
      assertTrue(Array.from(select.options).some(o => o.textContent.trim() === 'LAB1 — Laboratoire fictif'));
      assertTrue(Array.from(select.options).some(o => o.textContent.trim() === 'NOFULL'), 'pas de nom complet : l\'acronyme seul');
      type(input, 'paris sciences'); // les mots peuvent venir dans le désordre
      assertEqual(select.value, 'S5'); assertTrue(!ok().disabled, 'Valider disponible');
      ok().click();
      assertEqual(structureCell().v, 'S5', 'la valeur écrite est l\'acronyme, pas le nom');
    });

    it('rien de trouvé : Valider reste grisé et Entrée ne valide rien ; un texte qui trouve, puis Entrée, applique la première proposition', async function () {
      await setup({ Structure: 'CRPPP' });
      const cell = structureCell();
      open(cell.id);
      const select = inEl(cell.id), input = panel().querySelector('.ih-ss-input');
      type(input, 'introuvable');
      assertEqual(select.value, ''); assertTrue(ok().disabled);
      key(input, 'Enter');
      assertTrue(!!panel(), 'le panneau reste ouvert'); assertIncludes(panel().querySelector('.ih-edit-hint').textContent, 'Choisis une valeur');
      type(input, 'lab1');
      assertTrue(!ok().disabled);
      key(input, 'Enter');
      assertEqual(panel(), null, 'validé'); assertEqual(structureCell().v, 'LAB1');
    });

    it('une liste de moins de 10 valeurs n\'a pas de champ de recherche (la liste des types, les statuts)', async function () {
      await setup({ Structure: 'LAB1' }, { projets: [{ id: 1, Acronyme: 'ZETA', Projet: 'Projet inconnu', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet' }, { id: 2, Acronyme: 'ZETB', Projet: 'Projet inconnu', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'prolongation' }] });
      document.querySelector(`[data-ih-cell="${row().key}|status"]`).click();
      assertEqual(panel().querySelectorAll('.ih-ss-input').length, 0);
    });

    it('« Autre projet de Grist » : un champ filtre la liste de tous les projets (acronyme, nom, type) ; la première est choisie ; Valider la retient', async function () {
      await setup({ Projet: 'Projet inconnu de test', N_OPE: 'NEW-1' });
      const restore = showApp();
      document.querySelector(`[data-ih-cell="${row().key}|status"]`).click();
      const status = panel().querySelector('[data-ih-type="status"]'), other = panel().querySelector('[data-ih-type="other"]');
      const input = panel().querySelector('.ih-edit-other .ih-ss-input');
      assertTrue(!!input, 'champ de recherche au-dessus de la liste de tous les projets');
      assertEqual(other.options.length, 12);
      status.value = 'other'; status.dispatchEvent(new Event('change', { bubbles: true }));
      const option = Array.from(status.options).find(o => o.value === 'other'); click(option);
      assertTrue(document.activeElement === input, 'le champ de recherche prend le focus dès que « Autre projet… » est choisi');
      type(input, 'nanovect');
      assertEqual(other.value, '10'); assertDeepEqual(Array.from(other.options).map(o => o.value), ['10']);
      type(input, 'prolongation'); // le type fait partie du texte cherché
      assertEqual(other.value, '13', 'la prolongation d\'« anti-Slit2 »');
      type(input, 'IRM');
      assertEqual(other.value, '12');
      assertTrue(!ok().disabled);
      ok().click();
      const decision = P().state.decisions.get(row().key);
      assertEqual(decision.mode, 'project'); assertEqual(decision.projectId, 12);
      restore();
    });

    it('ligne fille : le projet parent se cherche au clavier aussi (liste fermée) ; le panneau rouvert sur « Autre projet… » met le focus dans la recherche', async function () {
      await setup({ Projet: 'Projet inconnu de test', N_OPE: 'NEW-1' });
      const restore = showApp();
      document.querySelector(`[data-ih-cell="${row().key}|status"]`).click();
      const status = panel().querySelector('[data-ih-type="status"]');
      status.value = 'child'; status.dispatchEvent(new Event('change', { bubbles: true }));
      click(Array.from(status.options).find(o => o.value === 'child'));
      const input = panel().querySelector('.ih-edit-child .ih-ss-input'), parent = panel().querySelector('[data-ih-type="parent"]');
      assertTrue(!!input && document.activeElement === input, 'champ de recherche du projet parent, avec le focus');
      assertTrue(panel().querySelector('.ih-edit-child .ih-ss').classList.contains('is-closed'));
      type(input, 'fab lab');
      assertEqual(parent.value, '14');
      const type1 = panel().querySelector('[data-ih-type="rowtype"]');
      type1.value = 'prolongation'; type1.dispatchEvent(new Event('change', { bubbles: true }));
      ok().click();
      assertEqual(P().state.decisions.get(row().key).mode, 'child'); assertEqual(P().state.decisions.get(row().key).parentId, 14);
      restore();
    });
  });
}());
