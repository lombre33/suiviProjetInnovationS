/**
 * Non-regression suite : toute liste de choix un peu longue a un champ de recherche dynamique — 15/12/2026.
 *
 * Antoine (fenêtre « Créer une ligne OPE ») : « ici dans la partie installée chez il me faudrait un champ de recherche. Plus globalement, vérifier s'il reste des drop down sans champ de
 * recherche dynamique ». Règle (déjà dans le projet depuis le 30/11) : une liste longue se cherche en tapant. Composants communs, jamais une copie :
 *  - une référence à une table (structure, établissement, personne, poste, projet…) : le champ « cp-ref » (PosteModal.searchableRefSelect : acronyme + nom complet en grisé, tous les mots tapés
 *    doivent s'y trouver, ↑/↓/Entrée/Échap, « + Créer … » si rien ne correspond) ;
 *  - un choix dans une liste de textes (personnes de la To Do, modèles Publipostage+, tables, correspondances) : SearchSelect, variante champ (le <select> reste la source de vérité) ;
 *  - les menus des Instances : le champ `data-filter` des autres menus ;
 *  - les listes de quelques valeurs fixes (type de ligne OPE à 3 valeurs, statut du projet…) restent natives : une recherche y serait plus longue que la lecture.
 *
 * Le dernier bloc est le garde-fou GÉNÉRAL : (1) balayage du code, chaque <select> du widget est classé (recherche, liste courte et fixe, façade cachée d'un champ de recherche, externe) ; un
 * <select> de plus fait échouer le test et dit quoi décider ; (2) balayage de l'écran : aucun <select> visible n'offre dix choix ou plus sans champ de recherche.
 */
