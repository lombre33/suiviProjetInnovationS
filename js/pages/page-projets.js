/** Kanban Projets — étape 2. Uses the real Projets schema from docs/grist_structure. */
(function () {
  'use strict';
  const COLUMNS = [
    { key: 'Instruction', label: 'Instruction', color: '#6941c6' },
    { key: 'Notifications', label: 'Notifications', color: '#1570ef' },
    { key: 'Conventions', label: 'Conventions', color: '#c11574' },
    { key: 'Installation des fonds', label: 'Installation des fonds', color: '#dc6803' },
    { key: 'Projet en cours', label: 'Projet en cours', color: '#039855' }
  ];
  // État d'affichage des colonnes (repliée / masquée), distinct du classement
  // métier ci-dessous : purement local à la session (pas de persistance Grist),
  // "Projet en cours" repliée par défaut pour limiter la hauteur du Kanban
  // (le widget s'affiche dans Grist, déjà contraint en hauteur).
  const columnState = {};
  COLUMNS.forEach(c => { columnState[c.key] = { collapsed: c.key === 'Projet en cours', hidden: false }; });
  // Préférences par utilisateur (repli/masquage des colonnes Kanban, filtres) —
  // persistées dans une table Grist dédiée, créée automatiquement au premier
  // lancement si absente (voir CoreGrist.ensureTable). Noms alignés sur la
  // mémoire d'équipe grist-identite-utilisateur-widget.
  //
  // Identité utilisateur : un appel réseau direct (fetch vers l'API Grist,
  // ex. SCIM) est bloqué par CORS depuis le widget (confirmé en réel le
  // 19/09/2026) — seules les méthodes docApi.* (qui passent par postMessage
  // vers la fenêtre Grist parente) fonctionnent de façon fiable. Et une
  // formule Grist normale ne peut PAS lire user.Email (seule une formule
  // DÉCLENCHÉE le peut, et uniquement à la création d'une ligne — elle ne se
  // recalcule pas à chaque lecture pour dire "qui regarde maintenant").
  // Solution retenue : Email_utilisateur est une formule déclenchée (posée
  // par Grist lui-même, jamais écrite par ce widget) qui identifie le
  // créateur de la ligne pour un humain consultant la table Grist ; le
  // widget, lui, retrouve SA propre ligne via l'id de ligne mis en cache
  // dans le navigateur (localStorage) au moment de sa création — jamais via
  // une comparaison d'email en JS, puisque le widget ne peut pas connaître
  // son propre email de façon fiable.
  const PREFS_TABLE = 'Preferences_Widget';
  const PREFS_COLUMNS = [
    { id: 'Email_utilisateur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 },
    { id: 'Kanban_colonnes_repliees', type: 'Text' },
    { id: 'Kanban_colonnes_masquees', type: 'Text' },
    { id: 'Filtre_programme', type: 'Text' },
    { id: 'Filtre_instance', type: 'Text' },
    { id: 'Filtre_recherche', type: 'Text' }
  ];
  // Filtre Bailleur (demande du 26/11/2026) : colonne ajoutée après coup, donc créée au mieux (ensureBailleurPref) et jamais écrite tant que Grist ne la connaît pas.
  const BAILLEUR_PREF = { id: 'Filtre_bailleur', type: 'Text', description: 'Filtre Bailleur du Kanban retenu pour cet utilisateur (vide : tous les bailleurs). Écrit par le widget.' };
  let bailleurPrefKnown = false;
  let prefsRowId = null;
  const encodeColumnList = CoreUtils.encodeList; // colonnes repliées / masquées, et libellés des filtres (qui peuvent contenir une virgule)
  const decodeColumnList = CoreUtils.decodeList;
  const { getCachedPrefsRowId, setCachedPrefsRowId } = CoreUtils; // une seule clé de navigateur pour toutes les pages (js/core/utils.js)
  const ICON_CHEVRON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  const ICON_EYE_OFF = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a20.3 20.3 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a20.3 20.3 0 0 1-3.22 4.44M14.12 14.12a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
  // Icône "œil ouvert" — symétrique de ICON_EYE_OFF (même eye-off sans la barre),
  // utilisée pour restaurer une colonne masquée (demande du 01/10/2026 : le "+"
  // précédent n'était pas assez clair).
  const ICON_EYE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const text = value => value == null ? '' : String(value);
  const escape = CoreUtils.escapeHtml;
  const tableRows = name => (window.CoreState && CoreState.getTable(name)) || [];
  const rowById = (tableName, id) => CoreUtils.findById(tableRows(tableName), id);
  const refId = value => {
    if (value && typeof value === 'object') return value.id ?? value;
    return value;
  };
  // Référence dont la ligne n'est pas lisible (règle d'accès Grist, table refusée ou ligne supprimée) : « Personne (id 12) non lisible »
  // plutôt que le numéro brut ; l'infobulle (refTips) donne la raison probable. Une valeur texte (liste de choix) reste telle quelle.
  const unresolved = (tableName, value, kind) => tableName && window.CoreAccess && !rowById(tableName, refId(value)) ? CoreAccess.unresolvedRef(tableName, refId(value), kind) : null;
  const refTips = (value, tableName, kind) => {
    if (Array.isArray(value)) return value.filter(item => item !== 'L').flatMap(item => refTips(item, tableName, kind));
    if (value && typeof value === 'object' && value.id == null) return [];
    const missing = unresolved(tableName, value, kind);
    return missing ? [`${missing.label} — ${missing.title}`] : [];
  };
  const refLabel = (value, tableName, fields = []) => {
    if (Array.isArray(value)) return value.filter(item => item !== 'L').map(item => refLabel(item, tableName, fields)).filter(Boolean).join(', ');
    const row = tableName && value != null && value !== '' ? rowById(tableName, refId(value)) : null;
    const candidate = row || (value && typeof value === 'object' ? value : null);
    if (candidate) {
      for (const name of fields) if (candidate[name] != null && candidate[name] !== '') return text(candidate[name]);
      return text(candidate.NOM || candidate.nom_et_Prenom || candidate.name || candidate.label || candidate.Acronyme || candidate.id);
    }
    const missing = value != null && value !== '' ? unresolved(tableName, value) : null;
    if (missing) return missing.label;
    return value == null ? '' : text(value);
  };
  const valueLabel = (value, tableName, fields) => Array.isArray(value) ? value.map(item => refLabel(item, tableName, fields)).filter(Boolean).join(', ') : refLabel(value, tableName, fields);
  const programmeLabel = value => valueLabel(value, 'Programmes', ['Programme']);
  const personLabel = value => {
    if (Array.isArray(value)) return value.map(personLabel).filter(Boolean).join(', ');
    const row = rowById('Annuaire', refId(value));
    if (row) return text(row.nom_et_Prenom || [row.NOM, row.Prenom].filter(Boolean).join(' '));
    if (value && typeof value === 'object') return text(value.nom_et_Prenom || [value.NOM, value.Prenom].filter(Boolean).join(' ') || value.name || value.id);
    const missing = value != null && value !== '' ? unresolved('Annuaire', value, 'Personne') : null;
    return missing ? missing.label : text(value);
  };
  const instanceLabel = value => {
    if (Array.isArray(value)) return value.map(instanceLabel).filter(Boolean).join(', ');
    const suivi = rowById('Suivi_Instance', refId(value));
    // Mirror project-modal resolution: prefer Suivi_Instance.Nom / .name, fall back to linked Instances.Instances.
    if (suivi) return refLabel(suivi, null, ['Nom', 'name']) || valueLabel(suivi.Instance, 'Instances', ['Instances']);
    if (rowById('Instances', refId(value)) || (value && typeof value === 'object')) return valueLabel(value, 'Instances', ['Instances']);
    const missing = value != null && value !== '' ? unresolved('Suivi_Instance', value, 'Instance') : null;
    return missing ? missing.label : text(value);
  };
  const normalized = value => text(value).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const field = (project, names) => { for (const name of names) if (project[name] != null && project[name] !== '') return project[name]; return ''; };
  // ─────────────────────────────────────────────────────────────────────────────
  // Classement en colonnes : js/core/kanban-status.js (règles, raisons, formule à coller dans Grist).
  //
  // RÈGLE (08/12/2026) : un projet est TOUJOURS dans une colonne. Les cinq colonnes métier (Instruction, Notifications, Conventions, Installation des fonds, Projet
  // en cours) accueillent ce qui a un statut lisible ; tout le reste va dans la colonne « À classer », avec sa raison sur la carte. Avant, un projet sans statut lisible
  // (formule Statut_Macro en erreur parce que la table Notifications a été supprimée, statut vide ou inconnu) n'apparaissait nulle part, sans un mot.
  // ─────────────────────────────────────────────────────────────────────────────
  const KS = window.CoreKanbanStatus;
  const UNCLASSIFIED = KS.UNCLASSIFIED;
  // La colonne « À classer » (la première, à gauche) ne se masque pas (ce serait refaire disparaître les projets), n'existe que si elle a des cartes,
  // et passe avant les cinq autres : un backlog à gauche, à vider au fil des corrections dans Grist.
  const LANE = { key: UNCLASSIFIED, label: UNCLASSIFIED, color: 'var(--warning)' };
  columnState[UNCLASSIFIED] = { collapsed: false, hidden: false };
  // Le document a-t-il encore la table Notifications ? Sinon la raison le dit en clair (et le classement ne la lit jamais).
  const classifyContext = () => ({ notificationsAbsent: !!(window.CoreGrist && CoreGrist.tableAbsent && CoreGrist.tableAbsent('Notifications')) });
  // Jamais d'exception : une ligne dont le statut ne se lit pas (valeur piégée) est classée « À classer » avec sa raison, elle ne retire pas les autres projets du tableau.
  function safeClassify(project, ctx) {
    try { return KS.classify(project, ctx); }
    catch (err) { return { column: UNCLASSIFIED, cause: 'unknown', reason: 'Statut illisible', detail: 'Le statut de ce projet n\'a pas pu être lu.', status: '' }; }
  }
  function classifyProject(project) { return safeClassify(project, classifyContext()); }
  function getProjects() { const rows = window.CoreState && CoreState.getTable('Projets'); return Array.isArray(rows) ? rows : []; }
  // Filtres Programme ET Instance : multi-sélection (demande du 02/11/2026,
  // étendue aux instances le 03/11/2026 pour harmoniser les deux champs). Les
  // valeurs cochées sont stockées sur l'input (dataset.selectedValues),
  // encodées en liste séparée par des virgules — même pattern que les
  // colonnes repliées/masquées (encodeColumnList/decodeColumnList) ;
  // rétro-compatible avec une ancienne valeur unique déjà enregistrée.
  function multiComboValues(id) {
    return decodeColumnList(document.getElementById(id)?.dataset.selectedValues);
  }
  function currentFilters() {
    return {
      programmes: multiComboValues('filter-programme'),
      instances: multiComboValues('filter-instance'),
      bailleurs: bailleurFilter(),
      search: normalized(document.getElementById('filter-search')?.value)
    };
  }
  // Filtre Bailleur : par défaut, tous les bailleurs (rien n'est masqué). Une sélection vide revient à ce défaut : on ne peut pas tout décocher.
  // Un projet reste visible dès qu'une de ses OPE est financée par un bailleur coché (une OPE sans bailleur vaut InnovationS).
  function bailleurChoices() {
    const known = (window.CoreOpes && CoreOpes.BAILLEURS) ? CoreOpes.BAILLEURS.slice() : [];
    getProjects().forEach(project => CoreOpes.bailleurs(project).forEach(value => { if (!known.includes(value)) known.push(value); }));
    return known;
  }
  function bailleurSelected() {
    const stored = multiComboValues('filter-bailleur');
    return stored.length ? stored : bailleurChoices();
  }
  // null : aucun filtrage (les deux bailleurs cochés d'origine, ou rien d'enregistré) ; sinon la liste des bailleurs retenus.
  function bailleurFilter() {
    const stored = multiComboValues('filter-bailleur');
    return stored.length ? stored : null;
  }
  function filteredProjects() {
    const filters = currentFilters();
    // Les étiquettes Programme/Instance ne sont résolues que si le filtre correspondant est actif.
    return getProjects().filter(project => { try { return matchesFilters(project, filters); } catch (err) { return true; } }); // une ligne que le filtre ne sait pas lire reste affichée : jamais retirée en silence
  }
  function matchesFilters(project, filters) {
    {
      if (filters.programmes.length && !filters.programmes.includes(programmeLabel(field(project, ['Programme', 'Programme_Axe_InnovationS'])))) return false;
      if (filters.instances.length && !filters.instances.includes(instanceLabel(field(project, ['Instance_ratachee', 'Instance', 'Instances'])))) return false;
      if (filters.bailleurs && !CoreOpes.bailleurs(project).some(value => filters.bailleurs.includes(value))) return false;
      // Nom (acronyme, titre) OU type de la ligne : « prolongation » retrouve les prolongations (demande d'Antoine du 30/11/2026).
      return !filters.search || normalized(text(project.Acronyme)).includes(filters.search) || normalized(text(project.Projet)).includes(filters.search) || matchesType(project, filters.search);
    }
  }
  // Un filtre est actif dès qu'un programme / une instance est coché ou qu'une recherche est saisie.
  function hasActiveFilter() {
    const filters = currentFilters();
    return !!(filters.programmes.length || filters.instances.length || filters.bailleurs || filters.search);
  }
  // Instances : la séance la plus récente d'abord (un tri alphabétique plaçait « CTO#10 » avant « CTO#5 »), les séances
  // sans date à la fin, par ordre alphabétique (demande du 24/11/2026).
  function sortInstanceLabels(labels) {
    const dateByLabel = new Map();
    tableRows('Suivi_Instance').forEach(row => {
      const label = text(row.Nom ?? row.name).trim();
      const date = CoreUtils.gristDateToInput(row.date);
      if (label && date && !dateByLabel.has(label)) dateByLabel.set(label, date);
    });
    return labels.sort((a, b) => {
      const da = dateByLabel.get(a) || '', db = dateByLabel.get(b) || '';
      if (da && db && da !== db) return da < db ? 1 : -1;
      if (!!da !== !!db) return da ? -1 : 1;
      return a.localeCompare(b, 'fr');
    });
  }
  function options(fieldNames) {
    const isInstance = fieldNames.some(name => ['Instance_ratachee', 'Instance', 'Instances'].includes(name));
    const labels = [...new Set(getProjects()
      .map(project => isInstance
        ? instanceLabel(field(project, fieldNames))
        : programmeLabel(field(project, fieldNames)))
      .map(value => text(value).trim())
      .filter(value => value && normalized(value) !== '0')
    )];
    return isInstance ? sortInstanceLabels(labels) : labels.sort((a, b) => a.localeCompare(b, 'fr'));
  }
  // Filtre Instance — demande du 24/11/2026 : le prochain et le dernier CTO sont toujours en tête de liste,
  // même si aucun projet ne leur est encore rattaché (règle « CTO » = celle du pré-remplissage de la modale
  // projet : CTO Innovation / CTO FARE ; « prochain » = aujourd'hui compris, comme la page Instances).
  const PINNED_TAGS = { next: 'Prochain CTO', last: 'Dernier CTO' };
  function pinnedInstanceOptions() {
    const logic = window.InstancesLogic, isCto = window.ProjectModal && window.ProjectModal.isCtoSeance;
    if (!logic || !isCto) return [];
    const today = (logic.parisParts(Date.now() / 1000) || {}).date;
    if (!today) return [];
    const seances = tableRows('Suivi_Instance').filter(isCto)
      .map(row => ({ id: row.id, date: logic.gristDateToIso(row.date), label: text(row.Nom ?? row.name).trim() }))
      .filter(seance => seance.label);
    const grouped = logic.groupSeances(seances, today);
    return [
      grouped.next && { label: grouped.next.label, tag: PINNED_TAGS.next },
      grouped.last && { label: grouped.last.label, tag: PINNED_TAGS.last }
    ].filter(Boolean);
  }
  // Les deux filtres à liste à cases (js/components/filter-combo.js : recherche dans la liste, clavier, valeurs épinglées).
  const COMBOS = {
    'filter-programme': { fields: ['Programme', 'Programme_Axe_InnovationS'], placeholder: 'Tous les programmes', summaryLabel: 'programmes sélectionnés' },
    'filter-instance': { fields: ['Instance_ratachee', 'Instance', 'Instances'], placeholder: 'Toutes les instances', summaryLabel: 'instances sélectionnées', pinned: pinnedInstanceOptions },
    // Bailleur : les deux cochés d'origine (champ au repos, comme un filtre vide) ; tout recocher ou tout décocher revient à ce défaut (rien d'enregistré).
    'filter-bailleur': {
      placeholder: 'Tous les bailleurs', summaryLabel: 'bailleurs sélectionnés',
      options: bailleurChoices, getSelected: bailleurSelected, neutral: () => bailleurFilter() === null,
      normalize: next => (next.length === 0 || bailleurChoices().every(value => next.includes(value)) ? [] : next)
    }
  };
  const combos = {};
  function setupMultiCombo(id) {
    const config = COMBOS[id];
    if (!config || combos[id]) return;
    combos[id] = FilterCombo.attach({
      id, placeholder: config.placeholder, summaryLabel: config.summaryLabel, pinned: config.pinned, eager: true, neutral: config.neutral,
      options: config.options || (() => options(config.fields)),
      getSelected: config.getSelected || (() => multiComboValues(id)),
      setSelected: next => {
        document.getElementById(id).dataset.selectedValues = encodeColumnList(config.normalize ? config.normalize(next) : next);
        render();
        saveUserPreferences();
      }
    });
  }
  function renderFilters() {
    Object.keys(COMBOS).forEach(setupMultiCombo); // idempotent : branche les champs au premier appel
    Object.values(combos).forEach(combo => combo.sync());
  }
  // Le tableau ne reste jamais vide ni périmé en silence : si le dessin échoue, l'erreur est dite avec un bouton « Réessayer » (zéro impasse).
  let lastRender = null; // ce que le dernier dessin a montré (comptes par colonne, filtres) : lu par le contrôle du diagnostic d'accès
  function render() {
    const board = document.getElementById('projects-kanban'); if (!board) return;
    try { renderBoard(board); }
    catch (err) {
      console.error('Kanban : dessin impossible :', err);
      board.classList.remove('has-lane');
      board.innerHTML = `<div class="kanban-error" role="alert"><span><strong>Le Kanban n'a pas pu s'afficher.</strong> ${escape(text(err && err.message).slice(0, 160))}</span><button type="button" class="kanban-lane-btn" data-kanban-retry>Réessayer</button></div>`;
      board.querySelector('[data-kanban-retry]').addEventListener('click', () => render());
    }
  }
  // Carte d'un projet : si ses valeurs la font échouer, une carte minimale prend sa place (le projet reste cliquable) au lieu de retirer TOUS les autres cartes du tableau.
  function safeText(value) { try { return text(value); } catch (err) { return ''; } }
  function safeCard(project, info) {
    try { return card(project, info); }
    catch (err) {
      console.warn('Kanban : carte illisible pour le projet', project && project.id, err);
      const name = safeText(project && project.Acronyme).trim() || safeText(project && project.Projet).trim() || `Projet ${safeText(project && project.id)}`;
      return `<button type="button" class="project-card" data-project-id="${escape(safeText(project && project.id))}"><span class="project-acronym">${escape(name)}</span><span class="project-substatus is-unclassified"><strong>Raison :</strong> Carte illisible, ouvrir la fiche</span></button>`;
    }
  }
  function renderBoard(board) {
    const projects = filteredProjects();
    const filtering = hasActiveFilter();
    // Bandeau : « Réinitialiser » (icône) n'apparaît que lorsqu'un filtre est actif, la recherche saisie se surligne comme les listes cochées.
    const resetButton = document.getElementById('clear-filters');
    if (resetButton) resetButton.hidden = !filtering;
    const searchInput = document.getElementById('filter-search');
    if (searchInput) searchInput.classList.toggle('is-active', !!text(searchInput.value).trim());
    const visibleColumns = COLUMNS.filter(column => !columnState[column.key].hidden);
    // Une seule classification par projet (avant : une par colonne affichée) : chaque projet filtré tombe dans exactement une colonne ou dans la colonne « À classer ».
    const cardsByColumn = new Map(COLUMNS.concat([LANE]).map(column => [column.key, []]));
    const ctx = classifyContext();
    const results = new Map();
    projects.forEach(p => { const result = safeClassify(p, ctx); results.set(p, result); cardsByColumn.get(result.column).push(p); });
    const columnHtml = column => {
      const cards = cardsByColumn.get(column.key);
      const state = columnState[column.key];
      const collapsedCls = state.collapsed ? ' is-collapsed' : '';
      return `<section class="kanban-column${collapsedCls}" style="--column-accent:${column.color}" aria-labelledby="kanban-${normalized(column.key)}"><header class="kanban-column-header"><h3 id="kanban-${normalized(column.key)}" title="${escape(column.label)}">${column.label}</h3><div class="kanban-column-actions"><span class="kanban-count">${cards.length}</span><button type="button" class="kanban-icon-btn" data-toggle-collapse="${escape(column.key)}" aria-expanded="${!state.collapsed}" aria-label="${state.collapsed ? 'Déplier' : 'Replier'} la colonne ${escape(column.label)}">${ICON_CHEVRON}</button><button type="button" class="kanban-icon-btn" data-hide-column="${escape(column.key)}" aria-label="Masquer la colonne ${escape(column.label)}">${ICON_EYE_OFF}</button></div></header><div class="kanban-cards">${cards.length ? cards.map(p => safeCard(p, results.get(p))).join('') : `<p class="kanban-empty">${filtering ? 'Aucun projet pour ces filtres' : 'Aucun projet'}</p>`}</div></section>`;
    };
    // « À classer » est la PREMIÈRE colonne, à gauche, comme un backlog (Antoine, 08/12/2026) ; absente quand elle est vide. `has-lane` règle la grille (six colonnes côte à côte, « À classer » en tête).
    const laneCards = cardsByColumn.get(UNCLASSIFIED);
    board.classList.toggle('has-lane', laneCards.length > 0);
    const view = board.closest('#view-projects'); if (view) view.classList.toggle('kanban-wide', laneCards.length > 0); // six colonnes : la page prend toute la largeur de l'écran (kanban.css)
    board.innerHTML = laneHtml(laneCards, results) + visibleColumns.map(columnHtml).join('');
    board.querySelectorAll('[data-project-id]').forEach(cardEl => cardEl.addEventListener('click', () => {
      const project = getProjects().find(item => String(item.id) === String(cardEl.dataset.projectId));
      if (project && window.ProjectModal?.open) window.ProjectModal.open(project);
      else if (window.openProject) window.openProject(cardEl.dataset.projectId);
      else if (typeof viewProject === 'function') viewProject(Number(cardEl.dataset.projectId));
    }));
    board.querySelectorAll('[data-toggle-collapse]').forEach(btn => btn.addEventListener('click', () => {
      const state = columnState[btn.dataset.toggleCollapse];
      if (state) state.collapsed = !state.collapsed;
      render();
      saveUserPreferences();
    }));
    board.querySelectorAll('[data-hide-column]').forEach(btn => btn.addEventListener('click', () => {
      const state = columnState[btn.dataset.hideColumn];
      if (state) state.hidden = true;
      render();
      saveUserPreferences();
    }));
    board.querySelectorAll('[data-lane-formula]').forEach(btn => btn.addEventListener('click', openFormulaDialog));
    board.querySelectorAll('[data-lane-access]').forEach(btn => btn.addEventListener('click', () => { if (window.CoreAccess && CoreAccess.openPanel) CoreAccess.openPanel({ tab: 'access' }); }));
    lastRender = { rows: getProjects().length, shown: projects.length, filtering, cardsByColumn: new Map(Array.from(cardsByColumn, ([key, list]) => [key, list.length])), unreadable: Array.from(board.querySelectorAll('.project-card')).filter(el => /Carte illisible/.test(el.textContent)).length };
    renderHiddenColumns();
  }
  // La colonne « À classer » (vide : rien à l'écran), la première à gauche. Sous son titre : les causes en puces (un chiffre + 2 à 3 mots), puis ce qui les règle : la formule
  // à coller dans Grist (statut en erreur, vide ou colonne absente) ou le diagnostic d'accès (statut masqué). Un statut inconnu se règle sur la carte : un clic ouvre le projet.
  function laneHtml(cards, results) {
    if (!cards.length) return '';
    const summary = KS.summary(cards.map(p => results.get(p)));
    const state = columnState[UNCLASSIFIED];
    const chips = summary.causes.map(item => `<span class="kanban-cause">${item.count} ${escape(item.label)}</span>`).join('');
    const formula = summary.causes.some(item => item.fixedByFormula) ? '<button type="button" class="kanban-lane-btn" data-lane-formula>Formule Grist</button>' : '';
    const access = summary.causes.some(item => item.cause === 'hidden') ? '<button type="button" class="kanban-lane-btn" data-lane-access>Droits d\'accès</button>' : '';
    return `<section class="kanban-column kanban-lane${state.collapsed ? ' is-collapsed' : ''}" style="--column-accent:${LANE.color}" aria-labelledby="kanban-${normalized(UNCLASSIFIED)}"><header class="kanban-column-header"><h3 id="kanban-${normalized(UNCLASSIFIED)}" title="${escape(LANE.label)}">${LANE.label}</h3><div class="kanban-column-actions"><span class="kanban-count">${cards.length}</span><button type="button" class="kanban-icon-btn" data-toggle-collapse="${escape(UNCLASSIFIED)}" aria-expanded="${!state.collapsed}" aria-label="${state.collapsed ? 'Déplier' : 'Replier'} la colonne ${escape(LANE.label)}">${ICON_CHEVRON}</button></div></header><div class="kanban-lane-info"><span class="kanban-causes">${chips}</span>${formula || access ? `<span class="kanban-lane-actions">${formula}${access}</span>` : ''}</div><div class="kanban-cards">${cards.map(p => safeCard(p, results.get(p))).join('')}</div></section>`;
  }
  // Fenêtre « Formule Statut_Macro » : la formule à coller dans Grist (Projets > Statut_Macro), prête à copier. Rien n'est écrit dans Grist par le widget : une colonne
  // formule ne s'écrit pas, et la changer est une décision d'Antoine.
  function openFormulaDialog() {
    const old = document.getElementById('cp-macro-formula-modal');
    if (old) old.remove();
    const modal = document.createElement('div');
    modal.id = 'cp-macro-formula-modal';
    modal.className = 'cp-modal cp-person-modal cp-macro-formula-modal';
    modal.innerHTML = '<div class="cp-box" role="dialog" aria-modal="true" aria-labelledby="cp-macro-title">' +
      '<div class="cp-head"><h2 id="cp-macro-title">Formule Statut_Macro</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>' +
      '<div class="cp-body"><p class="cp-macro-line">Dans Grist, table Projets, colonne Statut_Macro : collez cette formule.</p>' +
      `<textarea class="cp-macro-code" readonly rows="8" spellcheck="false" aria-label="Formule Statut_Macro">${escape(KS.MACRO_FORMULA)}</textarea>` +
      '<p class="cp-macro-line is-muted">Sans la table Notifications, les colonnes Instruction et Notifications restent vides.</p></div>' +
      '<div class="cp-actions"><span class="cp-macro-status" role="status"></span><button type="button" data-cp-save class="cp-macro-copy">Copier la formule</button></div></div>';
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector('[data-cp-close]').addEventListener('click', close);
    modal.addEventListener('mousedown', event => { if (event.target === modal) close(); });
    const area = modal.querySelector('.cp-macro-code'), status = modal.querySelector('.cp-macro-status');
    const done = ok => { status.textContent = ok ? 'Copiée : collez-la dans Grist.' : 'Copie impossible : la formule est sélectionnée, faites Ctrl+C.'; };
    modal.querySelector('.cp-macro-copy').addEventListener('click', () => {
      area.focus(); area.select();
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(area.value).then(() => done(true), () => { let ok = false; try { ok = document.execCommand('copy'); } catch (err) { ok = false; } done(ok); });
        else { let ok = false; try { ok = document.execCommand('copy'); } catch (err) { ok = false; } done(ok); }
      } catch (err) { done(false); }
    });
    modal.querySelector('.cp-macro-copy').focus();
  }
  function renderHiddenColumns() {
    const container = document.getElementById('kanban-hidden-columns'); if (!container) return;
    const hiddenColumns = COLUMNS.filter(column => columnState[column.key].hidden);
    const countOf = column => (lastRender && lastRender.cardsByColumn.get(column.key)) || 0;  // les projets d'une colonne masquée ne sont pas à l'écran : le nombre le dit
    container.hidden = hiddenColumns.length === 0;
    container.innerHTML = hiddenColumns.length
      ? `<span class="kanban-hidden-label">Masquées :</span>${hiddenColumns.map(column => `<button type="button" class="kanban-restore-chip" data-restore-column="${escape(column.key)}" aria-label="Afficher la colonne ${escape(column.label)} et ses ${countOf(column)} projet${countOf(column) > 1 ? 's' : ''}">${ICON_EYE}<span>${escape(column.label)} (${countOf(column)})</span></button>`).join('')}`
      : '';
    container.querySelectorAll('[data-restore-column]').forEach(btn => btn.addEventListener('click', () => {
      const state = columnState[btn.dataset.restoreColumn];
      if (state) state.hidden = false;
      render();
      saveUserPreferences();
    }));
  }
  function applyStoredFilters(row) {
    // Ne pose que dataset.selectedValues : le résumé affiché dans le champ
    // (input.value) est recalculé par le renderFilters() qui suit cet appel
    // (window.renderProjectsKanban), pas besoin de le dupliquer ici.
    const programmeInput = document.getElementById('filter-programme');
    if (programmeInput && row.Filtre_programme) programmeInput.dataset.selectedValues = encodeColumnList(decodeColumnList(row.Filtre_programme));
    const instanceInput = document.getElementById('filter-instance');
    if (instanceInput && row.Filtre_instance) instanceInput.dataset.selectedValues = encodeColumnList(decodeColumnList(row.Filtre_instance));
    const bailleurInput = document.getElementById('filter-bailleur');
    if (bailleurInput && row.Filtre_bailleur) bailleurInput.dataset.selectedValues = encodeColumnList(decodeColumnList(row.Filtre_bailleur));
    const search = document.getElementById('filter-search');
    if (search && row.Filtre_recherche) search.value = row.Filtre_recherche;
  }
  // Colonne du filtre Bailleur : créée au mieux (au premier chargement qui la manque). Sans droit de structure, le filtre fonctionne mais n'est pas retenu.
  async function ensureBailleurPref() {
    try { await CoreGrist.ensureColumns(PREFS_TABLE, [BAILLEUR_PREF]); bailleurPrefKnown = true; }
    catch (err) {
      const known = CoreGrist.knownColumns ? CoreGrist.knownColumns(PREFS_TABLE) : null;
      bailleurPrefKnown = !!(known && known.has(BAILLEUR_PREF.id));
      console.warn('Colonne du filtre Bailleur non créée (le filtre ne sera pas retenu) :', err.message);
    }
  }
  async function loadUserPreferences() {
    if (!window.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureTable(PREFS_TABLE, PREFS_COLUMNS);
      await ensureBailleurPref();
      const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true }); // lecture partagée au démarrage (js/app.js)
      const cachedId = getCachedPrefsRowId();
      const row = cachedId != null ? rows.find(r => r.id === cachedId) : null;
      if (!row) {
        // Première utilisation dans ce navigateur (ou cache perdu) : nouvelle
        // ligne, dont Grist remplit lui-même Email_utilisateur (formule
        // déclenchée). Rien à appliquer : les valeurs par défaut restent en place.
        const result = await CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', PREFS_TABLE, null, {}]]);
        CoreGrist.invalidateTable(PREFS_TABLE); // la ligne vient d'être ajoutée : la prochaine lecture partagée doit la contenir
        prefsRowId = CoreUtils.extractAddedRecordId(result);
        setCachedPrefsRowId(prefsRowId);
        return;
      }
      prefsRowId = row.id;
      // Une ligne trouvée mais jamais encore sauvegardée (créée par un précédent
      // chargement, fermée avant tout changement) a ses champs vides : les
      // laisser tels quels plutôt que d'écraser les valeurs par défaut
      // (ex. "Projet en cours" repliée) avec un "rien n'est replié/masqué" non
      // voulu par l'utilisateur.
      const hasSavedPreferences = !!(text(row.Kanban_colonnes_repliees) || text(row.Kanban_colonnes_masquees) ||
        text(row.Filtre_programme) || text(row.Filtre_instance) || text(row.Filtre_bailleur) || text(row.Filtre_recherche));
      if (!hasSavedPreferences) return;
      COLUMNS.forEach(c => { columnState[c.key].collapsed = false; columnState[c.key].hidden = false; });
      decodeColumnList(row.Kanban_colonnes_repliees).forEach(key => { if (columnState[key]) columnState[key].collapsed = true; });
      decodeColumnList(row.Kanban_colonnes_masquees).forEach(key => { if (columnState[key]) columnState[key].hidden = true; });
      applyStoredFilters(row);
    } catch (err) {
      console.warn('Chargement des préférences utilisateur a échoué :', err.message);
    }
  }
  async function saveUserPreferences() {
    saveUserPreferencesSoon.cancel();
    if (!prefsRowId || !window.CoreGrist?.gristInstance) return;
    const fields = {
      Kanban_colonnes_repliees: encodeColumnList(COLUMNS.filter(c => columnState[c.key].collapsed).map(c => c.key)),
      Kanban_colonnes_masquees: encodeColumnList(COLUMNS.filter(c => columnState[c.key].hidden).map(c => c.key)),
      Filtre_programme: encodeColumnList(multiComboValues('filter-programme')),
      Filtre_instance: encodeColumnList(multiComboValues('filter-instance')),
      Filtre_recherche: document.getElementById('filter-search')?.value || ''
    };
    if (bailleurPrefKnown) fields.Filtre_bailleur = encodeColumnList(multiComboValues('filter-bailleur')); // jamais écrite avant que Grist connaisse la colonne : un champ inconnu ferait rejeter toute l'écriture
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, fields]]);
    } catch (err) {
      console.warn('Enregistrement des préférences utilisateur a échoué :', err.message);
    }
  }
  // Frappe dans la recherche : écriture différée (une seule, après la dernière lettre) plutôt qu'à chaque touche.
  const saveUserPreferencesSoon = CoreUtils.debounce(() => saveUserPreferences(), 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveUserPreferencesSoon.flush(); }); // page masquée : on n'attend plus
  // Type de la ligne à côté du nom (Prolongation, Réattribution, Initiale, À qualifier…) : js/core/project-type.js. Sans ce module (page chargée seule), rien.
  function typeTag(project) { return window.CoreProjectType ? CoreProjectType.tagHtml(project) : ''; }
  function matchesType(project, search) { return !!window.CoreProjectType && CoreProjectType.matches(project, search) && !!CoreProjectType.fold(search); }
  function card(project, info) {
    const holderValue = field(project, ['Porteur_1', 'Porteur', 'porteur_1']);
    const accompanistValue = field(project, ['Accompagnateur']);
    const programmeValue = field(project, ['Programme', 'Programme_Axe_InnovationS']);
    const holder = personLabel(holderValue) || 'Porteur non renseigné';
    const accompanist = personLabel(accompanistValue) || 'Accompagnateur non renseigné';
    const programme = programmeLabel(programmeValue);
    const tip = tips => tips.length ? ` title="${escape(tips.join('\n'))}"` : '';
    const holderTip = tip(refTips(holderValue, 'Annuaire', 'Personne'));
    const accompanistTip = tip(refTips(accompanistValue, 'Annuaire', 'Personne'));
    const programmeTip = tip(refTips(programmeValue, 'Programmes', 'Programme'));
    const substatus = valueLabel(field(project, ['Statut_operationnel_projet', 'Conventions_statut', 'Statut_Financier'])) || 'Statut macro non renseigné';
    const convention = !!project.Convention_de_reversement || !!project.Convention_de_reversement_le_cas_echeant;
    // « À classer » : la raison prend la place de la ligne « Statut macro » (même hauteur de carte) ; le statut d'origine reste dans l'infobulle.
    const unclassified = info && info.column === UNCLASSIFIED;
    const statusLine = unclassified
      ? `<span class="project-substatus is-unclassified" title="${escape((info.detail || info.reason) + (substatus ? ' — statut : ' + substatus : ''))}"><strong>Raison :</strong> ${escape(info.reason)}</span>`
      : `<span class="project-substatus"><strong>Statut macro :</strong> ${escape(substatus)}</span>`;
    return `<button type="button" class="project-card" data-project-id="${escape(project.id)}"><span class="project-acronym">${escape(CoreUtils.trimmed(project.Acronyme) || 'Sans acronyme')}${typeTag(project)}</span>${programme ? `<span class="programme-badge"${programmeTip || tip([programme])}>${escape(programme)}</span>` : ''}<span class="project-holder"${holderTip}><strong>Porteur :</strong> ${escape(holder)}</span><span class="project-holder"${accompanistTip}><strong>Accompagnateur :</strong> ${escape(accompanist)}</span>${statusLine}${convention ? '<span class="convention-badge">Convention</span>' : ''}</button>`;
  }
  // Diagnostic d'accès (Alt+Maj+D, onglet Accès) : projets que les cinq colonnes n'accueillent pas et que la colonne « À classer » a recueillis. Sans Statut_Macro (colonne
  // masquée par une règle d'accès par colonne, renommée, ou formule en erreur) ou avec un statut inconnu, le projet reste visible, avec sa raison.
  // Contrôle à la demande, sans appel Grist.
  // Mesure en lecture seule (15/12/2026, « des projets n'apparaissent pas dans le Kanban ») : ce que le widget a lu dans Projets et ce que le tableau montre. Ne signale (⚠) que ce que l'utilisateur
  // ne voit pas d'un coup d'œil : des projets dans une colonne MASQUÉE (les colonnes repliées et les filtres ont leur compteur et leur bouton « Réinitialiser » à l'écran) ou une carte illisible.
  function displayCheck() {
    if (!lastRender) return [];
    const hidden = COLUMNS.filter(column => columnState[column.key].hidden).map(column => ({ label: column.label, n: lastRender.cardsByColumn.get(column.key) || 0 })).filter(item => item.n);
    const hiddenCount = hidden.reduce((sum, item) => sum + item.n, 0);
    if (!hiddenCount && !lastRender.unreadable) return [];
    const why = [`Le widget a lu ${lastRender.rows} ligne${lastRender.rows > 1 ? 's' : ''} de Projets (celles que votre compte a le droit de lire : une règle d'accès par ligne en cache d'autres, qu'il ne peut ni voir ni compter ; comparer avec le nombre de lignes de la table Projets dans Grist).`];
    if (hiddenCount) why.push(`${hiddenCount} projet${hiddenCount > 1 ? 's' : ''} dans des colonnes masquées : ${hidden.map(item => `${item.label} (${item.n})`).join(', ')}. Les afficher avec les boutons « Masquées » sous la barre du Kanban.`);
    if (lastRender.unreadable) why.push(`${lastRender.unreadable} carte${lastRender.unreadable > 1 ? 's' : ''} illisible${lastRender.unreadable > 1 ? 's' : ''} (valeurs inattendues dans la ligne) : ouvrir la fiche du projet pour la corriger.`);
    return [{
      table: 'Projets', level: 'warn',
      headline: `Kanban : ${hiddenCount ? `${hiddenCount} projet${hiddenCount > 1 ? 's' : ''} dans des colonnes masquées` : 'cartes illisibles'}, sur ${lastRender.rows} lignes de Projets`,
      effect: ['Ces projets existent mais ne sont pas affichés tant que leur colonne est masquée.'],
      detail: why.join('\n')
    }];
  }
  function accessCheck() {
    return classementCheck().concat(displayCheck());
  }
  function classementCheck() {
    const A = window.CoreAccess;
    const projects = getProjects();
    const ctx = classifyContext();
    const lost = projects.map(project => safeClassify(project, ctx)).filter(result => result.column === UNCLASSIFIED);
    if (!lost.length) return [];
    const state = A.readState('Projets');
    const received = state ? state.columns : [];
    const noColumn = received.length && !received.includes('Statut_Macro') && !received.includes('Statut');
    const counts = KS.summary(lost);
    const unknownList = counts.statuses.slice(0, 6).map(([value, n]) => `« ${value} » (${n})`).join(', ');
    const has = cause => counts.causes.find(item => item.cause === cause);
    const why = [];
    if (noColumn) why.push('La colonne Statut_Macro n\'arrive pas au widget : cachée à votre compte par une règle d\'accès par colonne sur Projets, ou renommée. Sans elle aucun projet ne peut être classé.');
    if (has('notifications') && !noColumn) why.push(`${has('notifications').count} projet${has('notifications').count > 1 ? 's' : ''} : la formule Statut_Macro lit la table Notifications, qui n'existe plus. Remplacer la formule (bouton « Formule Grist » de la colonne « À classer »).`);
    if (has('error') && !noColumn) why.push(`${has('error').count} projet${has('error').count > 1 ? 's' : ''} : la formule Statut_Macro renvoie une erreur. La corriger dans Grist (bouton « Formule Grist » de la colonne « À classer »).`);
    if (has('empty') && !noColumn) why.push(`${has('empty').count} projet${has('empty').count > 1 ? 's' : ''} sans Statut_Macro (cellule vide) : les remplir dans Grist, ou vérifier que la colonne n'est pas cachée à votre compte pour certaines lignes (règle d'accès par ligne et colonne).`);
    if (has('hidden') && !noColumn) why.push(`${has('hidden').count} projet${has('hidden').count > 1 ? 's' : ''} : la cellule Statut_Macro est masquée à votre compte par une règle d'accès.`);
    if (unknownList) why.push(`Statut_Macro non reconnu par le widget : ${unknownList}. Libellés attendus : voir docs/grist_structure.`);
    return [{
      table: 'Projets', level: noColumn ? 'denied' : 'warn',
      headline: `Kanban : ${lost.length} projet${lost.length > 1 ? 's' : ''} sur ${projects.length} dans « À classer »`,
      effect: ['Ces projets restent visibles dans la colonne « À classer » du Kanban, avec la raison sur leur carte.'],
      detail: why.join('\n')
    }];
  }

  function init() {
    if (window.CoreAccess && typeof CoreAccess.addCheck === 'function') CoreAccess.addCheck('Kanban', accessCheck);
    renderFilters();
    render();
    document.getElementById('filter-search')?.addEventListener('input', () => { render(); saveUserPreferencesSoon(); });
    document.getElementById('clear-filters')?.addEventListener('click', () => {
      ['filter-programme', 'filter-instance', 'filter-bailleur'].forEach(id => {
        const input = document.getElementById(id);
        if (input) { input.value = ''; input.dataset.selectedValues = ''; }
      });
      Object.values(combos).forEach(combo => combo.reset());
      const search = document.getElementById('filter-search');
      if (search) search.value = '';
      renderFilters();
      render();
      saveUserPreferences();
    });
  }
  window.renderProjectsKanban = function (projects) { renderFilters(); render(); };
  window.loadKanbanUserPreferences = loadUserPreferences;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