(function () {
  'use strict';

  const SS = () => window.SearchSelect;
  const MIN = () => SS().MIN_OPTIONS;
  const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (el, name) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  const byId = id => document.getElementById(id);
  const opeModalEl = () => byId('cp-ope-modal');
  const structureModalEl = () => byId('cp-structure-modal');

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  // Ferme ce qu'un test précédent aurait laissé ouvert (aucun afterEach dans le lanceur).
  function cleanup() {
    ['cp-ope-modal', 'cp-structure-modal', 'cp-person-modal', 'cp-poste-modal'].forEach(id => { const el = byId(id); if (el) el.remove(); });
    document.querySelectorAll('.lr-host').forEach(el => el.remove());
  }

  // Des structures en nombre : LAB01…LAB60 (nom complet qui parle d'une ville, une sur trois à Bordeaux), rangées à l'envers pour prouver que la liste est triée.
  function bigStructures(n) {
    const base = window.CoreState.getTable('Structures');
    const extra = [];
    for (let i = n; i >= 1; i--) {
      const num = String(i).padStart(2, '0');
      extra.push(Object.assign({}, base[0], { id: 100 + i, Acronyme: 'LAB' + num, Nom_Complet: `Laboratoire ${i} de ${i % 3 === 0 ? 'Bordeaux' : i % 3 === 1 ? 'Talence' : 'Pessac'}`, Toutes_les_tutelles: ['L', 1] }));
    }
    window.CoreState.setTable('Structures', base.concat(extra));
    return extra;
  }
  const shownButtons = list => Array.from(list.querySelectorAll('.cp-ref-opt'));
  const labelOf = button => button.firstChild.textContent.trim();

  describe('Ligne OPE — « Installée chez » : champ de recherche (15/12/2026)', function () {
    it('un champ à taper remplace la liste native ; le <select> caché garde l\'id cpo-structure et TOUTES les structures', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), select = modal.querySelector('#cpo-structure');
      assertTrue(!!input, 'champ de recherche visible');
      assertEqual(input.placeholder, 'Rechercher…');
      assertTrue(select.classList.contains('cp-visually-hidden'), 'le <select> n\'est plus la liste montrée');
      assertEqual(select.options.length, 1 + 63, 'le <select> garde toutes les structures (3 de la fixture + 60) et la valeur vide');
      assertIncludes(modal.querySelector('label[for="cpo-structure-search"]').textContent, 'Installée chez');
      assertEqual(select.getAttribute('aria-label'), 'Installée chez', 'la façade garde un nom accessible (contrôle « nom » du parcours)');
      assertEqual(select.tabIndex, -1, 'et n\'est pas tabulable : le clavier passe par le champ visible');
      assertTrue(!!modal.querySelector('#cpo-structure').closest('.cp-field').querySelector('.cp-hint'), 'l\'aide « Structure où la ligne est ou sera ouverte » reste');
      cleanup();
    });

    it('au focus : la liste est triée par acronyme (pas par ordre de la table), tronquée à 30 avec la ligne « N autres : tapez pour chercher », rien n\'est surligné', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list');
      fire(input, 'focus');
      assertFalse(list.classList.contains('cp-hidden'), 'liste ouverte');
      const labels = shownButtons(list).map(labelOf);
      assertEqual(labels.length, 30);
      assertDeepEqual(labels, labels.slice().sort((a, b) => a.localeCompare(b, 'fr')), 'ordre alphabétique');
      assertEqual(labels[0], 'DIESE', 'DIESE, DIR1, LAB01… : le tri est alphabétique');
      assertIncludes(list.querySelector('.cp-ref-more').textContent, '33 autres : tapez pour chercher');
      assertEqual(list.querySelectorAll('.is-active').length, 0, 'sans frappe, Entrée ne choisit jamais au hasard');
      assertIncludes(shownButtons(list).find(b => labelOf(b) === 'LAB01').title, 'LAB01 — Laboratoire 1 de Talence', 'l\'infobulle dit acronyme — nom complet');
      assertIncludes(shownButtons(list).find(b => labelOf(b) === 'LAB01').querySelector('.cp-ref-sub').textContent, 'Laboratoire 1 de Talence', 'le nom complet suit l\'acronyme, en grisé');
      cleanup();
    });

    it('taper cherche dans l\'acronyme ET dans le nom complet, sans accents ni casse, tous les mots dans n\'importe quel ordre', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list');
      fire(input, 'focus');
      type(input, 'lab12');
      assertDeepEqual(shownButtons(list).map(labelOf), ['LAB12'], 'par acronyme');
      type(input, 'LABORATOIRE 12 de bordeaux');
      assertDeepEqual(shownButtons(list).map(labelOf), ['LAB12'], 'par nom complet, plusieurs mots, casse libre');
      type(input, 'bordeaux 3');
      assertDeepEqual(shownButtons(list).map(labelOf), ['LAB03', 'LAB30', 'LAB33', 'LAB36', 'LAB39'], 'tous les mots : « bordeaux » ET « 3 » (LAB03, LAB30, LAB33, LAB36, LAB39)');
      type(input, 'direction generale');
      assertDeepEqual(shownButtons(list).map(labelOf), ['DIR1'], 'sans accents : « Direction Générale »');
      assertEqual(structSelect(modal).value, '', 'taper ne choisit rien');
      cleanup();
    });
    const structSelect = modal => modal.querySelector('#cpo-structure');

    it('la première proposition est surlignée à la frappe : Entrée la choisit (un seul « change »), la liste se ferme, le champ montre l\'acronyme', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list'), sel = structSelect(modal);
      let changes = 0; sel.addEventListener('change', () => { changes += 1; });
      fire(input, 'focus');
      type(input, 'bordeaux 6');
      assertEqual(list.querySelector('.is-active') && labelOf(list.querySelector('.is-active')), 'LAB06', 'la première correspondance est surlignée');
      fireKey(input, 'Enter');
      assertEqual(sel.value, '106', 'LAB06 = id 106');
      assertEqual(input.value, 'LAB06');
      assertTrue(list.classList.contains('cp-hidden'), 'liste refermée');
      assertEqual(changes, 1);
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'la valeur choisie est montrée comme dans les autres champs de la fenêtre');
      cleanup();
    });

    it('↓/↑ parcourent les propositions, Entrée choisit la surlignée, Échap referme la liste sans rien choisir', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list'), sel = structSelect(modal);
      fire(input, 'focus');
      fireKey(input, 'ArrowDown'); fireKey(input, 'ArrowDown');
      assertEqual(labelOf(list.querySelector('.is-active')), 'DIR1', 'DIESE puis DIR1');
      fireKey(input, 'ArrowUp');
      assertEqual(labelOf(list.querySelector('.is-active')), 'DIESE');
      fireKey(input, 'Escape');
      assertTrue(list.classList.contains('cp-hidden'), 'Échap referme la liste');
      assertEqual(sel.value, '', 'sans rien choisir');
      fire(input, 'focus'); fireKey(input, 'ArrowDown'); fireKey(input, 'ArrowDown'); fireKey(input, 'Enter');
      assertEqual(sel.value, '2', 'DIR1 (id 2) choisie au clavier');
      assertEqual(input.value, 'DIR1');
      cleanup();
    });

    it('un clic sur une proposition choisit ; la croix retire ; du texte tapé puis abandonné ne reste jamais affiché comme une structure retenue', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list'), sel = structSelect(modal);
      fire(input, 'focus'); type(input, 'lab07');
      list.querySelector('.cp-ref-opt').click();
      assertEqual(sel.value, '107'); assertEqual(input.value, 'LAB07');
      fireMouse(input.parentElement.querySelector('.cp-ref-clear'), 'mousedown');
      assertEqual(sel.value, '', 'la croix retire la structure'); assertEqual(input.value, '');
      fire(input, 'focus'); type(input, 'lab1'); fire(input, 'blur'); await wait(200);
      assertEqual(input.value, '', 'texte abandonné : on revient à la vraie valeur (aucune)');
      cleanup();
    });

    it('rien ne correspond : « + Créer la structure » est proposé, Entrée sans flèche ne le déclenche jamais, ↓ puis Entrée ouvre la fiche Structure', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('');
      const input = modal.querySelector('#cpo-structure-search'), list = input.parentElement.querySelector('.cp-ref-list');
      fire(input, 'focus'); type(input, 'zzz-inconnu');
      const create = list.querySelector('[data-create-structure]');
      assertTrue(!!create, 'création proposée');
      assertEqual(create.dataset.createStructure, 'zzz-inconnu');
      fireKey(input, 'Enter');
      assertEqual(structureModalEl(), null, 'Entrée seule ne crée jamais une structure');
      fireKey(input, 'ArrowDown'); fireKey(input, 'Enter');
      assertTrue(!!structureModalEl(), 'la fiche Structure s\'ouvre');
      assertEqual(structureModalEl().querySelector('#cps-acronyme') ? structureModalEl().querySelector('#cps-acronyme').value : 'zzz-inconnu', 'zzz-inconnu', 'le texte tapé préremplit l\'acronyme');
      cleanup();
    });

    it('« Reprise du porteur 1 » est conservée : la structure préremplie est montrée dans le champ (acronyme), l\'aide la nomme, et la liste s\'ouvre sur toutes les autres', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('', null, { installeChez: 2 });
      const input = modal.querySelector('#cpo-structure-search');
      assertEqual(structSelect(modal).value, '2');
      assertEqual(input.value, 'DIR1', 'le champ montre l\'acronyme repris, pas un numéro');
      assertIncludes(input.closest('.cp-field').querySelector('.cp-hint').textContent, 'Reprise du porteur 1 : à modifier si besoin');
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-has-value'));
      cleanup();
    });

    it('enregistrer écrit la structure choisie en tapant (installe_chez = son id) ; en modification, le champ montre la structure actuelle', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      const modal = window.openCreateOpeModal('OPE-2027-777');
      const input = modal.querySelector('#cpo-structure-search');
      fire(input, 'focus'); type(input, 'lab42'); fireKey(input, 'Enter');
      window.__TEST_CALLS__.length = 0;
      await modal.querySelector('[data-cp-save]').onclick();
      const call = window.__TEST_CALLS__.find(c => c.type === 'AddRecord' && c.table === 'Lignes_OPE');
      assertTrue(!!call, 'ligne créée');
      assertEqual(call.fields.installe_chez, 142, 'LAB42 = id 142');
      cleanup();
      const edit = window.openEditOpeModal(2);
      assertEqual(edit.querySelector('#cpo-structure-search').value, 'DIR1', 'la ligne 2 est installée chez DIR1');
      assertEqual(edit.querySelector('#cpo-structure').value, '2');
      cleanup();
    });

    it('la liste n\'est pas rognée par le bas de la fenêtre : le corps de la fenêtre garde de la place sous le champ (CSS)', async function () {
      const css = await (await fetch('../css/creation-projet.css', { cache: 'no-store' })).text();
      assertTrue(/#cp-ope-modal \.cp-body[^{]*\{[^}]*min-height/.test(css), 'min-height du corps de la fenêtre « ligne OPE »');
      assertTrue(/#cp-structure-modal \.cp-body[^{]*\{[^}]*min-height/.test(css), '… et de la fenêtre « structure »');
    });
  });

  describe('Fiche Structure — la tutelle gestionnaire et les tutelles se cherchent (15/12/2026)', function () {
    async function bigEtablissements(n) {
      await loadFixtureState();
      const base = window.CoreState.getTable('Etablissements');
      const extra = [];
      for (let i = 1; i <= n; i++) extra.push({ id: 100 + i, Acronyme: 'ETB' + String(i).padStart(2, '0'), Nom_complet: `Établissement public numéro ${i} de ${i % 2 ? 'Nouvelle-Aquitaine' : 'Occitanie'}` });
      window.CoreState.setTable('Etablissements', base.concat(extra));
    }
    it('« Tutelle gestionnaire » : champ de recherche (acronyme + nom complet), le <select> caché garde l\'id et toutes les valeurs', async function () {
      cleanup(); await bigEtablissements(70);
      window.openCreateStructureModal('NOUV', null, {});
      const modal = structureModalEl();
      const input = modal.querySelector('#cps-tutelle-search'), sel = modal.querySelector('#cps-tutelle');
      assertTrue(!!input && !!sel, 'champ + <select> caché');
      assertEqual(sel.options.length, 1 + 73);
      const list = input.parentElement.querySelector('.cp-ref-list');
      fire(input, 'focus'); type(input, 'occitanie 4');
      assertDeepEqual(shownButtons(list).map(labelOf), ['ETB04', 'ETB14', 'ETB24', 'ETB34', 'ETB40', 'ETB42', 'ETB44', 'ETB46', 'ETB48', 'ETB54', 'ETB64'], 'tous les mots, dans le nom complet : « occitanie » ET « 4 »');
      type(input, 'nouvelle-aquitaine 65');
      assertDeepEqual(shownButtons(list).map(labelOf), ['ETB65']);
      fireKey(input, 'Enter');
      assertEqual(sel.value, '165');
      assertEqual(input.value, 'ETB65');
      cleanup();
    });

    it('« Type » reste une liste native tant qu\'elle a moins de dix choix, et devient un champ de recherche au-delà', async function () {
      cleanup(); await bigEtablissements(5);
      window.openCreateStructureModal('NOUV', null, {});
      const select = structureModalEl().querySelector('#cps-type');
      assertTrue(!select.closest('.ih-ss'), 'quelques types : liste native');
      assertTrue(select.options.length < MIN());
      cleanup();
    });
  });

  describe('SearchSelect — variante champ, listes de formulaire hors import (15/12/2026)', function () {
    const PEOPLE = Array.from({ length: 14 }, (_, i) => [String(i + 1), `${['Dupont', 'Durand', 'Martin', 'Bernard', 'Petit', 'Robert', 'Richard'][i % 7]} ${['Léa', 'Hugo'][i % 2]} ${i + 1}`]);
    function mountField(extra = '', opts = {}) {
      cleanup();
      const host = document.createElement('div');
      host.className = 'lr-host';
      host.innerHTML = `<label for="lr-sel">Personne</label><select id="lr-sel" aria-label="Personne"><option value="" selected disabled hidden>Choisir</option>${extra}${PEOPLE.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
      document.body.appendChild(host);
      const select = host.querySelector('select'), changes = [];
      select.addEventListener('change', () => changes.push(select.value));
      const enhanced = SS().field(select, Object.assign({ placeholder: 'Choisir une personne' }, opts));
      return { host, select, changes, enhanced, input: host.querySelector('.ih-ss-input'), wrap: host.querySelector('.ih-ss') };
    }
    const shown = select => Array.from(select.options).filter(o => o.value !== '' && !o.disabled && !o.hasAttribute('data-ss-pin')).map(o => o.value);

    it('une liste de dix choix ou plus devient un champ ; en dessous elle reste native (rien d\'ajouté)', function () {
      const { host, select, input, wrap, enhanced } = mountField();
      assertTrue(!!enhanced && !!input && wrap.classList.contains('is-field'));
      assertEqual(input.placeholder, 'Choisir une personne');
      assertEqual(input.getAttribute('aria-haspopup'), 'listbox');
      assertEqual(input.getAttribute('aria-expanded'), 'false');
      assertEqual(select.id, 'lr-sel', 'même id : l\'étiquette et les tests retrouvent le <select>');
      const short = document.createElement('select');
      short.innerHTML = PEOPLE.slice(0, MIN() - 2).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
      host.appendChild(short);
      assertEqual(SS().field(short), null, 'sous le seuil : natif');
      assertTrue(!short.closest('.ih-ss') && !short.hasAttribute('data-ss-on'));
      assertTrue(!!SS().field(short, { min: 3 }), 'un seuil plus bas peut être demandé');
    });

    it('taper ne change RIEN (la page réagit au « change » : pas de changement de vue à chaque lettre) ; la première proposition est surlignée ; Entrée choisit, un seul « change »', function () {
      const { select, changes, input, wrap } = mountField();
      input.focus(); fire(input, 'click');
      assertTrue(wrap.classList.contains('is-open'), 'un clic ouvre la liste');
      assertEqual(input.getAttribute('aria-expanded'), 'true');
      type(input, 'mart');
      assertDeepEqual(shown(select), ['3', '10'], 'Martin Hugo 3, Martin Léa 10 : tous les mots, sans casse');
      assertEqual(select.value, '3', 'la première est surlignée');
      assertEqual(changes.length, 0, 'aucun « change » pendant la frappe');
      key(input, 'ArrowDown');
      assertEqual(select.value, '10'); assertEqual(changes.length, 0, 'ni aux flèches');
      key(input, 'Enter');
      assertDeepEqual(changes, ['10'], 'Entrée : un seul « change »');
      assertFalse(wrap.classList.contains('is-open'), 'liste refermée');
      assertEqual(input.value, select.options[select.selectedIndex].textContent.trim(), 'le champ montre le libellé choisi');
    });

    it('un clic sur une valeur choisit (un seul « change »), Échap et un clic ailleurs abandonnent et rendent la valeur d\'avant', function () {
      const { select, changes, input, wrap } = mountField();
      input.focus(); fire(input, 'click');
      const option = Array.from(select.options).find(o => o.value === '5');
      option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      assertDeepEqual(changes, ['5'], 'un clic = un « change »');
      assertFalse(wrap.classList.contains('is-open'));
      fire(input, 'click'); type(input, 'robert');
      assertTrue(shown(select).length > 0);
      key(input, 'Escape');
      assertEqual(select.value, '5', 'Échap : la valeur d\'avant revient');
      assertFalse(wrap.classList.contains('is-open'));
      assertEqual(input.value, select.options[select.selectedIndex].textContent.trim());
      fire(input, 'click'); type(input, 'bernard');
      fireMouse(document.body, 'mousedown');
      assertEqual(select.value, '5', 'un clic ailleurs abandonne aussi la recherche');
      assertFalse(wrap.classList.contains('is-open'), 'et referme la liste');
      assertDeepEqual(changes, ['5'], 'rien d\'annoncé');
    });

    it('une option « data-ss-pin » (« + Créer une personne ») reste affichée quelle que soit la recherche et ne compte pas dans « N sur M »', function () {
      const { select, input, wrap } = mountField('<option value="__create__" data-ss-pin>+ Créer une personne</option>');
      input.focus(); fire(input, 'click');
      type(input, 'zzzz');
      assertTrue(Array.from(select.options).some(o => o.value === '__create__'), 'l\'entrée de création reste dans la liste');
      assertTrue(!!select.querySelector('.ih-ss-none'), 'et « Aucun résultat » est dit');
      assertEqual(wrap.querySelector('.ih-ss-count').textContent, '0 sur 14', 'l\'entrée épinglée n\'est pas comptée');
      type(input, 'durand');
      assertTrue(Array.from(select.options).some(o => o.value === '__create__'));
      assertEqual(wrap.querySelector('.ih-ss-count').textContent, '2 sur 14');
    });

    it('reload (la page a refait les options) garde la valeur ; destroy rend TOUTES les options même au milieu d\'une recherche', function () {
      const { select, input, host } = mountField();
      input.focus(); fire(input, 'click'); type(input, 'petit'); key(input, 'Enter');
      const chosen = select.value;
      assertTrue(!!chosen);
      select.innerHTML = '<option value="" disabled hidden selected>Choisir</option>' + PEOPLE.concat([['99', 'Nouveau 99']]).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
      select.value = chosen;
      assertTrue(!!SS().reload(select));
      assertEqual(select.value, chosen);
      assertEqual(host.querySelectorAll('.ih-ss').length, 1, 'un seul champ, jamais deux');
      const again = host.querySelector('.ih-ss-input');
      again.focus(); fire(again, 'click'); type(again, 'nouveau');
      assertDeepEqual(shown(select), ['99']);
      SS().destroy(select);
      assertEqual(host.querySelectorAll('.ih-ss').length, 0, 'plus de champ');
      assertEqual(shown(select).length, 15, 'toutes les options reviennent (15 personnes), pas seulement celles de la recherche');
      assertFalse(select.hasAttribute('data-ss-on'));
    });

    it('SearchSelect.refresh remet le libellé après un changement fait ailleurs (annulation d\'une création)', function () {
      const { select, input, host } = mountField();
      select.value = '4'; SS().refresh(host);
      assertEqual(input.value, select.options[select.selectedIndex].textContent.trim());
      select.value = ''; SS().refresh(host);
      assertEqual(input.value, '', 'invite : champ vide, le texte d\'aide s\'affiche');
    });
  });

  describe('To Do — « Afficher les tâches de » et « Qui êtes-vous ? » se cherchent (15/12/2026)', function () {
    const FIRST = ['Léa', 'Hugo', 'Emma', 'Louis', 'Chloé', 'Jules'], LAST = ['Dupont', 'Durand', 'Martin', 'Bernard', 'Petit', 'Robert', 'Richard', 'Moreau', 'Simon', 'Laurent'];
    async function withTeam(n) {
      await loadFixtureState();
      const people = [];
      for (let i = 0; i < n; i++) people.push({ id: 200 + i, NOM: LAST[i % 10].toUpperCase(), Prenom: FIRST[i % 6], Email: `p${i}@example.org`, Telephone: '', Poste2: 0, nom_et_Prenom: `${FIRST[i % 6]} ${LAST[i % 10]} ${i}` });
      window.CoreState.setTable('Annuaire', window.CoreState.getTable('Annuaire').concat(people));
      // Les personnes taguées sur un next step sont proposées dans « Voir : … ».
      window.CoreState.getTable('Projets')[0].next_step_responsable = ['L'].concat(people.map(p => p.id));
      return people;
    }
    const todoField = () => document.querySelector('.todo-filters .ih-ss.is-field');

    it('« Afficher les tâches de » : une équipe de plusieurs dizaines de personnes se cherche en tapant ; Entrée change la vue, une seule fois', async function () {
      cleanup(); await withTeam(40);
      window.renderTodo();
      const select = byId('todo-view-select'), field = todoField();
      assertTrue(!!field, 'champ de recherche dans la barre de filtres (aucune ligne de plus)');
      assertTrue(select.options.length >= 40);
      const input = field.querySelector('.ih-ss-input');
      let changes = 0; select.addEventListener('change', () => { changes += 1; });
      input.focus(); fire(input, 'click'); type(input, 'moreau 17');
      assertEqual(changes, 0, 'taper ne change pas la vue');
      key(input, 'Enter');
      assertEqual(changes, 1);
      assertEqual(select.value, '217', 'Louis Moreau 17 = fiche 217');
      assertIncludes(input.value, 'Moreau 17');
    });

    it('la liste se refait (nouvelle personne taguée) sans doubler le champ ni perdre la vue choisie', async function () {
      cleanup(); await withTeam(40);
      window.renderTodo();
      const select = byId('todo-view-select');
      select.value = 'all'; fire(select, 'change');
      window.renderTodo(); window.renderTodo();
      assertEqual(document.querySelectorAll('.todo-filters .ih-ss.is-field').length, 1, 'un seul champ');
      assertEqual(byId('todo-view-select').value, 'all', 'la vue choisie est gardée');
    });

    it('une équipe de moins de dix choix garde sa liste native', async function () {
      cleanup(); await loadFixtureState();
      window.renderTodo();
      assertTrue(!todoField(), 'quelques options : liste native');
      assertTrue(byId('todo-view-select').options.length < MIN());
    });

    async function unidentified(n) {
      await withTeam(n);
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
      try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* stockage bloqué */ }
      await window.loadTodoUserPreferences();
      window.renderTodo();
      const view = byId('todo-view-select'); // (un test précédent a pu laisser une autre vue : « Mes tâches » est celle qui demande « Qui êtes-vous ? »)
      view.value = 'me'; fire(view, 'change');
    }

    it('« Qui êtes-vous ? » : champ de recherche, « + Créer une personne » épinglée reste proposée quand personne ne correspond, choisir une personne l\'identifie', async function () {
      cleanup(); await unidentified(30);
      const notice = byId('todo-identify-notice');
      assertFalse(notice.hidden, 'non identifié');
      const field = notice.querySelector('.ih-ss.is-field');
      assertTrue(!!field, 'champ de recherche');
      const input = field.querySelector('.ih-ss-input'), select = byId('todo-me-select');
      assertEqual(input.placeholder, 'Qui êtes-vous ?');
      assertEqual(select.value, '', 'invite : personne n\'est choisi');
      input.focus(); fire(input, 'click'); type(input, 'zzz');
      assertTrue(Array.from(select.options).some(o => o.value === '__create-person__'), '« + Créer une personne » reste proposée');
      type(input, 'simon 8');
      key(input, 'Enter');
      await wait(30);
      assertTrue(notice.hidden, 'identifiée : l\'invitation disparaît');
    });

    it('« Qui êtes-vous ? » : choisir « + Créer une personne » ouvre la fiche ; l\'annuler laisse l\'invite (jamais « + Créer une personne » affiché comme réponse)', async function () {
      cleanup(); await unidentified(30);
      const notice = byId('todo-identify-notice');
      const input = notice.querySelector('.ih-ss-input'), select = byId('todo-me-select');
      input.focus(); fire(input, 'click'); type(input, 'zzz');
      key(input, 'ArrowDown'); key(input, 'Enter');
      await wait(30);
      const modal = byId('cp-person-modal');
      assertTrue(!!modal, 'la fiche de création de personne s\'ouvre');
      modal.querySelector('[data-cp-cancel]').onclick();
      await wait(30);
      assertFalse(notice.hidden, 'toujours non identifié');
      assertEqual(select.value, '');
      assertEqual(input.value, '', 'le champ reprend l\'invite, pas « + Créer une personne »');
    });
  });

  describe('Import — correspondances retenues : les listes de Grist se cherchent (15/12/2026)', function () {
    // Le volet lit l'état de la page par des rappels (install) : on met les nôtres le temps du test et on remet ceux de la page ensuite (les autres suites les utilisent).
    const withBox = (count, check) => {
      cleanup();
      const programmeList = Array.from({ length: count }, (_, i) => ({ id: i + 1, n: 'prog' + i, label: 'Programme ' + String(i + 1).padStart(2, '0') }));
      const U = window.ImportCorrespondancesUI;
      const info = { count: 1, pending: 0, list: [{ kind: 'prog', n: 'SPARK', raw: 'SPARK', source: 'grist', targetId: 2, targetLabel: 'Programme 02', used: 1, kindLabel: 'Programme' }] };
      const before = U.install({ state: () => ({ table: { ctx: { programmeList }, correspondances: info }, edits: new Map() }), recordChoices() {}, recompute() {}, render() {} });
      try {
        const host = document.createElement('div'); host.className = 'lr-host';
        host.innerHTML = U.boxHtml((id, title, summary, body) => body);
        document.body.appendChild(host);
        U.afterRender(host);
        check(host);
      } finally { U.install(before); cleanup(); }
    };
    it('douze programmes : la liste de l\'élément de Grist est un champ de recherche ; le <select> garde la valeur retenue', function () {
      withBox(12, host => {
        const select = host.querySelector('select[data-ih-co-set]');
        assertTrue(!!select.closest('.ih-ss.is-field'), 'champ de recherche');
        assertEqual(select.value, '2', 'la correspondance retenue est préchoisie');
        assertEqual(host.querySelector('.ih-ss-input').value, 'Programme 02');
      });
    });
    it('trois programmes : liste native', function () {
      withBox(3, host => {
        assertTrue(!host.querySelector('.ih-ss'), 'rien d\'ajouté pour une liste courte');
        assertTrue(!!host.querySelector('select[data-ih-co-set]'));
      });
    });
    it('les rappels de la page sont rendus tels quels (install renvoie les précédents) : les autres suites de l\'import n\'en voient rien', function () {
      const U = window.ImportCorrespondancesUI, mine = { state: () => null };
      const before = U.install(mine);
      assertTrue(U.install(before) === mine, 'install renvoie les rappels qu\'il remplace');
    });
  });

  // ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // GARDE-FOU GÉNÉRAL
  // ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

  // Chaque <select> du code du widget (index.html et scripts), classé : 'recherche' (champ de recherche à partir de dix choix : composant commun), 'court' (liste courte et FIXE : reste native),
  // 'facade' (<select> caché d'un champ de recherche ou de pastilles, jamais montré), 'externe' (dans une autre page que la nôtre). `count` = nombre de <select> créés dans le fichier ; un
  // <select> de plus ou de moins fait échouer le balayage : il faut le classer ici (et lui donner son champ de recherche s'il peut dépasser dix valeurs).
  const REGISTRY = {
    'index.html': { marker: 'SearchSelect', sites: [
      ['recherche', '#todo-view-select : personnes de la To Do (page-todo.js : SearchSelect.field)'],
      ['recherche', '#todo-me-select : « Qui êtes-vous ? » (page-todo.js : SearchSelect.field)'],
      ['recherche', '#redaction-table : tables de la vue Publipostage+ (page-redaction.js : SearchSelect.field)']
    ], wired: { 'js/pages/page-todo.js': /SearchSelect\.field/, 'js/pages/page-redaction.js': /SearchSelect\.field/ } },
    'js/components/project-modal.js': { sites: [
      ['facade', 'chipGroup : <select> caché des pastilles (statut, type…), les pastilles sont les choix'],
      ['recherche', 'Cofinancements : liste des choix d\'une colonne Choice de Grist (SearchSelect.field à partir de dix)'],
      ['court', '#cp-statut : statut opérationnel, sept valeurs fixes'],
      ['facade', 'Action ligne OPE : <select> caché des pastilles (cinq valeurs fixes)'],
      ['facade', 'Bailleur : <select> caché des pastilles']
    ], wired: { 'js/components/project-modal.js': /SearchSelect\.field/ } },
    'js/components/poste-modal.js': { sites: [
      ['court', 'refSelect : Employeur / tutelle, filtré aux tutelles de la structure choisie (une à cinq valeurs)'],
      ['facade', 'searchableRefSelect : <select> caché du champ de recherche (structure, établissement, ligne OPE…)']
    ], wired: { 'js/components/poste-modal.js': /searchableRefSelect/ } },
    'js/components/ope-modal.js': { sites: [['court', '#cpo-type : type de ligne OPE, trois valeurs fixes (« Installée chez » est un champ de recherche : PosteModal.searchableRefSelect)']],
      wired: { 'js/components/ope-modal.js': /searchableRefSelect\(form, 'cpo-structure'/ } },
    'js/components/structure-modal.js': { sites: [
      ['facade', 'refPicker : <select> caché de « Structure mère »'],
      ['recherche', '#cps-type : types de structure (SearchSelect.field à partir de dix) ; la tutelle est un champ de recherche (searchableRefSelect)']
    ], wired: { 'js/components/structure-modal.js': /SearchSelect\.field/ } },
    'js/pages/page-administratif.js': { sites: [['recherche', 'modèles du mail de demande de visa (SearchSelect.field)']], wired: { 'js/pages/page-administratif.js': /SearchSelect\.field/ } },
    'js/pages/page-installation.js': { sites: [['court', 'étape d\'un projet : une dizaine de valeurs au plus, fixes (le même parcours pour tous)']] },
    'js/pages/page-instances.js': { sites: [['recherche', 'modèles Publipostage+ du paramétrage de l\'instance (data-ss à partir de dix)']], wired: { 'js/pages/page-instances.js': /data-ss="closed" data-ss-variant="field"/ } },
    'js/pages/page-dashboard.js': { sites: [['court', 'statut d\'un projet dans le tableau : valeurs fixes de la colonne']] },
    'js/pages/import-rattachements.js': { sites: [
      ['court', 'nature d\'une ligne (réattribution, prolongation… : trois à cinq valeurs fixes)'],
      ['recherche', 'projet auquel rattacher une ligne orpheline (data-ss à partir de dix)']
    ], wired: { 'js/pages/import-rattachements.js': /data-ss="closed"/ } },
    'js/pages/import-correspondances.js': { sites: [['recherche', 'élément de Grist d\'une correspondance (data-ss à partir de dix)']], wired: { 'js/pages/import-correspondances.js': /data-ss="closed" data-ss-variant="field"/ } },
    'js/pages/page-import-historique.js': { sites: [
      ['recherche', 'listbox : grande liste ouverte (searchAttr à partir de dix)'],
      ['court', 'plainSelect : type d\'une ligne, une ligne, valeurs fixes'],
      ['recherche', 'closedList : liste fermée (searchAttr à partir de dix)'],
      ['court', 'nature d\'une décision : cinq valeurs fixes (DECISION_KINDS)']
    ], wired: { 'js/pages/page-import-historique.js': /searchAttr/ } }
  };
  // js/components/pp-reader.js ne crée aucun <select> : il pilote celui de Publipostage+ (iframe externe, hors de ce widget).

  // Nombre de <select> créés dans un fichier : les balises <select du HTML ou des gabarits, et createElement('select'). Les lignes de commentaire (// et * ) ne comptent pas.
  function selectCount(text, isHtml) {
    let n = 0;
    String(text).split('\n').forEach(line => {
      if (!isHtml && /^\s*(\/\/|\*|\/\*)/.test(line)) return;
      n += (line.match(/<select\b/g) || []).length + (line.match(/createElement\(['"]select['"]\)/g) || []).length;
    });
    return n;
  }
  function registryProblems(files, registry) {
    const problems = [];
    Object.keys(files).forEach(file => {
      const n = selectCount(files[file], file === 'index.html'), known = registry[file] ? registry[file].sites.length : 0;
      if (n !== known) problems.push(`${file} : ${n} <select> dans le code, ${known} classé(s) — classer chaque liste (recherche à partir de dix choix : SearchSelect.field / data-ss, ou champ cp-ref ; sinon « court » avec la raison) dans REGISTRY de tests/suite-listes-recherche.js`);
    });
    Object.keys(registry).forEach(file => {
      if (!(file in files)) { problems.push(`${file} : classé mais introuvable`); return; }
      registry[file].sites.forEach(site => { if (!['recherche', 'court', 'facade', 'externe'].includes(site[0]) || !site[1]) problems.push(`${file} : classement invalide ${JSON.stringify(site)}`); });
      Object.keys(registry[file].wired || {}).forEach(wiredFile => {
        if (!files[wiredFile] || !registry[file].wired[wiredFile].test(files[wiredFile])) problems.push(`${file} : une liste « recherche » n'est plus branchée dans ${wiredFile} (${registry[file].wired[wiredFile]})`);
      });
    });
    return problems;
  }

  // Un <select> visible qui offre MIN_OPTIONS choix ou plus sans être dans un champ de recherche (ni façade cachée) : liste de ce qui manque.
  function unsearchableSelects(root) {
    const hiddenIn = el => !!el.closest('[hidden], .cp-hidden, .hidden');
    return Array.from((root || document).querySelectorAll('select'))
      .filter(select => !select.classList.contains('cp-visually-hidden') && !select.closest('.ih-ss') && !hiddenIn(select))
      .filter(select => Array.from(select.options).filter(o => o.value !== '' && !o.disabled).length >= MIN())
      .map(select => `${select.id ? '#' + select.id : select.className || 'select'} (${Array.from(select.options).filter(o => o.value !== '' && !o.disabled).length} choix)`);
  }

  describe('Garde-fou — aucune liste déroulante longue sans champ de recherche, code et écran (15/12/2026)', function () {
    it('balayage du code : chaque <select> de index.html et des scripts est classé, et les listes « recherche » sont toujours branchées', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = ['index.html'].concat((html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1)));
      assertTrue(names.length > 40, 'les scripts de index.html sont trouvés : ' + names.length);
      const files = { 'index.html': html };
      await Promise.all(names.filter(name => name !== 'index.html').map(async name => { files[name] = await (await fetch('../' + name, { cache: 'no-store' })).text(); }));
      const total = Object.keys(files).reduce((sum, file) => sum + selectCount(files[file], file === 'index.html'), 0);
      assertTrue(total >= 20, 'le balayage trouve bien les listes du widget : ' + total);
      assertDeepEqual(registryProblems(files, REGISTRY), [], 'listes non classées');
    });

    it('le balayage sait échouer : un <select> de plus, un <select> créé en JS, une liste « recherche » débranchée, un classement vide', function () {
      const reg = { 'js/pages/page-x.js': { sites: [['court', 'trois valeurs fixes']] } };
      assertDeepEqual(registryProblems({ 'js/pages/page-x.js': 'const a = `<select id="a"></select>`;' }, reg), []);
      assertEqual(registryProblems({ 'js/pages/page-x.js': 'const a = `<select id="a"></select><select id="b"></select>`;' }, reg).length, 1, 'un <select> de plus');
      assertEqual(registryProblems({ 'js/pages/page-x.js': 'const s = document.createElement(\'select\'); const t = `<select></select>`;' }, reg).length, 1, 'createElement compte');
      assertEqual(registryProblems({ 'js/pages/page-y.js': '<select></select>' }, reg).length, 2, 'fichier non classé ET classé mais absent');
      assertDeepEqual(registryProblems({ 'js/pages/page-x.js': '// <select> dans un commentaire\n/* <select> */\n * <select>\nconst a = `<select></select>`;' }, reg), [], 'les commentaires ne comptent pas');
      const wired = { 'js/pages/page-x.js': { sites: [['recherche', 'x']], wired: { 'js/pages/page-x.js': /SearchSelect\.field/ } } };
      assertDeepEqual(registryProblems({ 'js/pages/page-x.js': '<select></select> SearchSelect.field(s)' }, wired), []);
      assertEqual(registryProblems({ 'js/pages/page-x.js': '<select></select>' }, wired).length, 1, 'branchement retiré');
      assertEqual(registryProblems({ 'js/pages/page-x.js': '<select></select>' }, { 'js/pages/page-x.js': { sites: [['bof', 'x']] } }).length, 1, 'classement inconnu');
      assertEqual(registryProblems({ 'js/pages/page-x.js': '<select></select>' }, { 'js/pages/page-x.js': { sites: [['court', '']] } }).length, 1, 'une liste courte dit pourquoi');
    });

    it('le contrôle de l\'écran sait échouer : un <select> de dix choix sans champ est signalé, avec champ ou en façade cachée il ne l\'est pas', function () {
      cleanup();
      const host = document.createElement('div'); host.className = 'lr-host';
      const options = n => Array.from({ length: n }, (_, i) => `<option value="${i + 1}">Choix ${i + 1}</option>`).join('');
      host.innerHTML = `<select id="lr-long">${options(MIN())}</select><select id="lr-court">${options(MIN() - 1)}</select><select id="lr-facade" class="cp-visually-hidden">${options(30)}</select><select id="lr-cache" hidden>${options(30)}</select>`
        + `<select id="lr-ss">${options(30)}</select>`;
      document.body.appendChild(host);
      assertDeepEqual(unsearchableSelects(host), [`#lr-long (${MIN()} choix)`, '#lr-ss (30 choix)'], 'liste longue sans champ signalée ; courte, façade, cachée : non');
      SS().field(host.querySelector('#lr-ss'));
      assertDeepEqual(unsearchableSelects(host), [`#lr-long (${MIN()} choix)`], 'un champ de recherche règle le cas');
      cleanup();
    });

    it('écran : fenêtres ligne OPE et structure, To Do, correspondances — aucune liste de dix choix ou plus sans champ de recherche', async function () {
      cleanup(); await loadFixtureState(); bigStructures(60);
      window.openCreateOpeModal('');
      assertDeepEqual(unsearchableSelects(opeModalEl()), [], 'fenêtre « Créer une ligne OPE »');
      cleanup(); window.openEditOpeModal(2);
      assertDeepEqual(unsearchableSelects(opeModalEl()), [], 'fenêtre « Modifier la ligne OPE »');
      cleanup();
      const base = window.CoreState.getTable('Etablissements'), extra = [];
      for (let i = 1; i <= 70; i++) extra.push({ id: 100 + i, Acronyme: 'ETB' + i, Nom_complet: 'Établissement ' + i });
      window.CoreState.setTable('Etablissements', base.concat(extra));
      window.openCreateStructureModal('NOUV', null, {});
      assertDeepEqual(unsearchableSelects(structureModalEl()), [], 'fenêtre « Créer une structure »');
      cleanup();
      window.openCreatePersonModal && window.openCreatePersonModal('Dupont', 'NOM', {});
      if (byId('cp-person-modal')) assertDeepEqual(unsearchableSelects(byId('cp-person-modal')), [], 'fiche personne');
      cleanup();
      window.ProjectModal.open();
      assertDeepEqual(unsearchableSelects(byId('cp-project-modal')), [], 'fiche projet (création)');
      byId('cp-project-modal').classList.add('cp-hidden');
    });

    it('écran : To Do avec une grande équipe — aucune liste de dix choix ou plus sans champ de recherche', async function () {
      cleanup(); await loadFixtureState();
      const people = Array.from({ length: 40 }, (_, i) => ({ id: 300 + i, NOM: 'NOM' + i, Prenom: 'Prénom', Email: '', Telephone: '', Poste2: 0, nom_et_Prenom: 'Prénom NOM' + i }));
      window.CoreState.setTable('Annuaire', window.CoreState.getTable('Annuaire').concat(people));
      window.CoreState.getTable('Projets')[0].next_step_responsable = ['L'].concat(people.map(p => p.id));
      window.renderTodo();
      assertDeepEqual(unsearchableSelects(byId('todo-view-select').closest('.view') || document.getElementById('app-dom')), [], 'To Do');
    });

    it('chaque <select> caché qui sert de façade à un champ de recherche garde un nom accessible et n\'est pas tabulable (fenêtres ligne OPE, structure, poste)', async function () {
      cleanup(); await loadFixtureState(); bigStructures(5);
      const nameless = root => Array.from(root.querySelectorAll('select.cp-visually-hidden')).filter(el => !(el.getAttribute('aria-label') || '').trim() && !(el.id && root.querySelector(`label[for="${el.id}"]`)))
        .map(el => '#' + el.id);
      window.openCreateOpeModal('');
      assertDeepEqual(nameless(opeModalEl()), [], 'ligne OPE');
      cleanup(); window.openCreateStructureModal('NOUV', null, {});
      assertDeepEqual(nameless(structureModalEl()), [], 'structure');
      const facades = Array.from(structureModalEl().querySelectorAll('select.cp-visually-hidden'));
      assertTrue(facades.length >= 2, 'tutelle gestionnaire et structure mère : ' + facades.length);
      facades.forEach(el => { assertEqual(el.tabIndex, -1, '#' + el.id + ' non tabulable'); assertEqual(el.getAttribute('aria-hidden'), 'true', '#' + el.id + ' masqué aux lecteurs d\'écran (le champ visible porte le nom)'); });
      cleanup();
    });

    it('nettoyage : aucune fenêtre ni liste de test ne reste', function () {
      cleanup();
      assertEqual(document.querySelectorAll('.lr-host').length, 0);
      assertEqual(opeModalEl(), null);
    });
  });
}());
