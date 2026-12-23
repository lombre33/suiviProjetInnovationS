/* Création de projet — composant modal fonctionnel. */
(function (global) {
  'use strict';

  const text = v => v == null ? '' : String(v);
  const rows = name => tables()?.getTable(name) || [];
  const tables = () => global.CoreState && typeof global.CoreState.getTable === 'function'
    ? { getTable: name => global.CoreState.getTable(name) }
    : global.CoreGrist?.tables;
  const esc = v => global.CoreUtils.escapeHtml(v);
  // Bulle d'aide Grist (description de colonne) accolée au libellé d'un champ —
  // toujours la table Projets ici, seule table que cette modale écrit ; aucune
  // icône si la colonne n'a pas de description (cf. js/components/help-tooltip.js).
  // Les colonnes des OPE 2 à 4 (Ligne_OPE_2…) n'ont pas de description propre à lire : celle de la colonne de l'OPE 1 leur sert.
  const withHelp = (labelEl, colId, fallback) => global.HelpTooltip?.attach(labelEl, 'Projets', global.CoreOpes.baseColumn(colId), fallback);
  const label = (r, fields) => fields.map(k => r?.[k]).find(v => v != null && v !== '') || '';
  const personLabel = r => label(r, ['nom_et_Prenom', 'Prenom', 'NOM']);
  // Numéro de la ligne OPE ; « N° à venir · structure » tant qu'elle n'en a pas (cf. CoreUtils.opeLabel).
  const opeLabel = r => global.CoreUtils.opeLabel(r);
  const normaliseBudgetValue = value => value === '' || value == null || !Number.isFinite(Number(value)) ? 0 : Number(value);

  // Champs du prévisionnel budgétaire : type="text" plutôt que type="number" pour
  // ne plus avoir de flèches +/- natives (dont le retrait CSS seul, via
  // -webkit-appearance, laisse en pratique tous les caractères tapables), et pour
  // filtrer nous-mêmes la saisie à chaque frappe/collage : uniquement des chiffres
  // et un seul point décimal, jamais de lettre ("e" d'une notation scientifique
  // compris) ni de signe.
  function sanitizeNumericInput(input) {
    const cleaned = input.value.replace(/[^\d.]/g, '');
    const firstDot = cleaned.indexOf('.');
    input.value = firstDot === -1 ? cleaned : cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
  }

  // Onglets de la modale — regroupent les ~30 champs par thème plutôt qu'un long
  // formulaire à plat (cf. maquette Option A). Chaque panneau reste un simple
  // conteneur DOM : refField()/multiRefField()/field() sont inchangés, seul le
  // parent auquel ils sont rattachés change.
  const TABS = [
    { key: 'general', label: 'Général' },
    { key: 'porteurs', label: 'Porteurs' },
    { key: 'dates', label: 'Instance et dates' },
    { key: 'budget', label: 'Budget et OPE' },
    { key: 'conventions', label: 'Convention' },
    // 17/12/2026 (Antoine : « un onglet dédié réattribution/prolongation dans la modale projet ») : le projet parent et la famille du projet (ses prolongations, réattributions, arrêts), en dernier.
    { key: 'suites', label: 'Réattribution / Prolongation' }
  ];

  const TYPE_OPTIONS = [
    { value: 'Projet', label: 'Projet' },
    { value: 'Ingenierie_creation', label: 'Ingénierie création' },
    { value: 'Ingenierie_renouvellement', label: 'Ingénierie renouvellement' },
    { value: 'reattribution', label: 'Réattribution' },
    { value: 'prolongation', label: 'Prolongation' },
    { value: 'myphd+', label: 'MyPhD+' },
    { value: 'Arret', label: 'Arrêt' }
  ];
  // Les puces du « Type de projet » : la liste ci-dessus, complétée par les valeurs que le Choice de Grist porte en plus (Antoine ajoute les siennes : « Arret » le 15/12/2026). Si Grist écrit la valeur
  // autrement que la liste (« Arrêt » avec l'accent), c'est SA graphie qui est écrite : une valeur hors du Choice serait refusée ou affichée en erreur par Grist.
  const PARENT_COLUMN = 'Projet_Parent_le_cas_echeant_';
  function typeOptions() {
    let real = [];
    try { real = (global.CoreGrist && typeof global.CoreGrist.columnChoices === 'function' ? global.CoreGrist.columnChoices('Projets', 'Type_projet') : []) || []; } catch (e) { real = []; }
    const PT = global.CoreProjectType, same = (a, b) => PT.fold(a) === PT.fold(b);
    const known = TYPE_OPTIONS.map(option => {
      const stored = real.find(choice => same(choice, option.value));
      return stored && stored !== option.value ? { value: stored, label: option.label } : option;
    });
    const extra = real.filter(choice => choice && !known.some(option => same(option.value, choice))).map(choice => ({ value: choice, label: PT.label(choice) || choice }));
    return known.concat(extra);
  }

  const ICON_CHEVRON = '<svg class="cp-ope-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
  const ICON_TRASH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v6M14 11v6"></path></svg>';
  // Intitulés par défaut des trois lignes de l'OPE 1 (colonnes Details_depense_s_*, modifiables) : jamais écrits pour les OPE 2 à 4.
  const DEFAULT_DETAIL_LABELS = { F: 'Depenses de fonctionnement', I: 'Dépenses d\'investissement', P: 'Depenses de personnel' };
  const eur = value => global.CoreUtils.formatCurrency(value);
  const fmtNumber = value => Number(value).toLocaleString('fr-FR');

  const OPE_OPTIONS = [
    { value: '', label: 'Aucune' },
    { value: 'Creation de ligne', label: 'Création de ligne' },
    { value: 'Prolongation de ligne', label: 'Prolongation' },
    { value: 're-Abondement de ligne', label: 'Ré-abondement' },
    { value: 'à determiner', label: 'À déterminer' }
  ];

  // Porteurs 1 à 3 : leur email est obligatoire (demande d'Antoine du 03/12/2026). C'est une donnée de la fiche Annuaire, pas du projet : la modale la lit dans
  // CoreState, bloque la création tant qu'il manque et propose « Compléter » (la fiche de la personne s'ouvre, email exigé). VP porteur et Accompagnateur ne sont pas des porteurs.
  const PORTEUR_EMAIL_KEYS = ['Porteur_1', 'Porteur_2', 'Porteur_3'];

  // L'email n'est exigé par la fiche de la personne que depuis un champ porteur ET quand le projet est en CRÉATION : en modification rien ne bloque (règle d'Antoine, 07/12/2026),
  // la pastille « Email manquant » suffit. `input` : le champ porteur (sert à retrouver la modale projet et son mode).
  function porteurEmailRequired(key, input) {
    const host = input && input.closest ? input.closest('#cp-project-modal') : null;
    return PORTEUR_EMAIL_KEYS.includes(key) && (!host || (host.dataset.mode || 'create') === 'create');
  }

  // Fiche Annuaire de la personne retenue dans `ref` quand elle n'a pas d'email (vide ou espaces seuls), sinon null. Aucune personne retenue, ou fiche illisible
  // pour cet utilisateur (on ne peut pas savoir) : null, jamais un blocage sur une information que la modale n'a pas.
  function personWithoutEmail(ref) {
    const id = ref && ref.input && ref.input.dataset.id;
    if (!id) return null;
    const person = rows('Annuaire').find(r => String(r.id) === String(id));
    return person && !text(person.Email).trim() ? person : null;
  }

  // Structure du porteur 1 de la modale qui contient `fromInput` (Annuaire.Poste2 → Postes2.Structure2), id de Structures ou 0 :
  // proposée comme lieu d'installation d'une ligne OPE créée sans numéro (demande d'Antoine du 24/11/2026).
  function porteur1StructureId(fromInput) {
    const refId = value => {
      const raw = Array.isArray(value) ? value.find(item => item !== 'L') : (value && typeof value === 'object' ? value.id : value);
      const id = Number(raw);
      return Number.isFinite(id) && id > 0 ? id : 0;
    };
    const porteurId = refId(fromInput.closest('#cp-project-modal')?.querySelector('input[data-ref="Porteur_1"]')?.dataset.id);
    const person = porteurId ? rows('Annuaire').find(r => Number(r.id) === porteurId) : null;
    const poste = person ? rows('Postes2').find(r => Number(r.id) === refId(person.Poste2)) : null;
    const structureId = poste ? refId(poste.Structure2) : 0;
    return structureId && rows('Structures').some(r => Number(r.id) === structureId) ? structureId : 0;
  }

  const opeActionLabel = value => (OPE_OPTIONS.find(o => o.value === value) || { label: text(value) }).label;

  function refField(parent, key, table, display, required = false) {
    const isPerson = table === 'Annuaire';
    const wrap = document.createElement('div');
    wrap.className = 'cp-field cp-ref' + (isPerson ? ' cp-ref-person' : '');
    // .cp-ref-list reste imbriquée dans .cp-ref-control (pas un simple sibling du wrap) :
    // input.parentElement.querySelector('.cp-ref-list') est le patron utilisé ailleurs
    // (ensureCreateAction() dans person-modal.js, pickRef() dans les tests) pour
    // retrouver la liste depuis l'input — la casser forcerait à toucher ces deux autres
    // endroits pour un simple changement de structure interne à refField().
    const control = `<div class="cp-ref-control"><input autocomplete="off" data-ref="${key}" placeholder="Rechercher…"><button type="button" class="cp-ref-clear" aria-label="Retirer la valeur" tabindex="-1">×</button><div class="cp-ref-list cp-hidden"></div></div>`;
    wrap.innerHTML = isPerson
      ? `<label>${esc(display.label)}${required ? ' *' : ''}</label><span class="cp-ref-avatar" aria-hidden="true"></span>${control}`
      : `<label>${esc(display.label)}${required ? ' *' : ''}</label>${control}`;
    // Ligne OPE : le type de la ligne (RH / Projet / Reversement, js/core/ope-type.js) s'affiche en icône, à gauche du numéro retenu.
    const typeSlot = table === 'Lignes_OPE' ? wrap.querySelector('.cp-ref-control').insertAdjacentElement('afterbegin', Object.assign(document.createElement('span'), { className: 'cp-ref-ty' })) : null;
    const input = wrap.querySelector('input'), list = wrap.querySelector('.cp-ref-list'), avatar = wrap.querySelector('.cp-ref-avatar'), clearBtn = wrap.querySelector('.cp-ref-clear');
    if (typeSlot) typeSlot.onclick = () => input.click(); // l'icône ne bloque pas le clic : il ouvre la fiche de la ligne OPE comme sur le numéro
    const all = () => (table === '__choice__' ? [] : (typeof display.exclude === 'function' ? rows(table).filter(r => !display.exclude(r)) : rows(table)));
    const displayValue = r => text(display.format ? display.format(r) : label(r, display.fields));
    const initials = str => (str || '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    // Bascule l'affichage "bulle" (fond teinté + croix de suppression au survol) dès
    // qu'une valeur est retenue, pour tous les champs référence — avant ça, retirer une
    // valeur déjà choisie (un porteur par ex.) obligeait à effacer le texte affiché
    // caractère par caractère. _cpRefSync est appelé à chaque sélection/suppression
    // "commise" (clic sur une suggestion, croix de suppression, et par les modales de
    // création à la volée comme personne/ligne OPE une fois la nouvelle valeur poussée
    // dans input.value/dataset.id) — jamais pendant la simple frappe de recherche. Par
    // défaut il ne fait que rafraîchir la bulle, mais project-modal.js le surcharge pour
    // le champ Ligne_OPE afin de recalculer aussi "Installée chez (rapporté)".
    // Valeur retenue mais illisible pour cet utilisateur (cf. setRef) : pas d'initiales, et le drapeau tombe dès que la valeur change.
    const paintAvatar = () => {
      const idNum = Number(input.dataset.id);
      const hasValue = Number.isFinite(idNum) && idNum > 0;
      wrap.classList.toggle('cp-ref-has-value', hasValue);
      if (avatar) avatar.textContent = hasValue && !input.dataset.unreadable ? initials(input.value) : '';
      if (typeSlot) {
        const icon = hasValue && !input.dataset.unreadable && window.OpeType ? window.OpeType.iconFor({ id: idNum }) : '';
        typeSlot.innerHTML = icon;
        wrap.classList.toggle('cp-ref-typed', !!icon);
      }
    };
    const refreshAvatar = () => {
      if (input.dataset.unreadable) { delete input.dataset.unreadable; input.removeAttribute('title'); }
      paintAvatar();
    };
    input._cpRefSync = refreshAvatar;

    const render = (clearSelection = true) => {
      if (clearSelection) { input.dataset.id = ''; refreshAvatar(); }
      // Sélection conservée mais illisible (« Ligne OPE (id 17) non lisible ») : ce texte ne cherche rien, on propose toute la liste
      // (et surtout pas « + Créer … » avec ce libellé).
      const q = !clearSelection && input.dataset.unreadable ? '' : input.value.trim().toLowerCase();
      const matches = all().filter(r => displayValue(r).toLowerCase().includes(q)).slice(0, 30);
      list.innerHTML = matches.map(r => `<button type="button" data-id="${esc(r.id)}">${esc(displayValue(r))}</button>`).join('');
      if (!matches.length && q) {
        if (table === 'Annuaire' && typeof window.openCreatePersonModal === 'function') {
          list.innerHTML = '';
        } else if (table === 'Lignes_OPE' && typeof window.openCreateOpeModal === 'function') {
          list.innerHTML = `<button type="button" data-create-ope="${esc(input.value.trim())}">+ Créer la ligne OPE "${esc(input.value.trim())}"</button>`;
        }
      }
      // Ligne OPE sans numéro (Antoine, 12/11/2026) : même modale OPE, numéro laissé vide, on indique seulement où elle sera ouverte.
      // En tête de la liste (demande du 24/11/2026), pour la trouver sans la faire défiler ; Entrée ne la choisit jamais sans flèche.
      if (table === 'Lignes_OPE' && typeof window.openCreateOpeModal === 'function') {
        list.insertAdjacentHTML('afterbegin', '<button type="button" data-create-ope-tbd>+ Ligne OPE sans numéro (où elle sera ouverte)</button>');
      }
      // Champ personne : « + Créer une personne » est TOUJOURS la dernière entrée (composant commun PersonCreate), avec le nom déjà tapé comme point de départ.
      if (table === 'Annuaire' && window.PersonCreate && typeof window.openCreatePersonModal === 'function') {
        list.insertAdjacentHTML('beforeend', window.PersonCreate.entryHtml({ query: q ? input.value : '', cls: 'pc-create' }));
      }
      list.classList.toggle('cp-hidden', !list.innerHTML);
      list.querySelectorAll('button').forEach(b => b.onclick = () => {
        if (b.dataset.createOpeTbd !== undefined) {
          window.openCreateOpeModal('', input, { installeChez: porteur1StructureId(input) });
          return;
        }
        if (b.dataset.createPerson !== undefined) {
          list.classList.add('cp-hidden');
          window.PersonCreate.create({ query: b.dataset.createPerson, originInput: input, emailRequired: porteurEmailRequired(key, input) });
          return;
        }
        if (b.dataset.createOpe !== undefined) {
          window.openCreateOpeModal(b.dataset.createOpe, input);
          return;
        }
        input.value = b.textContent;
        input.dataset.id = b.dataset.id;
        input._cpRefSync();
        list.classList.add('cp-hidden');
      });
    };

    input.oninput = () => { input.dataset.id = ''; refreshAvatar(); render(); };
    input.onfocus = () => render(false);
    input.onclick = event => {
      // Ligne OPE déjà choisie : même modale OPE que sur la page Installation des fonds (numéro, installée chez), sans doublon.
      if (table === 'Lignes_OPE' && input.value.trim() && input.dataset.id && typeof window.openEditOpeModal === 'function') {
        const ligne = all().find(r => String(r.id) === String(input.dataset.id));
        if (ligne) {
          event.preventDefault();
          event.stopPropagation();
          list.classList.add('cp-hidden');
          // La fiche projet ouverte (enregistrée) : la modale OPE ne montre que la part de CE projet dans le tableau du budget saisi.
          const owner = input.closest('#cp-project-modal'), record = owner && owner._projectRecord;
          window.openEditOpeModal(ligne.id, saved => {
            input.value = displayValue(saved);
            input._cpRefSync();
          }, { projectId: record && record.id });
          return;
        }
      }
      if (table === 'Annuaire' && input.value.trim() && input.dataset.id && typeof window.openEditPersonModal === 'function') {
        const person = all().find(r => String(r.id) === String(input.dataset.id));
        if (person) {
          event.preventDefault();
          event.stopPropagation();
          list.classList.add('cp-hidden');
          window.openEditPersonModal(person, input, { emailRequired: porteurEmailRequired(key, input), focusEmail: PORTEUR_EMAIL_KEYS.includes(key) });
        }
      }
    };
    // Sans ce garde-fou, du texte tapé sans sélectionner de suggestion restait affiché
    // alors qu'aucun id n'était retenu (dataset.id vide) : le champ semblait renseigné
    // mais la valeur poussée dans Grist était vide. On aligne l'affichage sur ce qui
    // sera réellement enregistré : seul un objet existant, cliqué dans la liste, compte.
    input.onblur = () => setTimeout(() => {
      list.classList.add('cp-hidden');
      if (!input.dataset.id) input.value = '';
    }, 150);
    // mousedown (pas click) + preventDefault : évite que le blur de l'input (ci-dessus)
    // ne parte avant le clic sur la croix, ce qui ferait interférer son minuteur de
    // 150ms avec la suppression explicite demandée ici.
    clearBtn.onmousedown = event => {
      event.preventDefault();
      event.stopPropagation();
      input.value = '';
      input.dataset.id = '';
      input._cpRefSync();
      render();
      input.focus();
    };
    global.CoreUtils.wireRefListKeyNav(input, list);
    withHelp(wrap.querySelector('label'), key);
    parent.appendChild(wrap);
    return { wrap, input, refreshAvatar, paintAvatar };
  }

  function multiRefField(parent, key, table, display) {
    const wrap = document.createElement('div');
    wrap.className = 'cp-field cp-ref cp-multi-ref';
    wrap.innerHTML = `<label>${esc(display.label)}</label><div class="cp-ref-chips" data-ref-chips="${esc(key)}"></div><input autocomplete="off" data-ref="${esc(key)}" placeholder="Rechercher…"><div class="cp-ref-list cp-hidden"></div>`;
    const input = wrap.querySelector('input'), list = wrap.querySelector('.cp-ref-list'), chips = wrap.querySelector('.cp-ref-chips');
    const ids = [];
    const all = () => rows(table).length ? rows(table) : rows('Etablissements');
    const displayValue = r => text(display.format ? display.format(r) : label(r, display.fields));

    const render = () => {
      const q = input.value.trim().toLowerCase();
      list.innerHTML = all()
        .filter(r => !ids.includes(Number(r.id)) && displayValue(r).toLowerCase().includes(q))
        .slice(0, 30)
        .map(r => `<button type="button" data-id="${esc(r.id)}">${esc(displayValue(r))}</button>`).join('');
      list.classList.toggle('cp-hidden', !list.innerHTML);
      list.querySelectorAll('button').forEach(b => b.onclick = () => {
        const id = Number(b.dataset.id);
        if (!ids.includes(id)) ids.push(id);
        input.value = '';
        renderChips();
        list.classList.add('cp-hidden');
        wrap.dispatchEvent(new CustomEvent('cp-ids-change')); // l'affectation partenaire ↔ OPE se recalcule (liste des partenaires de la convention)
      });
    };

    const renderChips = () => {
      chips.innerHTML = ids.map(id => {
        const r = all().find(x => Number(x.id) === id);
        return `<span class="cp-ref-chip">${esc(r ? displayValue(r) : id)}<button type="button" data-remove="${id}" aria-label="Retirer">×</button></span>`;
      }).join('');
      chips.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => {
        ids.splice(ids.indexOf(Number(b.dataset.remove)), 1);
        renderChips();
        render();
        wrap.dispatchEvent(new CustomEvent('cp-ids-change'));
      });
    };

    input.oninput = render;
    input.onfocus = render;
    // Une puce n'est ajoutée que par le clic sur une suggestion (ci-dessus), qui vide
    // déjà l'input ; si l'utilisateur tape puis quitte le champ sans cliquer, ce texte
    // ne correspond à aucun objet ajouté et ne doit pas rester affiché comme s'il l'était.
    input.onblur = () => setTimeout(() => { list.classList.add('cp-hidden'); input.value = ''; }, 150);
    global.CoreUtils.wireRefListKeyNav(input, list);
    wrap._ids = ids;
    wrap._setIds = values => { ids.splice(0, ids.length, ...normaliseRefList(values)); renderChips(); };
    withHelp(wrap.querySelector('label'), key);
    parent.appendChild(wrap);
    return { wrap, input, ids };
  }

  function normaliseRefList(value) {
    const values = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
    return values
      .filter(v => v !== null && v !== undefined && v !== '' && v !== 'L')
      .map(v => typeof v === 'object' ? v.id : v)
      .filter(v => Number.isFinite(Number(v)))
      .map(Number);
  }

  // Groupe de puces pour un choix fermé (Type de projet) : la valeur réelle vit
  // dans un <select> invisible (accessible au clavier/lecteur d'écran) que les
  // puces pilotent ; collectFields()/populateModal() continuent de lire/écrire
  // refs.type.input.value exactement comme avec l'ancien champ texte+datalist.
  function chipGroup(parent, id, labelText, initialOptions, initialValue, required = false) {
    let options = initialOptions;
    const wrap = document.createElement('div');
    wrap.className = 'cp-field cp-full';
    wrap.innerHTML = `<label for="${id}">${esc(labelText)}${required ? ' *' : ''}</label><div class="cp-chip-row"></div>`;
    const select = document.createElement('select');
    select.id = id;
    select.className = 'cp-visually-hidden';
    select.innerHTML = options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    select.value = initialValue;
    wrap.appendChild(select);
    const row = wrap.querySelector('.cp-chip-row');
    const render = () => {
      // Une valeur déjà enregistrée hors liste (option ajoutée à l'ouverture) a sa puce : sinon rien n'est actif et l'enregistrement écraserait la valeur.
      const extras = Array.from(select.options).filter(o => o.dataset.cpExtra).map(o => ({ value: o.value, label: o.textContent }));
      row.innerHTML = options.concat(extras).map(o => `<button type="button" class="cp-chip${o.value === select.value ? ' active' : ''}" data-value="${esc(o.value)}">${esc(o.label)}</button>`).join('');
      row.querySelectorAll('button').forEach(b => b.onclick = () => { select.value = b.dataset.value; select.dispatchEvent(new Event('change')); render(); });
    };
    select.addEventListener('change', render);
    render();
    // Les puces suivent le Choice de Grist à CHAQUE ouverture de la fiche (une valeur ajoutée entre-temps, comme « Arret » le 15/12/2026, apparaît sans recharger le widget) ; la valeur choisie est gardée.
    const setOptions = list => {
      const current = select.value;
      options = list;
      Array.from(select.options).filter(o => !o.dataset.cpExtra).forEach(o => o.remove());
      select.insertAdjacentHTML('afterbegin', list.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join(''));
      select.value = current;
      render();
    };
    withHelp(wrap.querySelector('label'), id.replace(/^cp-/, ''));
    parent.appendChild(wrap);
    return { wrap, input: select, render, setOptions };
  }

  // Recalcule directement depuis les valeurs brutes des champs [data-fin], comme
  // updateFinancialTotals() : lire [data-grand-total].textContent (ex-implémentation)
  // ne marchait pas, car toLocaleString('fr-FR') y insère une espace insécable comme
  // séparateur de milliers et Number() ne sait pas reparser ça — silencieusement NaN,
  // donc 0, dès que le budget atteint 1000. Les deux totaux restent ainsi garantis
  // cohérents puisqu'ils font la somme des mêmes valeurs.
  // Plusieurs OPE par projet (24/11/2026) : la somme porte sur les montants de toutes les OPE.
  function conventionTotal(m) {
    const inputs = [...m.querySelectorAll('.cp-ope [data-fin]')];
    if (inputs.length) return inputs.reduce((sum, input) => sum + normaliseBudgetValue(input.value), 0);
    return Number(valueOf(m._projectRecord, ['Montant_attribue_Total'])) || 0;
  }

  // Demande d'Antoine du 02/11/2026 : le montant reversé via une convention doit être
  // intégralement couvert par le budget de Fonctionnement (M10), jamais l'Investissement
  // (M20) ni le Personnel (M30) — on isole donc ici le total de la seule ligne
  // "Fonctionnement" du tableau budgétaire, à comparer au montant de la convention.
  // Plusieurs OPE par projet : le Fonctionnement de TOUTES les OPE compte ensemble.
  function fonctionnementTotal(m) {
    return [...m.querySelectorAll('.cp-ope [data-fin][data-nature="F"]')].reduce((sum, input) => sum + normaliseBudgetValue(input.value), 0);
  }

  // Montant total de la convention de reversement (somme des deux partenaires),
  // partagé par le garde-fou Fonctionnement ci-dessous et par le rappel 70/30.
  function conventionAmount(m) {
    return (Number(m.querySelector('#cp-Convention_montant_partenaire_1').value) || 0) +
      (Number(m.querySelector('#cp-Convention_montant_partenaire_2').value) || 0);
  }

  // Le Fonctionnement doit couvrir l'intégralité du montant reversé (demande du 02/11/2026). Bloque la CRÉATION seulement (règle d'Antoine, 07/12/2026 : « en modif c'est juste en
  // orange ») ; en modification le même constat est un avertissement orange, formulé sans « doit » (`soft`), qui n'empêche rien (cf. blockingIssue(), renderProjectWarnings()).
  function conventionFonctionnementIssue(m, soft = false) {
    if (!m.querySelector('#cp-Convention_de_reversement').checked) return null;
    const amount = conventionAmount(m);
    const fonctionnement = fonctionnementTotal(m);
    if (amount > fonctionnement) {
      const scope = m.querySelectorAll('.cp-ope').length > 1 ? ' de toutes les OPE réunies' : '';
      const money = `Le budget de Fonctionnement${scope} (${global.CoreUtils.formatCurrency(fonctionnement)})`;
      const convention = `du montant de la convention de reversement (${global.CoreUtils.formatCurrency(amount)})`;
      return soft ? `${money} ne couvre pas l'intégralité ${convention}.` : `${money} doit couvrir l'intégralité ${convention}.`;
    }
    return null;
  }

  // Demande d'Antoine du 03/11/2026 : seuil au-delà duquel le versement d'une
  // convention de reversement se fait en deux fois (70 % puis 30 %) plutôt qu'en
  // une fois — simple rappel non bloquant, à la différence du garde-fou Fonctionnement
  // ci-dessus qui bloque l'enregistrement.
  const CONVENTION_SEUIL_7030 = 20000;

  function syncConventionAmounts(m, force = false) {
    const p1 = m.querySelector('#cp-Convention_montant_partenaire_1'), p2 = m.querySelector('#cp-Convention_montant_partenaire_2');
    if (!p1 || !p2) return;
    const total = conventionTotal(m);
    if (force || !m._conventionPartner1Manual) p1.value = String(total);
    if (force || !m._conventionPartner2Manual) p2.value = String(total - (Number(p1.value) || 0));
  }

  function field(parent, labelText, id, type = 'text', required = false) {
    const w = document.createElement('div');
    w.className = 'cp-field';
    // Les dates sont des champs texte jj/mm/aaaa (DateInput) : le champ natif suivait la langue du navigateur (mm/jj/aaaa).
    const control = type === 'date' ? global.DateInput.markup({ id }) : `<input id="${id}" type="${type}">`;
    w.innerHTML = `<label for="${id}">${esc(labelText)}${required ? ' *' : ''}</label>${control}`;
    withHelp(w.querySelector('label'), id.replace(/^cp-/, ''));
    parent.appendChild(w);
    return w.querySelector('input');
  }

  // Co-financements (demande d'Antoine du 17/11/2026) : volet replié de l'onglet Budget et OPE pour les projets (co)financés
  // par Idex ou par une recette RNA Premat-mat, avec un commentaire libre. Colonnes ajoutées à la main dans Grist, dont le
  // type n'est pas imposé : le champ s'adapte à la colonne (case Oui/Non, montant, liste de choix ou texte) lue dans les
  // métadonnées (CoreGrist.columnTypes), ou à défaut aux valeurs déjà présentes ; une colonne absente n'est jamais écrite
  // (Grist refuserait tout l'enregistrement), une colonne calculée ou d'un type non géré reste en lecture seule.
  // `fallback` : widget d'une colonne dont le type n'est pas fixé (colonne « vide » d'un Grist neuf, type Any, sans valeur).
  const COFIN_FIELDS = [
    { col: 'Part_Idex', label: 'Part Idex', short: 'Idex', fallback: 'bool' },
    { col: 'Part_recette_RNA_PREMAT_MAT', label: 'Part recette RNA Premat-mat', short: 'Recette RNA Premat-mat', fallback: 'bool' },
    { col: 'Commentaire_budget', label: 'Commentaire budget', short: 'commentaire', fallback: 'text', multiline: true }
  ];
  const COFIN_KIND_BY_TYPE = { Bool: 'bool', Numeric: 'number', Int: 'number', Text: 'text', Choice: 'choice' };

  // Première valeur renseignée de la colonne parmi les projets : sert à deviner son type quand les métadonnées manquent.
  function firstFilledValue(col) {
    const found = rows('Projets').find(r => r && r[col] !== undefined && r[col] !== null && r[col] !== '');
    return found ? found[col] : undefined;
  }

  // {exists, kind, settled, type} : `settled` vaut false quand le type de la colonne n'est pas fixé (rien n'est alors
  // écrit tant que le champ n'a pas été touché, pour ne pas figer le type d'une colonne encore vide).
  function cofinColumn(def) {
    const col = def.col;
    const known = global.CoreGrist?.knownColumns?.('Projets');
    const first = rows('Projets')[0];
    if (!(known && known.has(col)) && !(first && Object.prototype.hasOwnProperty.call(first, col))) return { exists: false, kind: 'missing' };
    if (global.CoreGrist?.isFormulaColumn?.('Projets', col)) return { exists: true, kind: 'formula' };
    const type = global.CoreGrist?.columnTypes?.('Projets')?.[col];
    if (COFIN_KIND_BY_TYPE[type]) return { exists: true, kind: COFIN_KIND_BY_TYPE[type], settled: true, type };
    if (type && type !== 'Any') return { exists: true, kind: 'unsupported', type };
    const sample = firstFilledValue(col);
    if (typeof sample === 'boolean') return { exists: true, kind: 'bool', settled: true, type };
    if (typeof sample === 'number') return { exists: true, kind: 'number', settled: true, type };
    if (typeof sample === 'string') return { exists: true, kind: 'text', settled: true, type };
    return { exists: true, kind: def.fallback, settled: false, type };
  }

  function buildCofinancing(panel) {
    const details = document.createElement('details');
    details.className = 'cp-cofin';
    details.dataset.cpCofin = '';
    details.innerHTML = '<summary><span class="cp-cofin-title">Co-financements</span><span class="cp-cofin-sum" data-cp-cofin-sum></span></summary><div class="cp-cofin-body cp-grid"></div>';
    panel.appendChild(details);
    const body = details.querySelector('.cp-cofin-body');
    const sum = details.querySelector('[data-cp-cofin-sum]');
    const fields = COFIN_FIELDS.map(def => {
      const wrap = document.createElement('div');
      wrap.className = 'cp-field' + (def.multiline ? ' cp-full' : '');
      wrap.dataset.cofin = def.col;
      wrap.innerHTML = `<label for="cp-${def.col}">${esc(def.label)}</label><div class="cp-cofin-control"></div>`;
      withHelp(wrap.querySelector('label'), def.col);
      body.appendChild(wrap);
      return { def, wrap, control: wrap.querySelector('.cp-cofin-control'), info: null, read: null, active: null, dirty: false, guard: false };
    });

    // Une ligne de résumé reste visible volet replié : on voit d'un coup d'œil qu'un projet est co-financé.
    const refreshSummary = () => {
      const parts = fields.map(f => f.active && f.active()).filter(Boolean);
      sum.textContent = parts.join(' · ');
    };

    function renderField(f, record) {
      const { def } = f;
      const id = `cp-${def.col}`;
      const raw = record ? record[def.col] : undefined;
      const info = f.info = cofinColumn(def);
      f.read = null;
      f.active = null;
      f.dirty = false;
      // Valeur déjà enregistrée que le champ ne sait pas afficher (texte dans une colonne numérique…) : laissée telle quelle tant qu'on n'y touche pas.
      f.guard = false;
      const touched = () => { f.dirty = true; refreshSummary(); };
      const note = message => `<p class="cp-cofin-note">${esc(message)}</p>`;
      f.wrap.classList.toggle('cp-cofin-off', !info.exists);
      if (info.kind === 'missing') {
        f.control.innerHTML = note(`Colonne « ${def.col} » absente de la table Projets : rien n'est enregistré.`);
        return;
      }
      if (info.kind === 'formula' || info.kind === 'unsupported') {
        const readonly = document.createElement(def.multiline ? 'textarea' : 'input');
        readonly.id = id;
        readonly.readOnly = true;
        readonly.className = 'cp-readonly';
        readonly.setAttribute('aria-readonly', 'true');
        readonly.value = Array.isArray(raw) ? '' : text(raw);
        f.control.innerHTML = '';
        f.control.appendChild(readonly);
        f.control.insertAdjacentHTML('beforeend', note(info.kind === 'formula' ? 'Colonne calculée (formule) : lecture seule.' : `Type « ${info.type} » non géré : lecture seule.`));
        return;
      }
      if (info.kind === 'bool') {
        f.control.innerHTML = `<label class="cp-switch-row cp-cofin-switch"><span class="cp-switch"><input id="${id}" type="checkbox"><span class="cp-switch-track"></span></span><span class="cp-cofin-state"></span></label>`;
        const box = f.control.querySelector('input'), state = f.control.querySelector('.cp-cofin-state');
        const paint = () => { state.textContent = box.checked ? 'Oui' : 'Non'; };
        box.checked = raw === true || raw === 1 || raw === 'true';
        f.guard = raw !== undefined && raw !== null && raw !== '' && ![true, false, 0, 1, 'true', 'false'].includes(raw);
        paint();
        box.addEventListener('change', () => { paint(); touched(); });
        f.read = () => box.checked;
        f.active = () => box.checked ? def.short : '';
        return;
      }
      let control;
      if (info.kind === 'choice') {
        control = document.createElement('select');
        const current = text(raw);
        const choices = global.CoreGrist?.columnChoices?.('Projets', def.col) || [];
        // Valeur déjà enregistrée hors liste : conservée comme option, sinon la liste se vide et l'enregistrement l'effacerait.
        const options = [''].concat(choices, current && !choices.includes(current) ? [current] : []);
        control.innerHTML = options.map(v => `<option value="${esc(v)}">${esc(v || 'Aucune')}</option>`).join('');
        control.value = current;
        control.addEventListener('change', touched);
        f.read = () => control.value;
        f.active = () => control.value ? `${def.short} : ${control.value}` : '';
      } else if (info.kind === 'number') {
        control = document.createElement('input');
        control.type = 'text';
        control.inputMode = 'decimal';
        control.autocomplete = 'off';
        control.placeholder = '0';
        const blank = raw === null || raw === undefined || raw === '';
        f.guard = !blank && !Number.isFinite(Number(raw));
        control.value = blank || f.guard ? '' : String(raw);
        control.addEventListener('input', () => { sanitizeNumericInput(control); touched(); });
        f.read = () => normaliseBudgetValue(control.value);
        f.active = () => normaliseBudgetValue(control.value) ? `${def.short} ${global.CoreUtils.formatCurrency(normaliseBudgetValue(control.value))}` : '';
      } else {
        control = document.createElement(def.multiline ? 'textarea' : 'input');
        if (def.multiline) control.rows = 2; else control.type = 'text';
        control.value = Array.isArray(raw) ? '' : text(raw);
        control.addEventListener('input', touched);
        f.read = () => control.value.trim();
        f.active = () => control.value.trim() ? (def.multiline ? def.short : `${def.short} : ${control.value.trim()}`) : '';
      }
      control.id = id;
      f.control.innerHTML = '';
      f.control.appendChild(control);
      // Une colonne Choice de Grist peut compter des dizaines de valeurs : à partir de dix, un champ de recherche (SearchSelect, variante champ ; 15/12/2026). Le <select> reste la source de vérité.
      if (info.kind === 'choice' && global.SearchSelect) global.SearchSelect.field(control, { placeholder: 'Aucune' });
    }

    return {
      details,
      fields,
      // À chaque ouverture de la modale (réutilisée d'un projet à l'autre) : champs reconstruits d'après la colonne, volet replié.
      render(record) {
        details.open = false;
        fields.forEach(f => renderField(f, record));
        details.classList.toggle('cp-hidden', fields.every(f => f.info.kind === 'missing'));
        refreshSummary();
      },
      // Colonnes à écrire : jamais celles d'une colonne absente, calculée ou non gérée ; une colonne au type non fixé
      // (ou une valeur que le champ ne sait pas afficher) seulement une fois le champ modifié.
      collect() {
        const out = {};
        fields.forEach(f => { if (f.read && ((f.info.settled && !f.guard) || f.dirty)) out[f.def.col] = f.read(); });
        return out;
      }
    };
  }

  function createModal() {
    if (document.getElementById('cp-project-modal')) return document.getElementById('cp-project-modal');
    const m = document.createElement('div');
    m.id = 'cp-project-modal';
    m.className = 'cp-modal cp-hidden';
    m.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2></h2>${global.ProjectWay.ARROWS}<div class="cp-head-tools" data-cp-head-tools></div><button type="button" data-cp-close aria-label="Fermer">×</button></div>` +
      global.ProjectWay.BAR + // « Où en est-il » (23/12/2026) : js/components/project-way.js
      `<div class="cp-tabbar" role="tablist">${TABS.map(t => `<button type="button" class="cp-tab" data-cp-tab="${t.key}" role="tab">${esc(t.label)}${t.key === 'budget' || t.key === 'suites' ? '<span class="cp-tab-count" hidden></span>' : ''}</button>`).join('')}</div>` +
      `<div id="cp-project-form" class="cp-body"></div>` +
      `<p id="cp-project-error" class="cp-error" role="alert"></p>` +
      `<p id="cp-project-warning" class="cp-warning-banner" role="status"></p>` +
      // Pied : à gauche « où j'en suis » (points) et « passer d'un onglet à l'autre » (Précédent / Suivant, 15/12/2026) ; à droite « quitter » et « enregistrer », toujours à la même place.
      `<div class="cp-actions"><div class="cp-nav"><div class="cp-steps" id="cp-project-steps" aria-hidden="true"></div>` +
      `<button type="button" data-cp-prev><span aria-hidden="true">‹</span> Précédent</button><button type="button" data-cp-next>Suivant <span aria-hidden="true">›</span></button></div>` +
      `<button type="button" data-cp-cancel>Annuler</button><button type="button" data-cp-save>Créer le projet</button></div>` +
      `</div>`;
    document.body.appendChild(m);
    const f = m.querySelector('#cp-project-form');
    const refs = {};
    const panels = {};
    TABS.forEach(t => {
      const panel = document.createElement('div');
      const layout = t.key === 'budget' || t.key === 'suites' ? '' : (t.key === 'porteurs' ? ' cp-panel-list' : ' cp-grid');
      panel.className = `cp-panel${layout} cp-hidden`;
      panel.dataset.cpPanel = t.key;
      f.appendChild(panel);
      panels[t.key] = panel;
    });

    // Général
    refs.programme = refField(panels.general, 'Programme', 'Programmes', { label: 'Programme', fields: ['Programme'] }, true);
    refs.programme.wrap.classList.add('cp-full');
    field(panels.general, 'Projet', 'cp-Projet', 'text', true);
    field(panels.general, 'Acronyme', 'cp-Acronyme', 'text', true);
    refs.type = chipGroup(panels.general, 'cp-Type_projet', 'Type de projet', typeOptions(), 'Projet', true);
    wireParentSummary(m, refs, panels.general);
    wireHomonymNote(m, refs, panels.general);
    wireParentField(m, refs, panels.suites);
    wireFamilyTab(m, refs, panels.suites);

    // Description rapide du projet (Projets.Description_rapide_projet) : obligatoire à la création, dans le premier onglet, que la convention de reversement soit cochée
    // ou non (demande d'Antoine du 03/12/2026 ; le 01/12 elle n'était exigée qu'avec la convention, dans l'onglet Convention). La formule `visas_corps` (mail de demande de
    // visa de la convention) la reprend toujours.
    const descriptionWrap = document.createElement('div');
    descriptionWrap.className = 'cp-field cp-full';
    descriptionWrap.id = 'cp-description-wrap';
    descriptionWrap.innerHTML = '<label for="cp-Description_rapide_projet">Description rapide du projet *</label><textarea id="cp-Description_rapide_projet" rows="2"></textarea>';
    withHelp(descriptionWrap.querySelector('label'), 'Description_rapide_projet');
    panels.general.appendChild(descriptionWrap);

    const statusWrap = document.createElement('div');
    statusWrap.className = 'cp-field';
    statusWrap.innerHTML = '<label for="cp-statut">Statut opérationnel</label><div class="cp-status-row"><select id="cp-statut"><option>en cours</option><option>Brouillon</option><option>En retard</option><option>cloturé avec Reliquat à traiter</option><option>Cloturé et reliquat traités</option><option selected>En attente des dispo des fonds</option><option>Suposé cloturé sans information sur ...</option></select><span class="cp-status-dot" id="cp-statut-dot"></span></div>';
    panels.general.appendChild(statusWrap);
    withHelp(statusWrap.querySelector('label'), 'Statut_operationnel_projet');
    const statutSelect = statusWrap.querySelector('#cp-statut'), statutDot = statusWrap.querySelector('#cp-statut-dot');
    const renderStatusDot = () => {
      const v = statutSelect.value.toLowerCase();
      statutDot.className = 'cp-status-dot' + (v.includes('retard') || v.includes('attente') ? ' warn' : (v.includes('clotur') ? ' ok' : ''));
      statutDot.title = statutSelect.value;
    };
    statutSelect.addEventListener('change', renderStatusDot);
    renderStatusDot();

    // Documents (pièces jointes Grist), demande d'Antoine du 03/11/2026 : si elles
    // existent, un moyen de visualiser/télécharger la notification signée et la
    // convention de reversement. Ces deux colonnes Attachments restent hors
    // collectFields()/MODAL_FIELDS : « Enregistrer » ne les touche jamais. La petite croix
    // de chaque fichier (15/12/2026) les écrit seule, tout de suite, et s'annule
    // (renderAttachments / removeAttachment).
    function attachmentsField(labelText, colId) {
      const w = document.createElement('div');
      w.className = 'cp-field cp-full';
      w.innerHTML = `<label>${esc(labelText)}</label><div class="cp-attachments" data-cp-attachments="${esc(colId)}" data-cp-label="${esc(labelText)}"></div>`;
      withHelp(w.querySelector('label'), colId);
      panels.general.appendChild(w);
      return w.querySelector('.cp-attachments');
    }
    refs._attachmentsEls = {
      Notifications_Signees: attachmentsField('Notification signée', 'Notifications_Signees'),
      Convention_de_reversement_le_cas_echeant: attachmentsField('Convention de reversement (pièce jointe)', 'Convention_de_reversement_le_cas_echeant')
    };

    // Porteurs — liste verticale plutôt qu'une grille 2 colonnes : chaque champ
    // Annuaire porte son avatar (initiales) via refField(..., table:'Annuaire').
    // Porteur 1, VP porteur et Accompagnateur sont obligatoires à la création (demande
    // d'Antoine du 13/10/2026, cf. validateRequiredFields()) ; Porteur_2/Porteur_3 restent
    // optionnels.
    const REQUIRED_PORTEUR_KEYS = ['Porteur_1', 'VP_porteur_signataire_notif', 'Accompagnateur'];
    ['Porteur_1', 'Porteur_2', 'Porteur_3', 'VP_porteur_signataire_notif', 'Accompagnateur'].forEach(k => {
      refs[k] = refField(panels.porteurs, k, 'Annuaire', {
        label: k === 'VP_porteur_signataire_notif' ? 'VP porteur' : k.replace('_', ' '),
        fields: ['nom_et_Prenom', 'Prenom', 'NOM'],
        format: personLabel
      }, REQUIRED_PORTEUR_KEYS.includes(k));
    });

    // Email des porteurs 1 à 3 (demande d'Antoine du 03/12/2026) : quand la personne retenue n'a pas d'email, une pastille orange « Email manquant · Compléter » se glisse dans la
    // ligne du libellé (aucune hauteur prise, rien du tout sans problème) ; un clic ouvre sa fiche, email exigé. Elle suit le champ : choix, croix, frappe, fiche enregistrée.
    refs._emailNotes = {};
    PORTEUR_EMAIL_KEYS.forEach(k => {
      const ref = refs[k];
      const note = document.createElement('button');
      note.type = 'button';
      note.className = 'cp-email-missing cp-hidden';
      note.dataset.emailMissing = k;
      note.textContent = 'Email manquant · Compléter';
      note.title = 'Ouvrir la fiche de cette personne pour renseigner son email';
      note.onclick = () => {
        const person = personWithoutEmail(ref);
        if (person && typeof window.openEditPersonModal === 'function') window.openEditPersonModal(person, ref.input, { emailRequired: porteurEmailRequired(k, ref.input), focusEmail: true });
      };
      ref.wrap.appendChild(note);
      const refresh = () => note.classList.toggle('cp-hidden', !personWithoutEmail(ref));
      const baseSync = ref.input._cpRefSync;
      ref.input._cpRefSync = () => { baseSync(); refresh(); };
      ref.input.addEventListener('input', refresh); // après le oninput du champ, qui a déjà retiré la personne retenue
      refs._emailNotes[k] = refresh;
    });
    refs._refreshEmailNotes = () => Object.values(refs._emailNotes).forEach(refresh => refresh());

    const comment = document.createElement('div');
    comment.className = 'cp-field';
    comment.innerHTML = '<label>Commentaire général de suivi</label><textarea id="cp-comment" rows="3"></textarea>';
    withHelp(comment.querySelector('label'), 'comentaire_general_Suivi_projet');
    panels.porteurs.appendChild(comment);

    // Instance et dates
    refs.Instance_ratachee = refField(panels.dates, 'Instance_ratachee', 'Suivi_Instance', { label: 'Instance rattachée', fields: ['Nom', 'name'] }, true);
    refs.Date_limite_financement = field(panels.dates, 'Date limite de financement', 'cp-Date_limite_financement', 'date', true);
    refs.Date_debut_Projet = field(panels.dates, 'Date de début du projet', 'cp-Date_debut_Projet', 'date');
    refs.Date_de_fin_Projet = field(panels.dates, 'Date de fin du projet', 'cp-Date_de_fin_Projet', 'date');
    refs.Periode = field(panels.dates, 'Période (calculée)', 'cp-Periode', 'text');
    refs.Periode.parentElement.classList.add('cp-full');
    refs.Periode.readOnly = true;
    refs.Periode.classList.add('cp-readonly');
    refs.Periode.setAttribute('aria-readonly', 'true');

    // Budget et OPE (demande d'Antoine du 24/11/2026) : un projet a de une à quatre OPE, une carte repliable chacune (ligne OPE,
    // installée chez, action, commentaire, répartition 2026-2029). Seule l'OPE 1 existe à la création de la modale : les suivantes
    // sont créées à la demande (« + Ajouter ») ou à l'ouverture d'un projet qui en a déjà (cf. populateModal). Les colonnes de
    // l'OPE 1 sont les colonnes historiques ; celles des OPE 2 à 4 portent le suffixe _2/_3/_4 (js/core/project-opes.js).
    refs._opes = [];
    const finSummary = document.createElement('div');
    finSummary.className = 'cp-fin-summary';
    finSummary.innerHTML = '<span class="cp-fin-summary-label">Prévisionnel <span data-fin-range>2026–2029</span><span class="cp-fin-summary-count" data-ope-count></span></span><span class="cp-fin-summary-value" data-fin-summary>0 €</span>';
    panels.budget.appendChild(finSummary);

    const opesWrap = document.createElement('div');
    opesWrap.className = 'cp-opes';
    panels.budget.appendChild(opesWrap);
    const addZone = document.createElement('div');
    addZone.className = 'cp-ope-add-zone';
    panels.budget.appendChild(addZone);

    // « Installée chez » est un champ rapporté en lecture seule : côté Grist c'est la
    // formule Ligne_OPE_installe_chez (ReferenceList, recalculée seulement après
    // enregistrement) — on ne peut pas s'y fier tant qu'on modifie la ligne OPE dans la
    // modale (jamais à jour avant sauvegarde, d'où le brut "L,43" affiché avant ce
    // correctif). On le recalcule donc nous-mêmes depuis la ligne OPE réellement
    // sélectionnée (CoreState), à chaque fois que cette sélection change (clic sur une
    // suggestion, croix de suppression, ou création d'une nouvelle ligne OPE à la volée).
    function refreshInstalleChez(card) {
      const ligneId = card.ref.input.dataset.id;
      const ligne = ligneId ? rows('Lignes_OPE').find(r => String(r.id) === String(ligneId)) : null;
      const structure = ligne?.installe_chez ? rows('Structures').find(r => String(r.id) === String(ligne.installe_chez)) : null;
      card.installe.value = structure ? label(structure, ['Acronyme', 'Nom_Complet']) : '';
    }

    function buildOpeCard(rank) {
      const sfx = rank > 1 ? `_${rank}` : '';
      const card = { rank, open: true };
      const el = document.createElement('article');
      el.className = 'cp-ope open';
      el.dataset.opeRank = String(rank);
      el.style.setProperty('--c', `var(--ope-${rank})`);
      const bodyId = `cp-ope-body-${rank}`;
      el.innerHTML =
        `<div class="cp-ope-top"><button type="button" class="cp-ope-head" aria-expanded="true" aria-controls="${bodyId}">` +
        `<span class="cp-ope-badge"><i></i>OPE ${rank}</span><span class="cp-ope-name is-empty" data-ope-name>Ligne OPE à choisir</span><span class="cp-ope-act" data-ope-act></span><span class="cp-ope-sum" data-ope-sum>0 €</span>${ICON_CHEVRON}</button>` +
        (rank > 1 ? `<button type="button" class="cp-ope-del" aria-label="Retirer l’OPE ${rank}" title="Retirer l’OPE ${rank}">${ICON_TRASH}</button>` : '') +
        '</div>' +
        (rank > 1 ? `<div class="cp-ope-confirm" role="alert" hidden><span>Retirer l’OPE ${rank} et ses montants ?</span><button type="button" data-ope-confirm-go>Retirer</button><button type="button" data-ope-confirm-keep>Garder</button></div>` : '') +
        `<div class="cp-ope-body" id="${bodyId}"></div>`;
      const body = el.querySelector('.cp-ope-body');
      const grid = document.createElement('div');
      grid.className = 'cp-grid';
      body.appendChild(grid);

      // Ligne OPE + Installée chez (rapporté)
      card.ref = refField(grid, 'Ligne_OPE' + sfx, 'Lignes_OPE', { label: 'Ligne OPE', fields: ['N_OPE'], format: opeLabel });
      card.installe = field(grid, 'Installée chez (rapporté)', 'cp-Ligne_OPE_installe_chez' + sfx, 'text');
      card.installe.readOnly = true;
      card.installe.classList.add('cp-readonly');
      card.installe.setAttribute('aria-readonly', 'true');
      const baseRefSync = card.ref.input._cpRefSync;
      card.refresh = () => { refreshInstalleChez(card); refreshOpeHeader(el); syncReversementLine(card); refreshReversement(m); };
      card.ref.input._cpRefSync = () => { baseRefSync(); card.refresh(); };

      // Reversement (demande d'Antoine du 07/12/2026) : sous « Installée chez », une ligne dit à qui cette OPE est reversée et quelle part de son montant, puis les tranches de versement ;
      // seulement quand la convention de reversement est cochée (js/core/ope-reversement.js ; le bloc se recalcule dans refreshReversement). `card.partners` : établissements de la convention
      // affectés à cette OPE et `card.tranches` : montant corrigé et date de chaque tranche, tous deux enregistrés SUR LA LIGNE OPE choisie (Lignes_OPE.Reverse_a_partenaire[_2],
      // Reversement_tranche_*), jamais dans Projets.
      resetReversementCard(card);
      card.reverse = document.createElement('div');
      card.reverse.className = 'cp-full cp-rv-slot';
      card.reverse.hidden = true;
      grid.appendChild(card.reverse);

      // Action ligne OPE (puces) : obligatoire pour l'OPE 1 seulement.
      const actionWrap = document.createElement('div');
      actionWrap.className = 'cp-field cp-full';
      actionWrap.innerHTML = `<label for="cp-Action_Ligne_OPE_a_faire${sfx}">Action ligne OPE${rank === 1 ? ' *' : ''}</label><div class="cp-chip-row"></div>`;
      withHelp(actionWrap.querySelector('label'), 'Action_Ligne_OPE_a_faire' + sfx);
      grid.appendChild(actionWrap);
      const select = document.createElement('select');
      select.id = 'cp-Action_Ligne_OPE_a_faire' + sfx;
      select.className = 'cp-visually-hidden';
      select.innerHTML = OPE_OPTIONS.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
      actionWrap.appendChild(select);
      card.select = select;
      const chipsRow = actionWrap.querySelector('.cp-chip-row');
      // Valeur de Grist hors OPE_OPTIONS (ex. « ligne validée ») : conservée comme option et puce
      // supplémentaires, sinon le <select> se vide à l'ouverture et l'enregistrement effacerait l'action.
      let extraValue = '';
      card.setAction = value => {
        value = text(value);
        select.querySelectorAll('option[data-cp-extra]').forEach(o => o.remove());
        extraValue = value.trim() && !OPE_OPTIONS.some(o => o.value === value) ? value : '';
        if (extraValue) {
          const extra = document.createElement('option');
          extra.value = extraValue;
          extra.textContent = extraValue;
          extra.dataset.cpExtra = '1';
          select.appendChild(extra);
        }
        select.value = value;
        renderChips();
        refreshOpeHeader(el);
      };
      const renderChips = () => {
        const chips = OPE_OPTIONS.filter(o => o.value);
        if (extraValue) chips.push({ value: extraValue, label: extraValue });
        chipsRow.innerHTML = chips.map(o => {
          const variant = o.value === 'à determiner' ? ' warn' : '';
          return `<button type="button" class="cp-chip${variant}${o.value === select.value ? ' active' : ''}" data-value="${esc(o.value)}">${esc(o.label)}</button>`;
        }).join('');
        chipsRow.querySelectorAll('button').forEach(b => b.onclick = () => {
          select.value = select.value === b.dataset.value ? '' : b.dataset.value;
          select.dispatchEvent(new Event('change'));
        });
      };
      select.addEventListener('change', () => { renderChips(); refreshOpeHeader(el); });
      renderChips();

      // Bailleur de l'OPE (demande d'Antoine du 26/11/2026) : puces InnovationS / Idex, toujours une valeur choisie (InnovationS par défaut). Une valeur de
      // Grist hors de la liste est conservée comme puce supplémentaire, pour que l'enregistrement ne l'efface pas.
      const bailleurWrap = document.createElement('div');
      bailleurWrap.className = 'cp-field cp-full';
      bailleurWrap.innerHTML = `<label for="cp-Bailleur${sfx}">Bailleur</label><div class="cp-chip-row"></div>`;
      withHelp(bailleurWrap.querySelector('label'), 'Bailleur' + sfx, global.CoreOpes.BAILLEUR_HELP);
      grid.appendChild(bailleurWrap);
      const bailleurSelect = document.createElement('select');
      bailleurSelect.id = 'cp-Bailleur' + sfx;
      bailleurSelect.className = 'cp-visually-hidden';
      bailleurWrap.appendChild(bailleurSelect);
      card.bailleur = bailleurSelect;
      const bailleurRow = bailleurWrap.querySelector('.cp-chip-row');
      const renderBailleur = () => {
        bailleurRow.innerHTML = Array.from(bailleurSelect.options).map(o =>
          `<button type="button" class="cp-chip${o.value === bailleurSelect.value ? ' active' : ''}" data-value="${esc(o.value)}" aria-pressed="${o.value === bailleurSelect.value}">${esc(o.value)}</button>`).join('');
        bailleurRow.querySelectorAll('button').forEach(b => b.onclick = () => { bailleurSelect.value = b.dataset.value; renderBailleur(); });
      };
      card.setBailleur = value => {
        const wanted = text(value).trim() || global.CoreOpes.DEFAULT_BAILLEUR;
        const options = global.CoreOpes.BAILLEURS.includes(wanted) ? global.CoreOpes.BAILLEURS : global.CoreOpes.BAILLEURS.concat(wanted);
        bailleurSelect.innerHTML = options.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
        bailleurSelect.value = wanted;
        renderBailleur();
      };
      card.setBailleur('');

      // Commentaire ligne OPE (une ligne, extensible)
      const commentWrap = document.createElement('div');
      commentWrap.className = 'cp-field cp-full';
      commentWrap.innerHTML = `<label for="cp-Commentaire_ligne_OPE${sfx}">Commentaire ligne OPE</label><textarea id="cp-Commentaire_ligne_OPE${sfx}" class="cp-ope-comment" rows="1"></textarea>`;
      withHelp(commentWrap.querySelector('label'), 'Commentaire_ligne_OPE' + sfx);
      grid.appendChild(commentWrap);
      card.comment = commentWrap.querySelector('textarea');

      // Répartition 2026-2029 × Fonctionnement / Investissement / Personnel. S'y ajoutent, seulement quand ils portent un montant dans la fiche, la ligne « Sans masse » (la part d'UB Invest pas encore répartie par
      // masse, Antoine 10/12/2026 : « uniquement quand la colonne est non vide ») et les années d'avant 2026 ou d'après 2029 ; `card.shape` = { years, noMass }, relue de la fiche à l'ouverture (`card.setShape`).
      const tableWrap = document.createElement('div');
      tableWrap.className = 'cp-fin-wrap';
      const table = document.createElement('table');
      table.className = 'cp-fin';
      card.shape = { years: global.CoreOpes.YEARS.slice(), noMass: false };
      const renderGrid = () => {
        const natures = global.CoreOpes.NATURES.concat(card.shape.noMass ? [global.CoreOpes.NO_MASS] : []), years = card.shape.years;
        // Ce que la personne a saisi (montants, intitulés des lignes de l'OPE 1) survit au redessin du tableau.
        const kept = {}, labels = {};
        table.querySelectorAll('[data-fin]').forEach(i => { kept[i.dataset.fin] = i.value; });
        table.querySelectorAll('tbody tr[data-detail] th input').forEach(i => { labels[i.closest('tr').dataset.detail] = i.value; });
        table.innerHTML = `<thead><tr><th>Répartition</th>${years.map(y => `<th>${y}</th>`).join('')}<th>Total</th></tr></thead><tbody>` +
          natures.map(n => {
            const head = n.key === 'S'
              ? '<th scope="row"><span data-no-mass-label>Sans masse</span></th>'
              : (rank === 1
                ? `<th><input value="${esc(labels[n.detail] != null ? labels[n.detail] : DEFAULT_DETAIL_LABELS[n.key])}" aria-label="Intitulé ${esc(n.label)}"></th>`
                : `<th scope="row">${esc(n.label)}</th>`);
            return `<tr data-nature="${n.key}"${rank === 1 && n.key !== 'S' ? ` data-detail="${n.detail}"` : ''}>${head}${years.map(() => '<td></td>').join('')}<td class="cp-row-total" data-row-total="${n.key === 'S' ? 'sans-masse' : n.detail}">0</td></tr>`;
          }).join('') +
          `</tbody><tfoot><tr><th>Total OPE ${rank}</th>${years.map(y => `<td data-total="${y}">0</td>`).join('')}<td data-grand-total>0</td></tr></tfoot>`;
        const noMassLabel = table.querySelector('[data-no-mass-label]');
        if (noMassLabel) withHelp(noMassLabel, global.CoreOpes.noMassColumn(rank, years[0]), global.CoreOpes.NO_MASS_HELP);
        table.querySelectorAll('tbody tr').forEach((tr, i) => {
          years.forEach((year, yi) => {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.inputMode = 'decimal';
            inp.autocomplete = 'off';
            inp.value = '0';
            inp.dataset.fin = global.CoreOpes.amountColumn(rank, year, natures[i]);
            inp.dataset.nature = natures[i].key;
            inp.dataset.year = String(year);
            if (!global.CoreOpes.isStandardColumn(inp.dataset.fin)) inp.dataset.finExtra = '1'; // « en plus » : écrit seulement quand la personne l'a changé
            inp.setAttribute('aria-label', `${natures[i].label} ${year}, OPE ${rank}`);
            if (kept[inp.dataset.fin] != null) inp.value = kept[inp.dataset.fin];
            inp.oninput = () => { sanitizeNumericInput(inp); syncConventionAmounts(m); updateFinancialTotals(table); checkConvention7030(m); };
            tr.children[yi + 1].appendChild(inp);
          });
        });
      };
      card.setShape = shape => {
        const next = { years: (shape && shape.years ? shape.years : global.CoreOpes.YEARS).slice(), noMass: !!(shape && shape.noMass) };
        if (next.noMass === card.shape.noMass && next.years.join() === card.shape.years.join()) return;
        card.shape = next;
        renderGrid();
      };
      renderGrid();
      tableWrap.appendChild(table);
      body.appendChild(tableWrap);
      card.table = table;

      // Repli / dépli, retrait (OPE 2 à 4)
      const head = el.querySelector('.cp-ope-head');
      card.setOpen = open => {
        card.open = open;
        el.classList.toggle('open', open);
        head.setAttribute('aria-expanded', String(open));
        body.hidden = !open;
      };
      head.onclick = () => card.setOpen(!card.open);
      if (rank > 1) {
        const del = el.querySelector('.cp-ope-del'), confirm = el.querySelector('.cp-ope-confirm');
        del.onclick = () => {
          const state = readCardState(card);
          // Un montant « sans masse » ou d'une année en plus compte comme une donnée : on confirme avant de le perdre.
          if (!global.CoreOpes.hasData(state) && !Object.values(state.cells).some(value => value)) { removeOpe(rank); return; }
          confirm.hidden = false;
          confirm.querySelector('[data-ope-confirm-keep]').focus();
        };
        confirm.querySelector('[data-ope-confirm-keep]').onclick = () => { confirm.hidden = true; del.focus(); };
        confirm.querySelector('[data-ope-confirm-go]').onclick = () => removeOpe(rank);
      }
      card.el = el;
      return card;
    }

    // Ajoute la carte de l'OPE suivante (au plus quatre). `open` : déployée ou repliée.
    function addOpeCard(open) {
      if (refs._opes.length >= global.CoreOpes.MAX) return null;
      const card = buildOpeCard(refs._opes.length + 1);
      refs._opes.push(card);
      opesWrap.appendChild(card.el);
      card.setOpen(open !== false);
      return card;
    }
    // Retire les cartes des OPE 2 à 4 (OPE 1 reste toujours).
    function clearExtraCards() {
      refs._opes.splice(1).forEach(card => card.el.remove());
    }
    // Ce que dit la carte, sous la forme de CoreOpes.read() (+ le texte affiché de la ligne et l'état déployé).
    function readCardState(card) {
      const id = Number(card.ref.input.dataset.id) || 0;
      const amounts = {}, cells = {};
      global.CoreOpes.ALL_NATURES.forEach(n => {
        amounts[n.key] = global.CoreOpes.YEARS.map(year => normaliseBudgetValue(card.el.querySelector(`[data-fin][data-nature="${n.key}"][data-year="${year}"]`)?.value));
      });
      // Toutes les cases du tableau (années et « sans masse » en plus comprises), par masse et année : elles suivent l'OPE quand elle change de rang.
      card.el.querySelectorAll('[data-fin]').forEach(i => { cells[`${i.dataset.nature}|${i.dataset.year}`] = normaliseBudgetValue(i.value); });
      return { rank: card.rank, ligneIds: id ? [id] : [], ligneText: card.ref.input.value, action: card.select.value, bailleur: card.bailleur.value, comment: card.comment.value, amounts, cells, shape: { years: card.shape.years.slice(), noMass: card.shape.noMass }, open: card.open, partners: card.partners.slice(), tranches: card.tranches.map(tranche => Object.assign({}, tranche)) };
    }
    function applyCardState(card, state) {
      card.ref.input.dataset.id = state.ligneIds[0] ? String(state.ligneIds[0]) : '';
      card.ref.input.value = state.ligneText || '';
      card.ref.input._cpRefSync();
      card.setAction(state.action);
      card.setBailleur(state.bailleur);
      card.comment.value = state.comment;
      card.partners = (state.partners || []).slice();
      card.tranches = (state.tranches || []).map(tranche => Object.assign({}, tranche));
      card._rvLineId = Number(card.ref.input.dataset.id) || 0; // la ligne est celle de l'état : rien à relire de Grist
      if (state.shape) card.setShape(state.shape);
      global.CoreOpes.ALL_NATURES.forEach(n => global.CoreOpes.YEARS.forEach((year, yi) => {
        const input = card.el.querySelector(`[data-fin][data-nature="${n.key}"][data-year="${year}"]`);
        if (input) input.value = String((state.amounts[n.key] || [])[yi] || 0);
      }));
      Object.keys(state.cells || {}).forEach(key => {
        const [nature, year] = key.split('|'), input = card.el.querySelector(`[data-fin][data-nature="${nature}"][data-year="${year}"]`);
        if (input) input.value = String(state.cells[key]);
      });
      card.setOpen(state.open !== false);
    }
    // Retirer l'OPE `rank` : les suivantes remontent d'un rang (leurs colonnes sont réécrites à l'enregistrement, la dernière est vidée).
    function removeOpe(rank) {
      const kept = refs._opes.slice(1).map(readCardState).filter(state => state.rank !== rank);
      clearExtraCards();
      kept.forEach(state => applyCardState(addOpeCard(true), state)); // chaque carte garde l'état (déployée ou repliée) que l'utilisateur lui avait donné
      refreshOpeUi();
      const add = addZone.querySelector('[data-ope-add]');
      if (add) add.focus();
    }
    function addOpe() {
      if (refs._opes.length >= global.CoreOpes.MAX) return;
      // Les cartes déjà là restent comme l'utilisateur les a laissées : rien ne se replie tout seul (demande d'Antoine du 24/11/2026).
      const card = addOpeCard(true);
      card.setAction(global.CoreOpes.DEFAULT_ACTION);
      refreshOpeUi();
      if (card.el.scrollIntoView) card.el.scrollIntoView({ block: 'nearest' });
      card.ref.input.focus({ preventScroll: true });
    }
    function refreshAddZone() {
      const n = refs._opes.length;
      addZone.textContent = '';
      if (n >= global.CoreOpes.MAX) {
        const full = document.createElement('p');
        full.className = 'cp-ope-max';
        full.textContent = `${global.CoreOpes.MAX} OPE, c’est le maximum pour un projet.`;
        addZone.appendChild(full);
        return;
      }
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'cp-ope-add';
      add.dataset.opeAdd = '';
      add.innerHTML = `<span aria-hidden="true">+</span> Ajouter l’OPE ${n + 1} <small>(jusqu’à ${global.CoreOpes.MAX})</small>`;
      add.onclick = addOpe;
      addZone.appendChild(add);
    }
    function refreshOpeUi() { refreshAddZone(); refreshProjectTotals(m); }
    // Nombre d'OPE à enregistrer : jusqu'à la dernière qui contient quelque chose (au moins l'OPE 1). Une OPE ajoutée par un clic de trop et
    // laissée vide (action « à déterminer » par défaut, aucun montant) n'est donc pas écrite et ne fait créer aucune colonne.
    refs._opeCountToSave = () => refs._opes.reduce((last, card) => (card.rank > 1 && global.CoreOpes.hasData(readCardState(card)) ? card.rank : last), 1);
    refs._addOpeCard = addOpeCard;
    refs._readCardState = readCardState;
    refs._applyCardState = applyCardState;
    refs._clearExtraCards = clearExtraCards;
    refs._refreshOpeUi = refreshOpeUi;

    const firstCard = addOpeCard(true);
    // Alias de l'OPE 1 : les colonnes historiques, lues telles quelles par le reste de la modale.
    refs.Ligne_OPE = firstCard.ref;
    refs.Ligne_OPE_installe_chez = firstCard.installe;
    refs.Action_Ligne_OPE_a_faire = firstCard.select;
    refs._setOpeAction = firstCard.setAction;
    refs._refreshInstalleChez = firstCard.refresh;
    refreshAddZone();

    // Total croisé du projet (OPE 2 et suivantes seulement : avec une seule OPE il redirait le total déjà en haut de l'onglet) :
    // lecture par nature ou par OPE, barre de répartition, et contrôle de la convention de reversement.
    const totalBlock = document.createElement('section');
    totalBlock.className = 'cp-total';
    totalBlock.hidden = true;
    totalBlock.setAttribute('aria-labelledby', 'cp-total-title');
    totalBlock.innerHTML = '<div class="cp-total-head"><h3 id="cp-total-title">Total croisé du projet</h3>' +
      '<div class="cp-seg" role="group" aria-label="Lecture du total"><button type="button" data-total-mode="nature" aria-pressed="true">Par nature</button><button type="button" data-total-mode="ope" aria-pressed="false">Par OPE</button></div></div>' +
      '<div class="cp-total-bar" aria-hidden="true"></div><div class="cp-total-legend"></div>' +
      '<div class="cp-fin-wrap"><table class="cp-fin cp-fin-cross"></table></div>' +
      '<p class="cp-conv" role="status" hidden></p>';
    panels.budget.appendChild(totalBlock);
    m._totalMode = 'nature';
    totalBlock.querySelectorAll('[data-total-mode]').forEach(b => b.onclick = () => {
      m._totalMode = b.dataset.totalMode;
      refreshProjectTotals(m);
    });

    // Message permanent (demande d'Antoine du 02/11/2026), visible tant que la
    // convention de reversement est active, quel que soit le montant déjà saisi —
    // distinct du blocage rouge de saveProject() qui, lui, ne s'affiche que si le
    // Fonctionnement ne couvre pas déjà le montant reversé.
    const budgetConventionNotice = document.createElement('p');
    budgetConventionNotice.id = 'cp-budget-convention-notice';
    budgetConventionNotice.className = 'cp-budget-notice cp-hidden';
    budgetConventionNotice.textContent = 'Convention de reversement active : l’intégralité du montant reversé doit être couverte par le budget de Fonctionnement (toutes OPE réunies), jamais l’Investissement ni le Personnel.';
    panels.budget.appendChild(budgetConventionNotice);

    // Co-financements (volet replié, 17/11/2026) : sous les OPE et leur message, jamais dans le total [data-fin].
    refs._cofin = buildCofinancing(panels.budget);

    // Conventions
    const conventionField = document.createElement('div');
    conventionField.className = 'cp-field cp-full';
    conventionField.innerHTML = '<label class="cp-switch-row"><span class="cp-switch"><input id="cp-Convention_de_reversement" type="checkbox"><span class="cp-switch-track"></span></span><span class="cp-switch-text"><span class="cp-switch-title">Convention de reversement</span><span class="cp-switch-hint">Active le partage du montant du projet avec un ou plusieurs partenaires.</span></span></label>';
    // Le libellé entier est le <label> cliquable de l'interrupteur (cp-switch-row) :
    // withHelp() insérerait l'icône après tout le bloc, loin du texte. On la pose
    // ici juste après le titre, à l'intérieur de cp-switch-text.
    withHelp(conventionField.querySelector('.cp-switch-title'), 'Convention_de_reversement');
    panels.conventions.appendChild(conventionField);

    const partnersWrap = document.createElement('div');
    partnersWrap.className = 'cp-field cp-full';
    panels.conventions.appendChild(partnersWrap);
    refs.Partenaire_s_convention_reversement = multiRefField(
      partnersWrap, 'Partenaire_s_convention_reversement', 'Etablissements',
      { label: 'Partenaire(s) de convention de reversement', fields: ['acronyme', 'Acronyme'] }
    );

    const p1Wrap = document.createElement('div');
    p1Wrap.className = 'cp-field';
    p1Wrap.innerHTML = '<label for="cp-Convention_montant_partenaire_1">Montant partenaire 1</label><input id="cp-Convention_montant_partenaire_1" type="number" min="0" step="any">';
    withHelp(p1Wrap.querySelector('label'), 'Convention_montant_partenaire_1');
    panels.conventions.appendChild(p1Wrap);
    const p2Wrap = document.createElement('div');
    p2Wrap.className = 'cp-field';
    p2Wrap.innerHTML = '<label for="cp-Convention_montant_partenaire_2">Montant partenaire 2</label><input id="cp-Convention_montant_partenaire_2" type="number" min="0" step="any">';
    withHelp(p2Wrap.querySelector('label'), 'Convention_montant_partenaire_2');
    panels.conventions.appendChild(p2Wrap);
    const p1 = p1Wrap.querySelector('input'), p2 = p2Wrap.querySelector('input');
    p1.oninput = () => { m._conventionPartner1Manual = true; syncConventionAmounts(m); checkConvention7030(m); refreshProjectTotals(m); };
    p2.oninput = () => { m._conventionPartner2Manual = true; syncConventionAmounts(m); checkConvention7030(m); refreshProjectTotals(m); };
    // Sous chaque montant : les OPE du partenaire (reversement par OPE, 07/12/2026). Vide et caché avec une seule OPE ; rempli par refreshReversement.
    m._assignSlots = [p1Wrap, p2Wrap].map(wrap => { const slot = document.createElement('div'); slot.className = 'cp-assign'; slot.hidden = true; wrap.appendChild(slot); return slot; });
    // Un partenaire retiré de la convention ne garde aucune OPE ; un partenaire ajouté est à affecter (ou proposé : une OPE = un partenaire).
    refs.Partenaire_s_convention_reversement.wrap.addEventListener('cp-ids-change', () => {
      refs._opes.forEach(card => { card.partners = card.partners.filter(id => refs.Partenaire_s_convention_reversement.ids.includes(id)); });
      refreshReversement(m);
    });

    // Onglets + indicateur d'étape (points, cf. maquette).
    const tabButtons = {};
    m.querySelectorAll('.cp-tab').forEach(btn => {
      tabButtons[btn.dataset.cpTab] = btn;
      btn.onclick = () => setActiveTab(btn.dataset.cpTab);
    });
    const stepsEl = m.querySelector('#cp-project-steps');
    const dots = TABS.map(() => {
      const dot = document.createElement('span');
      dot.className = 'cp-dot';
      stepsEl.appendChild(dot);
      return dot;
    });
    // « Précédent » / « Suivant » (15/12/2026, Antoine : « un bouton suivant qui passe d'un onglet au suivant ») : mêmes onglets que la barre du haut, dans le même ordre ;
    // JAMAIS de validation en route (les onglets se visitent librement, « Créer le projet » reste le seul endroit qui vérifie). Au premier onglet « Précédent », au dernier
    // « Suivant » n'ont plus rien à faire : ils disparaissent SANS libérer leur place (attribut data-cp-off + visibility, cf. css ; pas l'attribut `hidden`, qui ne tient pas la place
    // et que le parcours signale dès qu'il est « affiché »), donc rien ne bouge et on peut cliquer plusieurs fois au même endroit.
    // Chaque bouton dit où il mène (infobulle). Ni bouton grisé, ni hauteur en plus.
    const prevBtn = m.querySelector('[data-cp-prev]'), nextBtn = m.querySelector('[data-cp-next]');
    function updateNav(key) {
      const at = TABS.findIndex(t => t.key === key);
      // Le navigateur retire le focus d'un élément dès qu'il est caché : on note AVANT quel bouton l'avait.
      const focused = [prevBtn, nextBtn].find(b => document.activeElement === b);
      [[prevBtn, TABS[at - 1], 'précédent'], [nextBtn, TABS[at + 1], 'suivant']].forEach(([btn, target, word]) => {
        btn.toggleAttribute('data-cp-off', !target);
        btn.title = target ? `Onglet ${word} : ${target.label}` : '';
      });
      // Un bouton qui disparaît sous le clavier ou la souris ne laisse pas le focus dans le vide : il passe au bouton voisin.
      if (focused && focused.hasAttribute('data-cp-off')) (focused === nextBtn ? prevBtn : nextBtn).focus();
    }
    function stepTab(delta) {
      const target = TABS[TABS.findIndex(t => t.key === m.dataset.activeTab) + delta];
      if (target) setActiveTab(target.key);
    }
    prevBtn.onclick = () => stepTab(-1);
    nextBtn.onclick = () => stepTab(1);
    function setActiveTab(key) {
      if (!panels[key]) return;
      const changed = m.dataset.activeTab !== key;
      TABS.forEach((t, i) => {
        panels[t.key].classList.toggle('cp-hidden', t.key !== key);
        tabButtons[t.key].classList.toggle('active', t.key === key);
        dots[i].classList.toggle('active', t.key === key);
      });
      m.dataset.activeTab = key;
      // L'onglet « Réattribution / Prolongation » se relit à chaque affichage : il montre ce que la fiche contient à cet instant (acronyme, dates, budget saisis dans les autres onglets).
      if (key === 'suites' && refs._refreshFamily) refs._refreshFamily();
      updateNav(key);
      // Sur un écran étroit la barre d'onglets défile : l'onglet choisi reste visible.
      if (tabButtons[key].scrollIntoView) tabButtons[key].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      // Le bandeau du prévisionnel se colle au bord haut de l'onglet Budget et OPE : pas de marge au-dessus de lui.
      f.classList.toggle('is-budget', key === 'budget');
      // Rejoue l'animation d'entrée (cf. creation-projet.css) à chaque changement
      // d'onglet : on retire la classe puis on force un reflow (offsetWidth) avant
      // de la remettre, sans quoi une classe déjà présente ne redéclenche pas
      // l'animation CSS.
      if (changed) {
        // Chaque onglet s'ouvre en haut : l'onglet Budget et OPE est long, on ne reste pas coincé en bas en passant à un autre.
        f.scrollTop = 0;
        const panel = panels[key];
        panel.classList.remove('cp-panel-enter');
        void panel.offsetWidth;
        panel.classList.add('cp-panel-enter');
      }
    }
    m._setActiveTab = setActiveTab;
    global.ProjectWay.mount(m);
    m._renderStatusDot = renderStatusDot;

    m.querySelector('[data-cp-cancel]').onclick = () => m.classList.add('cp-hidden');
    m.querySelector('[data-cp-close]').onclick = () => m.classList.add('cp-hidden');
    m.querySelector('[data-cp-save]').onclick = () => saveProject(m, refs);

    // Pop-up d'explication (demande d'Antoine du 02/11/2026), affichée seulement quand
    // l'utilisateur coche lui-même l'interrupteur — jamais à l'ouverture d'un projet où
    // la convention est déjà active, puisque conventionCheckbox.checked= (populateModal)
    // est une affectation directe et ne déclenche pas l'évènement 'change'.
    const conventionNotice = document.createElement('div');
    conventionNotice.id = 'cp-convention-notice';
    conventionNotice.className = 'cp-modal cp-person-modal cp-hidden';
    conventionNotice.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2>Convention de reversement</h2><button type="button" data-cp-convention-close aria-label="Fermer">×</button></div>` +
      `<div class="cp-body"><p>L’intégralité du montant reversé via la convention doit être couverte par le budget de <strong>Fonctionnement</strong> — jamais l’Investissement ni le Personnel. Vérifiez la répartition dans l’onglet Budget et OPE avant d’enregistrer.</p></div>` +
      `<div class="cp-actions"><button type="button" data-cp-convention-close>Fermer</button><button type="button" data-cp-convention-review>Relire l’onglet Budget et OPE</button></div>` +
      `</div>`;
    document.body.appendChild(conventionNotice);
    const closeConventionNotice = () => conventionNotice.classList.add('cp-hidden');
    conventionNotice.querySelectorAll('[data-cp-convention-close]').forEach(b => b.onclick = closeConventionNotice);
    conventionNotice.querySelector('[data-cp-convention-review]').onclick = () => {
      closeConventionNotice();
      setActiveTab('budget');
    };

    // Rappel non bloquant (demande d'Antoine du 03/11/2026) : au-delà de
    // CONVENTION_SEUIL_7030, le versement se fait en deux fois (70 % puis 30 %).
    // Affiché une seule fois par franchissement du seuil (m._convention7030Shown) pour ne
    // pas réapparaître à chaque frappe tant que le montant reste au-dessus ; se réarme si
    // le montant repasse en dessous. Jamais à la seule ouverture de la modale — déclenché
    // uniquement par une saisie (budget, montants partenaires) ou la coche de
    // l'interrupteur, jamais par populateModal() qui réinitialise le drapeau sans ouvrir
    // la pop-up (cf. ProjectModal.open()).
    const convention7030Notice = document.createElement('div');
    convention7030Notice.id = 'cp-convention-7030-notice';
    convention7030Notice.className = 'cp-modal cp-person-modal cp-hidden';
    convention7030Notice.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2>Montant supérieur à 20 000 €</h2><button type="button" data-cp-convention-7030-close aria-label="Fermer">×</button></div>` +
      `<div class="cp-body"><p>Le montant de cette convention de reversement dépasse 20 000 € : le versement se fera en deux fois, <strong>70 %</strong> puis <strong>30 %</strong>.</p></div>` +
      `<div class="cp-actions"><button type="button" data-cp-convention-7030-close>Fermer</button></div>` +
      `</div>`;
    document.body.appendChild(convention7030Notice);
    convention7030Notice.querySelectorAll('[data-cp-convention-7030-close]').forEach(b => b.onclick = () => convention7030Notice.classList.add('cp-hidden'));
    function checkConvention7030(modal) {
      if (!modal.querySelector('#cp-Convention_de_reversement').checked) { modal._convention7030Shown = false; return; }
      const aboveThreshold = conventionAmount(modal) > CONVENTION_SEUIL_7030;
      if (aboveThreshold && !modal._convention7030Shown) {
        modal._convention7030Shown = true;
        convention7030Notice.classList.remove('cp-hidden');
      } else if (!aboveThreshold) {
        modal._convention7030Shown = false;
      }
    }
    refs._convention7030Notice = convention7030Notice;

    const refreshBudgetConventionNotice = () => budgetConventionNotice.classList.toggle('cp-hidden', !conventionField.querySelector('#cp-Convention_de_reversement').checked);
    conventionField.querySelector('#cp-Convention_de_reversement').addEventListener('change', event => {
      refreshBudgetConventionNotice();
      if (event.target.checked) conventionNotice.classList.remove('cp-hidden');
      checkConvention7030(m);
      refreshProjectTotals(m);
    });
    refs._refreshBudgetConventionNotice = refreshBudgetConventionNotice;
    refs._conventionNotice = conventionNotice;

    m._refs = refs;
    // Brouillon au fil de l'eau + droits manquants dans l'en-tête (js/components/project-draft-ui.js).
    m._draft = global.ProjectDraftUi ? global.ProjectDraftUi.mount(m, {
      snapshot: () => draftSnapshot(m, refs),
      title: draftTitle,
      pick: item => global.ProjectModal.open(null, { draft: item })
    }) : null;
    return m;
  }

  // Totaux d'UNE répartition (par année, par ligne, général) ; rend le total général. Lit les champs [data-fin] de la table,
  // reconnus par data-nature (F/I/P) et data-year : ni l'ordre des colonnes ni le rang de l'OPE n'interviennent.
  function updateOpeTable(table) {
    const inputs = [...table.querySelectorAll('tbody [data-fin]')];
    const sumOf = list => list.reduce((sum, input) => sum + normaliseBudgetValue(input.value), 0);
    table.querySelectorAll('[data-total]').forEach(cell => {
      cell.textContent = sumOf(inputs.filter(input => input.dataset.year === cell.dataset.total)).toLocaleString('fr-FR');
    });
    table.querySelectorAll('tbody tr[data-nature]').forEach(tr => {
      const total = sumOf([...tr.querySelectorAll('[data-fin]')]);
      tr.querySelector('[data-row-total]').textContent = total.toLocaleString('fr-FR');
    });
    const grand = sumOf(inputs);
    table.querySelector('[data-grand-total]').textContent = grand.toLocaleString('fr-FR');
    return grand;
  }

  // Résumé d'une carte OPE : numéro de la ligne (ou invite) et action choisie.
  function refreshOpeHeader(card) {
    const input = card.querySelector('input[data-ref]');
    const hasLigne = !!(input && input.dataset.id);
    const name = card.querySelector('[data-ope-name]');
    name.textContent = hasLigne ? input.value : 'Ligne OPE à choisir';
    name.classList.toggle('is-empty', !hasLigne);
    const action = card.querySelector('select[id^="cp-Action_Ligne_OPE_a_faire"]')?.value || '';
    const chip = card.querySelector('[data-ope-act]');
    chip.textContent = action ? opeActionLabel(action) : '';
    chip.classList.toggle('warn', action === 'à determiner');
  }

  // ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Reversement par OPE (demande d'Antoine du 07/12/2026). Deux endroits, un seul état (`card.partners` et `card.tranches` de chaque carte OPE, inscrits SUR LA LIGNE OPE choisie :
  // Lignes_OPE.Reverse_a_partenaire[_2] et Reversement_tranche_*, voir js/core/ope-reversement.js) :
  //  - sous « Installée chez » de chaque OPE : à qui elle est reversée, quelle part de son montant (bandeau), puis ses tranches de versement (seulement convention cochée) ;
  //  - dans l'onglet Convention, sous chaque montant de partenaire : quelle(s) OPE lui reviennent (dès deux OPE ; avec une seule, c'est implicite).
  // Cas général par défaut : une OPE = un partenaire (le partenaire i reçoit l'OPE i, proposé tant que rien n'est affecté) ; une OPE à deux partenaires et un partenaire sur deux OPE
  // passent par des manips dédiées (« Partager avec une autre OPE », « Une seule OPE »). Le % n'est jamais saisi : il se calcule (montant du partenaire ÷ total de l'OPE).
  const etablissementOf = id => rows('Etablissements').find(row => Number(row.id) === Number(id));
  const etablissementName = id => label(etablissementOf(id), ['Acronyme', 'Nom_complet']) || `#${id}`;
  const etablissementFull = id => label(etablissementOf(id), ['Nom_complet', 'Acronyme']) || `#${id}`;
  const blankTranches = () => [{ amount: null, date: '' }, { amount: null, date: '' }];
  const cardLineId = card => Number(card.ref.input.dataset.id) || 0;

  // Une carte neuve (ou rouverte) ne sait rien : l'état vient de la ligne OPE choisie (syncReversementLine).
  function resetReversementCard(card) { card.partners = []; card.tranches = blankTranches(); card._rvLineId = undefined; card._rvParts = null; }

  // Quand la ligne OPE de la carte change (choix, croix, ouverture d'un projet), les tranches deviennent celles de la nouvelle ligne (une date de versement appartient à la ligne qui l'a reçue) ;
  // les partenaires déjà affectés restent (c'est l'affectation de l'OPE), sinon ceux que la ligne porte.
  function syncReversementLine(card) {
    const RV = global.OpeReversement;
    if (!RV) return;
    const id = cardLineId(card);
    if (card._rvLineId === id) return;
    card._rvLineId = id;
    const line = id ? rows('Lignes_OPE').find(row => Number(row.id) === id) : null;
    card.tranches = RV.readTranches(line);
    if (card._rvParts) card._rvParts.tr.dataset.shape = ''; // les champs de date se réécrivent depuis les tranches de la nouvelle ligne
    if (!card.partners.length && line) card.partners = RV.read(line);
  }

  // Qui reçoit quelle OPE : l'affectation faite, sinon (rien d'affecté, rien touché, autant de partenaires que d'OPE) la proposition « partenaire i → OPE i » ; une seule OPE : tous ses partenaires.
  function reversementAssignment(m) {
    const refs = m._refs, RV = global.OpeReversement, cards = refs._opes;
    const partnerIds = refs.Partenaire_s_convention_reversement.ids.slice(0, RV.MAX_PARTNERS);
    const explicit = cards.map(card => card.partners.filter(id => partnerIds.includes(id)));
    if (cards.length === 1) return { perCard: [partnerIds.slice()], explicit, proposed: false };
    if (!(m._rv && m._rv.touched) && explicit.every(list => !list.length)) {
      const pairing = RV.proposal(cards.map(card => card.rank), partnerIds);
      if (pairing.length) return { perCard: pairing.map(item => item.partnerIds), explicit, proposed: true };
    }
    return { perCard: explicit, explicit, proposed: false };
  }
  // Première manip de l'utilisateur : la proposition (ou l'état implicite) devient l'affectation de chaque carte, puis plus rien n'est proposé.
  function touchAssignment(m) {
    const assignment = reversementAssignment(m);
    m._refs._opes.forEach((card, index) => { card.partners = assignment.perCard[index].slice(); });
    m._rv = m._rv || { touched: false, multi: {} };
    m._rv.touched = true;
    return m._refs._opes;
  }

  function reversementInputs(m) {
    const refs = m._refs, RV = global.OpeReversement;
    const partnerIds = refs.Partenaire_s_convention_reversement.ids.slice(0, RV.MAX_PARTNERS);
    const amountOf = index => Number(m.querySelector(`#cp-Convention_montant_partenaire_${index + 1}`)?.value) || 0;
    const partners = partnerIds.map((id, index) => ({ id, amount: amountOf(index) }));
    const assignment = reversementAssignment(m);
    const cards = refs._opes.map((card, index) => {
      const values = nature => [...card.el.querySelectorAll(`[data-fin][data-nature="${nature}"]`)].reduce((sum, input) => sum + normaliseBudgetValue(input.value), 0);
      const fonct = values('F');
      return { rank: card.rank, total: fonct + values('I') + values('P'), fonct, partnerIds: assignment.perCard[index] };
    });
    return { on: !!m.querySelector('#cp-Convention_de_reversement')?.checked, partnerIds, partners, cards, assignment, conventionTotal: partners.reduce((sum, partner) => sum + partner.amount, 0), state: RV.compute(cards, partners) };
  }

  const attachRvHelp = (labelEl, column, fallback) => { if (labelEl) global.HelpTooltip?.attach(labelEl, 'Lignes_OPE', column, fallback); };
  const rvDateKey = (card, index) => `${card.rank}|${index}`;

  function reversementStrip(m, card, row, st) {
    const RV = global.OpeReversement;
    const slot = card.reverse;
    slot.hidden = !st.on;
    if (!st.on) return;
    // Le bandeau et l'avertissement sont réécrits à chaque calcul ; le bloc des tranches garde ses champs (une frappe en cours n'est jamais coupée).
    if (!card._rvParts) {
      slot.innerHTML = '<div class="cp-rv" data-rv></div><div class="cp-rv is-issue" data-rv-save hidden></div><div class="cp-tr" data-tr hidden></div>';
      card._rvParts = { strip: slot.querySelector('[data-rv]'), save: slot.querySelector('[data-rv-save]'), tr: slot.querySelector('[data-tr]') };
    }
    const { strip, save, tr } = card._rvParts;
    const go = (what, word) => `<button type="button" class="cp-rv-go" data-rv-go="${what}">${esc(word)}</button>`;
    const lead = '<span class="cp-rv-label">Reversée à</span>';
    let html, issue = false;
    if (!st.partners.length) { issue = true; html = `${lead}<span>Aucun partenaire</span>${go('partners', 'Choisir')}`; }
    else if (!row.items.length) {
      if (st.state.unassigned.length) { issue = true; html = `${lead}<span>Partenaire à affecter</span>${go('assign', 'Affecter')}`; }
      else html = `${lead}<span class="cp-rv-none">Rien reversé depuis cette OPE</span><span class="cp-rv-pct">${esc(RV.formatPercent(0))}</span>`;
    } else {
      issue = row.percent != null && row.percent > 1.0005;
      const chips = row.items.map(item => `<span class="cp-rv-chip" title="${esc(etablissementFull(item.id))}${item.shared ? ' · réparti au prorata entre plusieurs OPE' : ''}">${esc(etablissementName(item.id))} <small>${item.shared ? '≈ ' : ''}${esc(eur(item.amount))}</small></span>`).join('');
      html = `${lead}${chips}<span class="cp-rv-pct">${esc(RV.formatPercent(row.percent))}<small>${issue ? 'dépasse l’OPE' : 'reversé'}</small></span>`;
    }
    strip.className = `cp-rv${issue ? ' is-issue' : ''}`;
    strip.dataset.rv = String(card.rank);
    strip.innerHTML = html;
    attachRvHelp(strip.querySelector('.cp-rv-label'), RV.PARTNER_COLUMNS[0], RV.HELP); // la Description de la colonne `Reverse_a_partenaire` sert aux deux
    strip.querySelectorAll('[data-rv-go]').forEach(button => { button.onclick = () => goToConvention(m, button.dataset.rvGo); });
    // Un partenaire s'inscrit SUR la ligne OPE : sans ligne choisie rien n'est enregistré, et on le dit.
    const lineless = !!row.items.length && !cardLineId(card);
    save.hidden = !lineless;
    if (lineless) {
      save.innerHTML = `<span>Non enregistré : choisir d’abord la ligne OPE, le partenaire s’inscrit sur elle.</span>${go('line', 'Choisir')}`;
      save.querySelector('[data-rv-go]').onclick = () => { card.ref.input.focus({ preventScroll: true }); flash(card.ref.input.closest('.cp-field') || card.ref.input); };
    }
    reversementTranches(m, card, row, st, tr, !lineless && !!row.items.length);
  }

  // Les tranches de versement de l'OPE : une ligne par tranche (70 % puis 30 % au-delà de 20 000 € de convention, sinon un versement unique), montant proposé par la règle et
  // corrigeable (bleu quand il l'est), date de versement jj/mm/aaaa (vide = à verser). Les champs sont posés une fois et seulement mis à jour ensuite.
  function reversementTranches(m, card, row, st, block, show) {
    const RV = global.OpeReversement;
    block.hidden = !show;
    if (!show) return;
    const list = RV.tranches(row.amount, st.conventionTotal, card.tranches);
    if (block.dataset.shape !== String(list.length)) {
      block.dataset.shape = String(list.length);
      block.innerHTML = list.map((tranche, index) => `<div class="cp-tr-row" data-tr-row="${index}"><span class="cp-tr-t" data-tr-label></span>` +
        `<input type="number" min="0" step="any" inputmode="decimal" class="cp-tr-amt" data-tr-amt="${index}" aria-label="Montant de la tranche ${index + 1}, OPE ${card.rank}">` +
        `<span class="cp-tr-d">Versée le ${global.DateInput.markup({ aria: `Date de versement de la tranche ${index + 1}, OPE ${card.rank}`, attrs: `data-tr-date="${index}"` })}</span>` +
        '<span class="cp-tr-st" data-tr-status></span></div>').join('') + '<div class="cp-tr-warn" data-tr-warn hidden></div>';
      list.forEach((tranche, index) => global.DateInput.setIso(block.querySelector(`[data-tr-date="${index}"]`), tranche.date));
      const read = event => {
        const target = event.target;
        if (!target.matches) return;
        if (target.matches('[data-tr-amt]')) card.tranches[Number(target.dataset.trAmt)].amount = target.value === '' ? null : Number(target.value);
        else if (target.matches('[data-tr-date]')) { const iso = global.DateInput.iso(target); if (iso !== null) card.tranches[Number(target.dataset.trDate)].date = iso; }
        else return;
        reversementTranchesView(m, card);
      };
      block.oninput = read;
      block.onchange = read;
    }
    reversementTranchesView(m, card);
  }
  // Remet à jour (sans réécrire les champs) les libellés, les montants non en cours de frappe, l'état de chaque tranche et l'avertissement.
  function reversementTranchesView(m, card) {
    const RV = global.OpeReversement, block = card._rvParts && card._rvParts.tr;
    if (!block || block.hidden) return;
    const st = reversementInputs(m), row = st.state.rows[m._refs._opes.indexOf(card)];
    const list = RV.tranches(row.amount, st.conventionTotal, card.tranches);
    list.forEach((tranche, index) => {
      const line = block.querySelector(`[data-tr-row="${index}"]`);
      if (!line) return;
      line.querySelector('[data-tr-label]').innerHTML = tranche.share > 0 || list.length === 1
        ? `${list.length > 1 ? `Tranche ${index + 1}` : 'Versement unique'} <small>· ${esc(RV.formatPercent(tranche.share || 1))}</small>` : `Tranche ${index + 1}`;
      const amount = line.querySelector('[data-tr-amt]');
      if (document.activeElement !== amount) amount.value = String(Math.round(tranche.amount * 100) / 100);
      amount.classList.toggle('is-modified', tranche.modified);
      line.querySelector('[data-tr-status]').textContent = tranche.paid ? 'versée' : 'à verser';
    });
    const ok = RV.tranchesMatch(list, row.amount);
    block.classList.toggle('is-issue', !ok);
    const warn = block.querySelector('[data-tr-warn]');
    warn.hidden = ok;
    warn.textContent = ok ? '' : `Les tranches font ${eur(list.reduce((sum, tranche) => sum + tranche.amount, 0))} au lieu de ${eur(row.amount)} reversés par cette OPE.`;
  }

  function flash(target) { if (!target) return; target.classList.remove('cp-flash'); void target.offsetWidth; target.classList.add('cp-flash'); }
  // « Affecter » / « Choisir » : l'onglet Convention, avec le champ concerné mis en évidence un instant.
  function goToConvention(m, what) {
    m._setActiveTab('conventions');
    const target = what === 'partners' ? m.querySelector('[data-ref-chips="Partenaire_s_convention_reversement"]') : m.querySelector('.cp-assign.is-issue');
    if (!target) return;
    flash(target);
    if (what === 'partners') { const input = m.querySelector('[data-ref="Partenaire_s_convention_reversement"]'); if (input) input.focus({ preventScroll: true }); }
    if (target.scrollIntoView) target.scrollIntoView({ block: 'nearest' });
  }

  // Onglet Convention : le nom du partenaire dans le libellé de son montant (la position 1 / 2 ne le disait pas) et, dès deux OPE, la ou les OPE qui lui reviennent : une seule par défaut
  // (puces à choix unique), « + Partager avec une autre OPE » pour en avoir plusieurs (puces à bascule, montant réparti au prorata), « Une seule OPE » pour revenir au cas général.
  function reversementAssignments(m, st) {
    const slots = m._assignSlots || [], RV = global.OpeReversement;
    const cards = m._refs._opes;
    slots.forEach((slot, index) => {
      const id = st.partnerIds[index];
      const labelEl = m.querySelector(`#cp-Convention_montant_partenaire_${index + 1}`)?.closest('.cp-field')?.querySelector('label');
      if (labelEl) labelEl.textContent = `Montant partenaire ${index + 1}${id ? ` · ${etablissementName(id)}` : ''}`;
      slot.textContent = '';
      slot.className = 'cp-assign';
      slot.hidden = !id || cards.length < 2;
      if (slot.hidden) return;
      const hasPartner = cardIndex => st.assignment.perCard[cardIndex].includes(id);
      const mine = cards.filter((card, cardIndex) => hasPartner(cardIndex));
      const missing = !mine.length, multi = !!(m._rv && m._rv.multi[id]) || mine.length > 1;
      const withOthers = st.partnerIds.filter(other => other !== id && cards.some((card, cardIndex) => hasPartner(cardIndex) && st.assignment.perCard[cardIndex].includes(other)));
      const dot = on => `<i${on ? ' style="background:#fff"' : ''}></i>`;
      const chips = cards.map((card, cardIndex) => {
        const on = hasPartner(cardIndex), title = esc(cardLineId(card) ? card.ref.input.value : 'Ligne OPE à choisir');
        return multi
          ? `<button type="button" class="cp-chip${on ? ' active' : ''}" style="--c:var(--ope-${card.rank})" aria-pressed="${on}" data-assign-toggle="${card.rank}" title="${title}">${dot(on)}OPE ${card.rank}${on && mine.length > 1 ? '<span class="cp-chip-x" aria-hidden="true">×</span>' : ''}</button>`
          : `<button type="button" class="cp-chip${on ? ' active' : ''}" style="--c:var(--ope-${card.rank})" role="radio" aria-checked="${on}" data-assign-pick="${card.rank}" title="${title}">${dot(on)}OPE ${card.rank}</button>`;
      }).join('') + (multi ? '<button type="button" class="cp-ghost" data-assign-single>Une seule OPE</button>' : '<button type="button" class="cp-ghost" data-assign-share>+ Partager avec une autre OPE</button>');
      const note = multi && mine.length > 1 ? '<span class="cp-assign-note">≈ réparti au prorata du Fonctionnement</span>'
        : (withOthers.length ? `<span class="cp-assign-note">avec ${esc(withOthers.map(etablissementName).join(', '))}</span>` : '');
      slot.className = `cp-assign${missing ? ' is-issue' : ''}`;
      slot.dataset.assign = String(id);
      slot.innerHTML = `<span class="cp-assign-label">OPE reversée${multi ? 's' : ''}${missing ? '<b>À affecter</b>' : (st.assignment.proposed ? '<span class="cp-assign-prop">Proposé : à enregistrer</span>' : '')}</span>` +
        `<div class="cp-chip-row" role="${multi ? 'group' : 'radiogroup'}" aria-label="OPE de ${esc(etablissementName(id))}">${chips}${note}</div>`;
      attachRvHelp(slot.querySelector('.cp-assign-label'), RV.PARTNER_COLUMNS[0], RV.HELP);
      const act = (change, focus) => { touchAssignment(m); change(); refreshReversement(m); const next = m.querySelector(`.cp-assign[data-assign="${id}"] ${focus}`); if (next) next.focus({ preventScroll: true }); };
      const cardOf = rank => cards.find(card => card.rank === Number(rank));
      slot.querySelectorAll('[data-assign-pick]').forEach(button => {
        button.onclick = () => act(() => { cards.forEach(card => { card.partners = card.partners.filter(x => x !== id); }); cardOf(button.dataset.assignPick).partners.push(id); }, `[data-assign-pick="${button.dataset.assignPick}"]`);
      });
      slot.querySelectorAll('[data-assign-toggle]').forEach(button => {
        button.onclick = () => act(() => {
          const card = cardOf(button.dataset.assignToggle), count = cards.filter(other => other.partners.includes(id)).length;
          if (card.partners.includes(id)) { if (count > 1) card.partners = card.partners.filter(x => x !== id); } else card.partners.push(id);
        }, `[data-assign-toggle="${button.dataset.assignToggle}"]`);
      });
      const share = slot.querySelector('[data-assign-share]');
      if (share) share.onclick = () => act(() => { m._rv.multi[id] = true; }, '[data-assign-single]');
      const single = slot.querySelector('[data-assign-single]');
      if (single) single.onclick = () => act(() => {
        let kept = false;
        cards.forEach(card => { if (!card.partners.includes(id)) return; if (kept) card.partners = card.partners.filter(x => x !== id); else kept = true; });
        m._rv.multi[id] = false;
      }, '[data-assign-share]');
    });
  }

  function refreshReversement(m) {
    if (!m._refs || !m._refs._opes || !global.OpeReversement) return;
    const st = reversementInputs(m);
    m._refs._opes.forEach((card, index) => reversementStrip(m, card, st.state.rows[index], st));
    reversementAssignments(m, st);
  }

  // Tout ce que le projet montre de ses montants : totaux de chaque OPE, bandeau du prévisionnel, pastille de l'onglet et, dès
  // deux OPE, le bloc « Total croisé du projet » (barre, légende, tableau par nature ou par OPE, contrôle de la convention).
  function refreshProjectTotals(m) {
    const CoreOpes = global.CoreOpes;
    const cards = [...m.querySelectorAll('.cp-ope')];
    // Les années du total croisé : 2026-2029 plus celles que l'une des OPE montre en plus (d'avant 2026 ou d'après 2029, quand elles portent un montant).
    const yearsAll = Array.from(new Set(CoreOpes.YEARS.concat(...cards.map(card => [...card.querySelectorAll('[data-fin]')].map(input => Number(input.dataset.year)))))).sort((a, b) => a - b);
    const noMassAny = cards.some(card => !!card.querySelector('[data-fin][data-nature="S"]'));
    const opes = cards.map(card => {
      const grand = updateOpeTable(card.querySelector('table.cp-fin'));
      card.querySelector('[data-ope-sum]').textContent = eur(grand);
      refreshOpeHeader(card);
      const amounts = {};
      CoreOpes.ALL_NATURES.forEach(n => {
        amounts[n.key] = yearsAll.map(year => normaliseBudgetValue(card.querySelector(`[data-fin][data-nature="${n.key}"][data-year="${year}"]`)?.value));
      });
      const ligne = card.querySelector('input[data-ref]');
      return { rank: Number(card.dataset.opeRank), amounts, name: ligne && ligne.dataset.id ? ligne.value : '' };
    });
    const combined = CoreOpes.combine(opes, yearsAll);
    const count = cards.length;
    refreshReversement(m);

    const summary = m.querySelector('[data-fin-summary]');
    if (summary) summary.textContent = eur(combined.grand);
    const range = m.querySelector('[data-fin-range]');
    if (range) range.textContent = `${yearsAll[0]}–${yearsAll[yearsAll.length - 1]}`;
    const countEl = m.querySelector('[data-ope-count]');
    if (countEl) countEl.textContent = count > 1 ? ` · ${count} OPE` : '';
    const badge = m.querySelector('[data-cp-tab="budget"] .cp-tab-count');
    if (badge) {
      badge.hidden = count < 2;
      badge.textContent = String(count);
      badge.setAttribute('aria-label', `${count} OPE`);
    }

    const block = m.querySelector('.cp-total');
    if (!block) return;
    block.hidden = count < 2;
    if (count < 2) return;
    const mode = m._totalMode === 'ope' ? 'ope' : 'nature';
    block.querySelectorAll('[data-total-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.totalMode === mode)));
    const grand = combined.grand;
    block.querySelector('.cp-total-bar').innerHTML = opes.map((o, i) => (combined.byRank[i] ? `<i style="--c:var(--ope-${o.rank});flex-grow:${combined.byRank[i]}"></i>` : '')).join('');
    block.querySelector('.cp-total-legend').innerHTML = opes.map((o, i) => {
      const share = grand ? ` · ${Math.round(combined.byRank[i] / grand * 100)} %` : '';
      return `<span style="--c:var(--ope-${o.rank})"><i></i>OPE ${o.rank} <b>${esc(eur(combined.byRank[i]))}</b>${share}</span>`;
    }).join('');
    const cell = value => (value ? fmtNumber(value) : '<span class="cp-zero">0</span>');
    const years = yearsAll;
    const head = `<thead><tr><th>${mode === 'nature' ? 'Nature' : 'OPE'}</th>${years.map(y => `<th>${y}</th>`).join('')}<th>Total</th></tr></thead>`;
    const lines = mode === 'nature'
      ? CoreOpes.NATURES.concat(noMassAny ? [CoreOpes.NO_MASS] : []).map(n => `<tr><th scope="row">${esc(n.label)}</th>${combined.byNature[n.key].map(v => `<td>${cell(v)}</td>`).join('')}<td class="cp-row-total">${fmtNumber(combined.byNature[n.key].reduce((a, b) => a + b, 0))}</td></tr>`)
      : opes.map((o, i) => {
        const byYear = years.map((year, yi) => CoreOpes.ALL_NATURES.reduce((sum, n) => sum + o.amounts[n.key][yi], 0));
        return `<tr style="--c:var(--ope-${o.rank})"><th scope="row"><span class="cp-dot-ope"></span>OPE ${o.rank}${o.name ? ` · ${esc(o.name)}` : ''}</th>${byYear.map(v => `<td>${cell(v)}</td>`).join('')}<td class="cp-row-total">${fmtNumber(combined.byRank[i])}</td></tr>`;
      });
    const foot = `<tfoot><tr><th scope="row">Total projet</th>${combined.byYear.map(v => `<td>${fmtNumber(v)}</td>`).join('')}<td data-cross-grand>${fmtNumber(grand)}</td></tr></tfoot>`;
    block.querySelector('.cp-fin-cross').innerHTML = `${head}<tbody>${lines.join('')}</tbody>${foot}`;

    // Convention de reversement : le Fonctionnement de toutes les OPE réunies doit couvrir le montant reversé.
    const conv = block.querySelector('.cp-conv');
    const convOn = !!m.querySelector('#cp-Convention_de_reversement')?.checked && !!m.querySelector('#cp-Convention_montant_partenaire_1');
    conv.hidden = !convOn;
    if (convOn) {
      const amount = conventionAmount(m), fonctionnement = fonctionnementTotal(m);
      const ok = fonctionnement >= amount;
      // Création : rouge, l'enregistrement serait refusé. Modification : orange, rien n'est refusé (règle d'Antoine du 07/12/2026).
      const edit = m.dataset.mode === 'edit';
      conv.className = `cp-conv ${ok ? 'ok' : (edit ? 'warn' : 'ko')}`;
      conv.textContent = ok
        ? `Convention de reversement de ${eur(amount)} : couverte par le Fonctionnement des OPE réunies (${eur(fonctionnement)}).`
        : (edit
          ? `Le Fonctionnement des OPE réunies (${eur(fonctionnement)}) ne couvre pas la convention de reversement de ${eur(amount)}.`
          : `Le Fonctionnement des OPE réunies (${eur(fonctionnement)}) doit couvrir la convention de reversement de ${eur(amount)}. L’enregistrement serait refusé.`);
    }
  }

  // Appelée à chaque saisie d'un montant : recalcule la répartition modifiée puis tout ce qui en dépend (bandeau, total croisé…).
  function updateFinancialTotals(table) {
    const modal = table.closest('#cp-project-modal');
    if (modal) refreshProjectTotals(modal);
    else updateOpeTable(table);
  }

  async function addRecord(table, fields) {
    const api = global.CoreGrist?.gristInstance;
    if (!api) throw new Error('API Grist indisponible');
    await api.docApi.applyUserActions([['AddRecord', table, null, fields]]);
  }

  // `options` : second argument d'applyUserActions (ex. { undo: { label } } : nom du pas dans la pile Ctrl+Z, js/core/undo.js).
  async function updateRecord(table, id, fields, options) {
    const api = global.CoreGrist?.gristInstance;
    if (!api) throw new Error('API Grist indisponible');
    const actions = [['UpdateRecord', table, Number(id), fields]];
    await (options ? api.docApi.applyUserActions(actions, options) : api.docApi.applyUserActions(actions));
  }

  function valueOf(record, names) {
    for (const name of names) {
      if (record?.[name] !== undefined && record[name] !== null) return record[name];
    }
    return '';
  }

  // Une colonne Grist Date() est un timestamp Unix en secondes (un nombre), jamais une
  // chaîne ISO — déléguer à CoreUtils.gristDateToInput (même convention que
  // js/core/utils.js) plutôt que de redécouper une chaîne : un ancien découpage naïf ici
  // affichait un champ vide en édition dès qu'une date réelle était enregistrée, les
  // fixtures de test n'ayant jamais couvert ce cas (toujours null) — bug signalé par
  // Antoine le 16/10/2026.
  function dateInputValue(value) {
    return global.CoreUtils.gristDateToInput(value);
  }

  // Secondes epoch (minuit UTC) d'un champ DateInput ; null si le champ est vide (une saisie fausse est refusée avant, cf. invalidDateIssue).
  function dateFieldValue(input) {
    const iso = global.DateInput.iso(input);
    if (!iso) return null;
    return Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 1000);
  }

  // Une date à moitié tapée (« 19/11 ») est refusée plutôt que lue comme un champ vide : l'enregistrement
  // effacerait sinon la date déjà en base sans que rien ne le dise.
  const DATE_FIELDS = [
    ['Date_limite_financement', 'Date limite de financement'],
    ['Date_debut_Projet', 'Date de début du projet'],
    ['Date_de_fin_Projet', 'Date de fin du projet']
  ];
  // Champs date dont la saisie est à moitié tapée ou fausse : [[clé, libellé], …].
  const invalidDateFields = m => DATE_FIELDS.filter(([key]) => global.DateInput.iso(m.querySelector('#cp-' + key)) === null);
  function invalidDateIssue(m) {
    const bad = invalidDateFields(m).map(([, label]) => label);
    return bad.length ? `Date non valide (jj/mm/aaaa attendu) : ${bad.join(', ')}.` : '';
  }

  // Date de versement d'une tranche (bloc des tranches d'une OPE, convention cochée) à moitié tapée : refusée de la même façon, pour ne pas effacer la date déjà enregistrée sur la ligne.
  // Libellés (« tranche 1, OPE 2 ») des dates de versement à moitié tapées. En modification, la saisie fausse n'atteint jamais `card.tranches` (seule une date lisible la met à jour) :
  // la date de la ligne OPE reste celle d'avant, le bandeau orange le dit.
  const invalidTrancheLabels = m => [...m.querySelectorAll('[data-tr-date]')].filter(input => !input.closest('[hidden]') && global.DateInput.iso(input) === null)
    .map(input => input.getAttribute('aria-label').replace(/^Date de versement de la /, ''));

  // Référence vers une fiche que cet utilisateur ne peut pas lire (règle d'accès Grist : ligne ou table cachée, « voir en tant que » un
  // autre utilisateur — demande d'Antoine du 24/11/2026) : l'ancien repli affichait le numéro de ligne brut (« 17 »), pris pour un vrai
  // numéro d'OPE. On écrit à la place « Ligne OPE (id 17) non lisible », avec la raison en infobulle ; la valeur (dataset.id) n'est pas
  // touchée, donc enregistrer le projet garde la référence telle quelle.
  const REF_KINDS = { Lignes_OPE: 'Ligne OPE', Annuaire: 'Personne', Programmes: 'Programme', Structures: 'Structure', Suivi_Instance: 'Instance', Postes2: 'Poste' };
  const isRowId = id => /^\d+$/.test(String(id).trim()) && Number(id) > 0;
  const unreadableRefLabel = (tableName, id) => global.CoreAccess ? global.CoreAccess.unreadableLabel(tableName, id) : `${REF_KINDS[tableName] || 'Élément'} (id ${String(id).trim()}) non lisible`;
  function unreadableRefReason(tableName, id) {
    if (global.CoreAccess) return global.CoreAccess.unreadableReason(tableName, id);
    const failure = global.CoreGrist && typeof global.CoreGrist.readFailure === 'function' ? global.CoreGrist.readFailure(tableName) : '';
    return failure
      ? `La table ${tableName} n’a pas pu être lue avec vos droits d’accès (${failure}). La valeur reste rattachée au projet tant que vous ne la changez pas.`
      : 'Cette fiche existe dans Grist mais vos droits d’accès ne vous la montrent pas. La valeur reste rattachée au projet tant que vous ne la changez pas.';
  }

  // Un id de référence Grist vide vaut 0 (jamais null) : sans ce garde-fou, un
  // porteur non renseigné affichait littéralement "0" au lieu de rester vide
  // (la maquette montre un état vide explicite pour ces champs).
  //
  // Ligne_OPE est une ReferenceList côté Grist (valeur ['L'] ou ['L', id]) alors que
  // ce champ n'en propose qu'une seule à la fois côté UI : on déballe le tableau ici
  // pour en tirer le seul id utile, sans changer le comportement des références
  // simples (Programme, Porteur_1, ...) où value n'est jamais un tableau.
  function setRef(ref, value, tableName, displayFields) {
    if (!ref) return;
    const raw = Array.isArray(value) ? value.find(item => item !== 'L' && item != null) : value;
    const id = raw && typeof raw === 'object' ? raw.id : raw;
    const hasId = id != null && id !== '' && Number(id) !== 0;
    const found = hasId ? rows(tableName).find(r => String(r.id) === String(id)) : null;
    const unreadable = hasId && !found && !(raw && typeof raw === 'object') && tableName !== '__choice__' && isRowId(id);
    ref.input.dataset.id = hasId ? String(id) : '';
    ref.input.value = !hasId ? '' : (raw && typeof raw === 'object'
      ? personLabel(raw)
      : (found ? (tableName === 'Annuaire' ? personLabel(found) : (tableName === 'Lignes_OPE' ? opeLabel(found) : label(found, displayFields || ['Nom', 'name', 'Acronyme', 'Nom_complet', 'Programme']))) : (unreadable ? unreadableRefLabel(tableName, id) : text(raw))));
    if (ref.input.dataset.unreadable) { delete ref.input.dataset.unreadable; ref.input.removeAttribute('title'); }
    if (unreadable) { ref.input.dataset.unreadable = '1'; ref.input.title = unreadableRefReason(tableName, id); }
    (ref.paintAvatar || ref.refreshAvatar)?.();
  }

  // Pièces jointes Grist (Attachments) : valeur brute ['L', id1, id2, ...] (ReferenceList vers
  // la table système _grist_Attachments, cf. js/core/grist-bridge.js), 0 ou absente si aucun
  // fichier. Déballage des numéros et lecture des noms de fichier partagés avec la page
  // Administratif : js/core/attachments.js. Les deux champs (Notification, Convention) demandent
  // _grist_Attachments au même instant à chaque ouverture : une seule lecture est partagée
  // entre appels simultanés, jamais conservée ensuite (la table reste toujours à jour).
  const attachmentIds = value => global.CoreAttachments.ids(value);
  const loadAttachmentMeta = () => global.CoreAttachments.loadMeta();

  // Affiche dans `container` un lien de visualisation/téléchargement par pièce jointe
  // (nom réel si connu, sinon "Pièce jointe #id"), ou "Aucun fichier." si la colonne est
  // vide — demande d'Antoine du 03/11/2026. Le jeton d'accès (getAccessToken) et le nom de
  // fichier se chargent de façon asynchrone ; le numéro de génération est porté par
  // `container` (pas par la modale, réutilisée pour les DEUX champs pièces jointes à la
  // fois) pour qu'une réponse tardive du champ Notification n'invalide pas, à tort, un
  // rendu plus récent du champ Convention (et inversement) — et protège aussi contre une
  // réponse qui arriverait après la réouverture de la modale sur un AUTRE projet (la
  // modale est réutilisée, jamais recréée, cf. populateModal).
  //
  // readOnly:false est volontaire, pas un oubli : un jeton readOnly:true est plafonné
  // côté serveur Grist au rôle Lecteur (AccessTokenCredential.docAuth, grist-core),
  // quel que soit le vrai rôle de l'utilisateur. Sur le document d'Antoine, une règle
  // d'accès limite la lecture de la pièce jointe Convention à Éditeur/Propriétaire — un
  // jeton readOnly:true faisait donc échouer son propre téléchargement ("Cannot access
  // attachment") alors qu'il y a bien droit, Notification n'étant pas concerné par cette
  // règle. readOnly:false laisse le jeton porter le vrai rôle de l'utilisateur (ticket
  // valable 15 min, jamais stocké, seulement inséré dans ce lien de téléchargement).
  // cell (tableId/colId/rowId) est transmis quand connu : Grist peut alors prouver
  // l'accès directement sur cette cellule plutôt que de chercher dans tout le document.
  function renderAttachments(container, ids, cell) {
    if (!container) return;
    const gen = (container._cpAttachmentsGen = (container._cpAttachmentsGen || 0) + 1);
    container._cpAttachmentCell = cell;
    container._cpItems = []; // chaque ouverture repart de la cellule : aucun « retiré » de la fiche précédente ne survit
    container._cpBusy = false;
    wireAttachmentViewer(container);
    wireAttachmentRemoval(container);
    watchAttachmentUndo();
    if (!ids.length) {
      container.innerHTML = '<span class="cp-attachments-empty">Aucun fichier.</span>';
      return;
    }
    container.innerHTML = '<span class="cp-attachments-empty">Chargement…</span>';
    (async () => {
      const api = global.CoreGrist?.gristInstance;
      if (!api) return;
      // Un jeton par fichier : en lecture seule quand Grist l'accepte, avec le vrai rôle seulement si une règle d'accès l'exige (CoreAttachments.downloadToken, audit E6).
      let tokens, meta;
      try {
        [tokens, meta] = await Promise.all([Promise.all(ids.map(id => global.CoreAttachments.downloadToken(id, cell))), loadAttachmentMeta()]);
      } catch (err) {
        if (container._cpAttachmentsGen === gen) container.innerHTML = '<span class="cp-attachments-empty">Pièces jointes indisponibles.</span>';
        return;
      }
      if (container._cpAttachmentsGen !== gen) return;
      container._cpItems = ids.map((id, index) => {
        const name = meta.get(id) || `Pièce jointe #${id}`;
        if (meta.get(id)) global.CoreAttachments.rememberName(id, meta.get(id)); // titre de la visionneuse
        const url = global.CoreAttachments.downloadUrl(tokens[index], id, cell);
        return { id, name, url, state: 'ok', entry: null, kind: '', error: '' };
      });
      paintAttachments(container);
    })();
  }

  // ── Retirer une pièce jointe d'un clic (15/12/2026, Antoine : « pouvoir supprimer les pdf/pj depuis ici dans la modale via petite croix ») ──
  // Une petite croix grise à côté de chaque fichier de CHAQUE champ pièce jointe (Notification signée, Convention de reversement). Elle retire le fichier de la
  // cellule Grist (jamais du document : le fichier reste dans les pièces jointes, comme sur la page Administratif), tout de suite, sans confirmation bloquante :
  //  - l'écriture se fait par le numéro de ligne (`rowId` de la cellule) et passe par la pile commune (js/core/undo.js) : Ctrl+Z annule, Ctrl+Y rétablit, même fenêtre
  //    ouverte (la pile ignore le clavier derrière une fenêtre : `onAttachmentKeys` le reprend pour ces seuls pas) ;
  //  - la ligne du fichier devient « <nom> retiré · Annuler » à la MÊME place (aucune hauteur en plus) : un bouton remet le fichier (annulation de la pile si ce
  //    retrait est le dernier pas, sinon réécriture de la liste avec le fichier) ; un refus d'écriture dit la raison exacte sur la ligne, avec « Réessayer » ;
  //  - les messages de la page (toast) passent DERRIÈRE la fenêtre : tout se dit sur la ligne elle-même.
  // Un fichier = un objet { id, name, url, state: ok | removing | removed | failed, entry (dernier pas de la pile qui l'a touché), kind (remove | restore : ce que ce pas a fait), error } ;
  // `container._cpItems` garde l'ordre d'origine.
  const ATTACHMENT_LABEL_MAX = 70;
  const cutText = (value, max) => { const t = text(value).replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };

  function attachmentRow(item, canRemove, busy) {
    const id = item.id, name = esc(item.name);
    const lock = busy ? ` disabled title="${global.CoreUtils.BUSY}"` : '';
    if (item.state === 'removing') {
      return `<span class="cp-attachment is-gone" data-cp-attachment="${id}" role="status"><span class="cp-attachment-name" title="${name}">${name}</span><span class="cp-attachment-state">retrait en cours…</span></span>`;
    }
    if (item.state === 'removed') {
      const failed = Boolean(item.error);
      return `<span class="cp-attachment ${failed ? 'is-failed' : 'is-gone'}" data-cp-attachment="${id}" role="${failed ? 'alert' : 'status'}">` +
        `<span class="cp-attachment-name" title="${name}">${name}</span>` +
        `<span class="cp-attachment-state"${failed ? ` title="${esc(item.error)}"` : ''}>${failed ? `remise impossible : ${esc(item.error)}` : 'retiré'}</span>` +
        `<button type="button" class="cp-attachment-undo" data-cp-attachment-undo="${id}"${lock}>${failed ? 'Réessayer' : 'Annuler'}</button></span>`;
    }
    if (item.state === 'failed') {
      return `<span class="cp-attachment is-failed" data-cp-attachment="${id}" role="alert"><span class="cp-attachment-name" title="${name}">${name}</span>` +
        `<span class="cp-attachment-state" title="${esc(item.error)}">retrait impossible : ${esc(item.error)}</span>` +
        `<button type="button" class="cp-attachment-undo" data-cp-attachment-remove="${id}"${lock}>Réessayer</button></span>`;
    }
    return `<span class="cp-attachment" data-cp-attachment="${id}"><a href="${esc(item.url)}" class="cp-attachment-link" data-attachment-id="${id}" target="_blank" rel="noopener" title="${name}">${name}</a>` +
      (canRemove ? `<button type="button" class="cp-attachment-x" data-cp-attachment-remove="${id}" title="Retirer de la fiche (annulable : Ctrl+Z)" aria-label="Retirer ${name}"${lock}>×</button>` : '') + '</span>';
  }

  // Redessine la liste ; `focusSelector` : l'élément qui reprend le focus (le bouton cliqué a disparu avec l'ancien rendu).
  function paintAttachments(container, focusSelector) {
    const items = container._cpItems || [];
    if (!items.length) { container.innerHTML = '<span class="cp-attachments-empty">Aucun fichier.</span>'; return; }
    const canRemove = Boolean(container._cpAttachmentCell && container._cpAttachmentCell.rowId);
    container.innerHTML = items.map(item => attachmentRow(item, canRemove, container._cpBusy)).join('');
    const target = focusSelector && container.querySelector(focusSelector);
    if (target) target.focus();
  }

  // Le pas que l'écriture vient de poser sur la pile (le dernier, s'il touche bien CETTE cellule et date d'après `since`) : sans lui, rien n'est annulable par Ctrl+Z.
  function ownUndoEntry(cell, since) {
    const top = global.CoreUndo && global.CoreUndo.top && global.CoreUndo.top();
    if (!top || top.barrier || !(top.last >= since)) return null;
    const mine = (top.ops || []).some(op => op.table === cell.tableId && Number(op.id) === Number(cell.rowId) && op.after && Object.prototype.hasOwnProperty.call(op.after, cell.colId));
    return mine ? top : null;
  }

  // Écrit la liste de fichiers de la cellule (par le numéro de ligne), puis fait suivre la fiche ouverte et les pages (Kanban, Administratif…).
  async function writeAttachmentList(container, ids, label) {
    const cell = container._cpAttachmentCell;
    const since = Date.now();
    await updateRecord(cell.tableId, cell.rowId, { [cell.colId]: global.CoreAttachments.encode(ids) }, { undo: { label: cutText(label, 120) } });
    const modal = container.closest && container.closest('#cp-project-modal');
    if (modal && modal._projectRecord && Number(modal._projectRecord.id) === Number(cell.rowId)) modal._projectRecord[cell.colId] = global.CoreAttachments.encode(ids);
    try { global.dispatchEvent(new CustomEvent('project-created', { detail: { source: 'piece-jointe' } })); } catch (err) { /* aucun écouteur */ }
    return ownUndoEntry(cell, since);
  }

  const failureText = (err, cell) => {
    const reason = global.CoreUtils && global.CoreUtils.failureReason ? global.CoreUtils.failureReason(err, { what: 'retrait d\'une pièce jointe', table: cell.tableId, columns: [cell.colId] }) : '';
    return text(reason || (err && err.message) || err || 'erreur inconnue');
  };
  const attachmentTitle = container => text(container.dataset && container.dataset.cpLabel) || 'Pièce jointe';

  async function removeAttachment(container, id) {
    const items = container._cpItems || [], cell = container._cpAttachmentCell;
    const item = items.find(entry => entry.id === id);
    if (!item || !cell || !cell.rowId || container._cpBusy || (item.state !== 'ok' && item.state !== 'failed')) return;
    const remaining = items.filter(entry => entry.id !== id && entry.state !== 'removed').map(entry => entry.id);
    container._cpBusy = true;
    item.state = 'removing'; item.error = '';
    paintAttachments(container);
    let entry = null, error = null;
    try { entry = await writeAttachmentList(container, remaining, `${attachmentTitle(container)} : « ${item.name} » retiré`); } catch (err) { error = err; }
    container._cpBusy = false;
    if (container._cpItems !== items) return; // la fiche s'est rouverte sur un autre projet pendant l'écriture : rien à redessiner ici
    if (error) {
      item.state = 'failed'; item.error = failureText(error, cell);
      console.warn('Retrait de la pièce jointe impossible :', item.error);
      paintAttachments(container, `[data-cp-attachment-remove="${id}"]`);
      return;
    }
    item.state = 'removed'; item.error = ''; item.entry = entry; item.kind = 'remove';
    paintAttachments(container, `[data-cp-attachment-undo="${id}"]`);
  }

  // « Annuler » sur la ligne d'un fichier retiré : si son retrait est le dernier pas de la pile, c'est un vrai Ctrl+Z (Ctrl+Y le retirera de nouveau) ;
  // sinon (d'autres changements ont suivi, ou la pile n'a pas gardé ce pas) la liste est réécrite avec le fichier, à sa place d'origine : un nouveau pas, lui aussi annulable.
  async function restoreAttachment(container, id) {
    const items = container._cpItems || [], cell = container._cpAttachmentCell;
    const item = items.find(entry => entry.id === id);
    if (!item || !cell || container._cpBusy || item.state !== 'removed') return;
    container._cpBusy = true;
    item.error = '';
    paintAttachments(container);
    try {
      const undoApi = global.CoreUndo;
      if (item.entry && item.kind === 'remove' && undoApi && undoApi.top && undoApi.top() === item.entry) {
        const result = await undoApi.undo();
        if (result && result.ok) { flipAttachmentEntry(item.entry, 'undo'); return; }
      }
      const ids = items.filter(entry => entry.state !== 'removed' || entry.id === id).map(entry => entry.id);
      item.entry = await writeAttachmentList(container, ids, `${attachmentTitle(container)} : « ${item.name} » remis`);
      item.kind = 'restore'; item.state = 'ok'; item.error = '';
    } catch (err) {
      item.error = failureText(err, cell);
      console.warn('Remise de la pièce jointe impossible :', item.error);
    } finally {
      container._cpBusy = false;
      if (container._cpItems === items) paintAttachments(container, `[data-cp-attachment-${item.state === 'ok' ? 'remove' : 'undo'}="${id}"]`);
    }
  }

  function wireAttachmentRemoval(container) {
    if (container._cpRemovalWired) return;
    container._cpRemovalWired = true;
    container.addEventListener('click', event => {
      const target = event.target;
      const remove = target.closest && target.closest('[data-cp-attachment-remove]');
      if (remove && container.contains(remove)) { event.preventDefault(); removeAttachment(container, Number(remove.dataset.cpAttachmentRemove)); return; }
      const restore = target.closest && target.closest('[data-cp-attachment-undo]');
      if (restore && container.contains(restore)) { event.preventDefault(); restoreAttachment(container, Number(restore.dataset.cpAttachmentUndo)); }
    });
  }

  // Un pas de la pile défait ou rétabli (Ctrl+Z / Ctrl+Y, bouton « Annuler » d'une ligne) : les lignes dont le retrait est CE pas suivent, sans relire Grist.
  function flipAttachmentEntry(entry, direction) {
    if (!entry || !global.document) return;
    global.document.querySelectorAll('.cp-attachments').forEach(container => {
      let changed = false;
      (container._cpItems || []).forEach(item => {
        if (item.entry !== entry) return;
        // Défaire un retrait remet le fichier ; défaire une remise le retire de nouveau (et inversement pour rétablir).
        const inCell = (direction === 'undo') === (item.kind !== 'restore');
        if (inCell && item.state === 'removed') { item.state = 'ok'; item.error = ''; changed = true; }
        else if (!inCell && item.state === 'ok') { item.state = 'removed'; item.error = ''; changed = true; }
      });
      if (changed) paintAttachments(container);
    });
  }
  let attachmentUndoWatched = false;
  function watchAttachmentUndo() {
    if (attachmentUndoWatched || !global.CoreUndo || !global.CoreUndo.onApplied) return;
    attachmentUndoWatched = true;
    global.CoreUndo.onApplied(({ direction, entry }) => flipAttachmentEntry(entry, direction));
  }

  // La pile commune ignore Ctrl+Z derrière une fenêtre ouverte (elle ne défait pas « par-dessus » une fiche). Pour les seuls retraits de pièces jointes faits DANS cette fiche, la fiche
  // reprend la touche : Ctrl+Z (ou Cmd+Z) remet le fichier si son retrait est le dernier pas, Ctrl+Y / Ctrl+Maj+Z le retire de nouveau. Un champ de saisie garde son annuler natif.
  const isTypingTarget = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(el.type || '')));
  function onAttachmentKeys(event) {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = String(event.key || '').toLowerCase();
    const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : (key === 'y' && !event.shiftKey ? 'redo' : null);
    const undoApi = global.CoreUndo;
    if (!direction || !undoApi || !undoApi.top || !undoApi.state) return;
    const modal = global.document.getElementById('cp-project-modal');
    if (!modal || modal.classList.contains('cp-hidden')) return;
    if (isTypingTarget(event.target) || isTypingTarget(global.document.activeElement)) return;
    // Une autre fenêtre ouverte par-dessus la fiche (visionneuse de PDF…) garde la main ; les fenêtres fermées (classe cp-hidden, attribut hidden) ne comptent pas.
    if (Array.from(global.document.querySelectorAll('[aria-modal="true"]')).some(el => !modal.contains(el) && !el.closest('.cp-hidden, [hidden]') && el.getClientRects().length > 0)) return;
    const wanted = direction === 'undo' ? undoApi.top() : (undoApi.state().redo || []).slice(-1)[0];
    if (!wanted) return;
    const mine = Array.from(modal.querySelectorAll('.cp-attachments')).some(container => (container._cpItems || []).some(item => item.entry && (direction === 'undo' ? item.entry === wanted : item.entry.id === wanted.id)));
    if (!mine) return;
    event.preventDefault();
    if (direction === 'undo') undoApi.undo(); else undoApi.redo();
  }
  if (global.document) global.document.addEventListener('keydown', onAttachmentKeys);

  // Un clic sur le nom d'une pièce jointe PDF l'affiche dans la visionneuse du widget
  // (js/components/pdf-viewer.js) au lieu d'ouvrir un onglet : l'adresse Grist de la pièce jointe
  // force le téléchargement. Le lien garde son href (clic droit « enregistrer », Ctrl/Maj/clic
  // milieu = comportement du navigateur) ; un fichier qui n'est visiblement pas un PDF, ou une
  // visionneuse absente, laissent le lien faire son travail habituel. Le fichier est lu avec le
  // jeton (CoreAttachments.fetchBytes) ; l'icône « télécharger » de la visionneuse garde le
  // téléchargement. Un seul écouteur par conteneur : la liste est redessinée à chaque ouverture.
  function wireAttachmentViewer(container) {
    if (container._cpViewerWired) return;
    container._cpViewerWired = true;
    container.addEventListener('click', event => {
      const link = event.target.closest && event.target.closest('a.cp-attachment-link[data-attachment-id]');
      if (!link || !container.contains(link) || event.defaultPrevented) return;
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (!global.PdfViewer || !global.CoreAttachments) return;
      const name = link.textContent.trim();
      const extension = /\.([a-z0-9]{1,6})$/i.exec(name);
      if (extension && extension[1].toLowerCase() !== 'pdf') return;
      event.preventDefault();
      const id = Number(link.dataset.attachmentId);
      const cell = container._cpAttachmentCell || null;
      global.PdfViewer.open({
        title: name,
        load: () => global.CoreAttachments.fetchBytes(id, cell),
        onDownload: () => global.CoreAttachments.open(id, cell),
        opener: link
      });
    });
  }

  // Appelée aussi bien en édition (record renseigné) qu'à l'ouverture en création : dans
  // ce dernier cas record est null et valueOf()/setRef() (via l'enchaînement record?.[...])
  // renvoient alors systématiquement des valeurs vides, ce qui vide la modale au lieu de
  // laisser les champs du dernier projet ouvert (la modale est réutilisée, pas recréée).
  function populateModal(m, refs, record) {
    const set = (id, names) => { const el = m.querySelector('#' + id); if (el) el.value = text(valueOf(record, names)); };
    const setDate = (key) => { const el = m.querySelector('#cp-' + key); if (el) global.DateInput.setIso(el, dateInputValue(valueOf(record, [key]))); };

    set('cp-Projet', ['Projet']);
    set('cp-Acronyme', ['Acronyme']);
    // Un statut absent de la liste fixe (valeur saisie dans Grist, ancienne valeur) doit rester
    // sélectionnable : sans option correspondante, la liste se vide et l'enregistrement effacerait le
    // statut du projet, même pour une simple correction de commentaire.
    const statutSelect = m.querySelector('#cp-statut');
    if (statutSelect) {
      statutSelect.querySelectorAll('option[data-cp-extra]').forEach(option => option.remove());
      const statut = text(valueOf(record, ['Statut_operationnel_projet', 'Statut opérationnel', 'Statut']));
      if (statut.trim() && !Array.from(statutSelect.options).some(option => option.value === statut)) {
        const extra = document.createElement('option');
        extra.value = statut;
        extra.textContent = statut;
        extra.dataset.cpExtra = '1';
        statutSelect.appendChild(extra);
      }
    }
    set('cp-statut', ['Statut_operationnel_projet', 'Statut opérationnel', 'Statut']);
    m._renderStatusDot();
    set('cp-comment', ['comentaire_general_Suivi_projet', 'commentaire_general_Suivi_projet']);
    set('cp-Periode', ['Periode']);
    set('cp-Commentaire_ligne_OPE', ['Commentaire_ligne_OPE']);
    ['Date_limite_financement', 'Date_debut_Projet', 'Date_de_fin_Projet'].forEach(setDate);

    setRef(refs.programme, valueOf(record, ['Programme']), 'Programmes', ['Programme']);
    // Type de projet hors liste (04/12/2026, Antoine : les postes de technicien saisis à la main en « Ingénierie renouvellement » sont revenus en « Projet ») : `select.value = x` sans option correspondante
    // donne '', et `collectFields` écrivait alors « Projet » à la place : le moindre enregistrement de la fiche effaçait un Type que la liste fixe ne connaît pas (autre graphie, autre casse, valeur ajoutée dans
    // Grist). La valeur déjà enregistrée est donc gardée comme option (et puce) ; seule une case vide reste « Projet ».
    const typeSelect = refs.type.input;
    typeSelect.querySelectorAll('option[data-cp-extra]').forEach(option => option.remove());
    refs.type.setOptions(typeOptions());
    const typeNow = text(valueOf(record, ['Type_projet'])).trim();
    if (typeNow && !Array.from(typeSelect.options).some(option => option.value === typeNow)) {
      const extra = document.createElement('option');
      extra.value = typeNow; extra.textContent = typeNow; extra.dataset.cpExtra = '1';
      typeSelect.appendChild(extra);
    }
    setRef(refs.type, valueOf(record, ['Type_projet']), '__choice__');
    refs.type.render();
    setRef(refs.Projet_Parent, valueOf(record, [PARENT_COLUMN]), 'Projets', ['Acronyme', 'Projet']);
    refs._syncParent();
    const refTables = { Porteur_1: 'Annuaire', Porteur_2: 'Annuaire', Porteur_3: 'Annuaire', VP_porteur_signataire_notif: 'Annuaire', Accompagnateur: 'Annuaire', Instance_ratachee: 'Suivi_Instance' };
    Object.keys(refTables).forEach(k => setRef(refs[k], valueOf(record, [k]), refTables[k], ['nom_et_Prenom', 'Prenom', 'NOM', 'Nom', 'name', 'Acronyme', 'Nom_complet']));
    refs._refreshEmailNotes();
    // Reversement : l'état vient des lignes OPE choisies (Reverse_a_partenaire[_2], Reversement_tranche_*), relu à chaque ouverture ; rien n'est encore touché ni partagé.
    m._rv = { touched: false, multi: {} };
    refs._opes.forEach(resetReversementCard);
    setRef(refs.Ligne_OPE, valueOf(record, ['Ligne_OPE']), 'Lignes_OPE', ['N_OPE']);
    refs._refreshInstalleChez();
    refs._setOpeAction(text(valueOf(record, ['Action_Ligne_OPE_a_faire'])));
    refs._opes[0].setBailleur(valueOf(record, ['Bailleur'])); // colonne absente ou vide : InnovationS par défaut
    // OPE 2 à 4 : une carte par OPE que le projet porte déjà, toutes déployées comme l'OPE 1 (demande d'Antoine du 24/11/2026).
    refs._clearExtraCards();
    refs._opes[0].setOpen(true);
    for (let rank = 2; rank <= global.CoreOpes.count(record); rank += 1) {
      const card = refs._addOpeCard(true);
      const ope = global.CoreOpes.read(record, rank);
      setRef(card.ref, ope.ligneIds[0] || 0, 'Lignes_OPE', ['N_OPE']);
      card.refresh();
      card.setAction(ope.action);
      card.setBailleur(ope.bailleur);
      card.comment.value = ope.comment;
    }
    const conventionEnabled = valueOf(record, ['Convention_de_reversement']);
    const conventionCheck = m.querySelector('#cp-Convention_de_reversement');
    if (conventionCheck) conventionCheck.checked = Boolean(conventionEnabled === true || conventionEnabled === 1 || conventionEnabled === 'true');
    refs._refreshBudgetConventionNotice();
    set('cp-Description_rapide_projet', ['Description_rapide_projet']);
    refs.Partenaire_s_convention_reversement.wrap._setIds(valueOf(record, ['Partenaire_s_convention_reversement']));

    // Toutes les années (2026 à 2029) de toutes les OPE, lues dans les colonnes de montants : Montant_attribue_Total (formule Grist) n'est fiable que pour
    // l'OPE 1 et 2026-2028 tant que le widget ne l'a pas adaptée (js/core/ope-totals.js), et l'additionner ensuite compterait ces montants deux fois.
    // Sans colonnes de montants lues (jeu de données réduit), on retombe sur la formule.
    const total = global.CoreOpes.YEARS.reduce((sum, year) => sum + global.CoreOpes.yearAmount(record, year), 0) ||
        (Number(valueOf(record, ['Montant_attribue_Total'])) || 0),
      savedP1 = valueOf(record, ['Convention_montant_partenaire_1']),
      savedP2 = valueOf(record, ['Convention_montant_partenaire_2']);
    // Un montant enregistré à exactement 0 est le cas par défaut (jamais renseigné) et
    // ne doit pas être traité comme une saisie manuelle, sans quoi le champ reste bloqué
    // à 0 au lieu de reprendre le total du budget à l'ouverture de la fiche.
    const hasP1 = savedP1 !== '' && savedP1 !== null && savedP1 !== undefined && Number(savedP1) !== 0,
      hasP2 = savedP2 !== '' && savedP2 !== null && savedP2 !== undefined && Number(savedP2) !== 0;
    m._conventionPartner1Manual = hasP1;
    m._conventionPartner2Manual = hasP2;
    m.querySelector('#cp-Convention_montant_partenaire_1').value = hasP1 ? text(savedP1) : String(total);
    m.querySelector('#cp-Convention_montant_partenaire_2').value = hasP2 ? text(savedP2) : String(total - (Number(m.querySelector('#cp-Convention_montant_partenaire_1').value) || 0));
    refs.Action_Ligne_OPE_a_faire.dispatchEvent(new Event('change'));

    // « Sans masse » et les années d'avant 2026 ou d'après 2029 ne s'ajoutent aux tableaux que s'ils portent un montant (sans fiche : le tableau habituel).
    refs._opes.forEach(card => card.setShape(global.CoreOpes.gridShape(record, card.rank)));
    m.querySelectorAll('[data-fin]').forEach(input => { input.value = normaliseBudgetValue(record?.[input.dataset.fin]); });
    refs._refreshOpeUi();
    refs._cofin.render(record);

    Object.entries(refs._attachmentsEls).forEach(([col, container]) => {
      const cell = record?.id ? { tableId: 'Projets', colId: col, rowId: record.id } : null;
      renderAttachments(container, attachmentIds(valueOf(record, [col])), cell);
    });
  }

  // Montants des deux partenaires de la convention de reversement (Numeric) : écrits seulement avec la convention.
  const CONVENTION_AMOUNTS = ['Convention_montant_partenaire_1', 'Convention_montant_partenaire_2'];

  // Audit E1 (15/12/2026) : en MODIFICATION, « Enregistrer » n'envoie que les colonnes dont la valeur a changé depuis l'ouverture de la fiche (`m._baseline` : ce que collectFields rendait
  // juste après le remplissage). Avant, les 39 colonnes partaient pour une description changée : un montant s'écrivait sans saisie, une fiche restée ouverte pendant un « Écrire » de
  // l'import remettait ses anciennes valeurs de budget, et le message Ctrl+Z listait trente colonnes. Une colonne que la fiche n'avait pas au départ (convention cochée depuis, OPE retirée)
  // se compare à ce que Grist porte déjà : une valeur vide sur une case déjà vide n'est pas une modification. Sans point de départ (ne devrait pas arriver), tout part, comme avant.
  const sameValue = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const isBlankValue = value => value === null || value === undefined || value === '' || value === 0 || value === false || (Array.isArray(value) && (value.length === 0 || (value.length === 1 && value[0] === 'L')));
  function changedFields(m, fields) {
    const base = m._baseline, record = m._projectRecord || {};
    if (!base) return fields;
    const out = {};
    Object.keys(fields).forEach(col => {
      const value = fields[col];
      if (col in base) { if (!sameValue(value, base[col])) out[col] = value; return; }
      const stored = record[col];
      if (!(isBlankValue(value) && isBlankValue(stored)) && !sameValue(value, stored)) out[col] = value;
    });
    return out;
  }
  function safeCollect(m, refs) { try { return JSON.parse(JSON.stringify(collectFields(m, refs))); } catch (err) { return null; } }

  function collectFields(m, refs) {
    const get = id => m.querySelector('#' + id)?.value.trim() || '';
    const fields = {
      Programme: Number(refs.programme.input.dataset.id),
      Projet: get('cp-Projet'),
      Acronyme: get('cp-Acronyme'),
      Type_projet: refs.type.input.value || 'Projet',
      Statut_operationnel_projet: get('cp-statut'),
      comentaire_general_Suivi_projet: get('cp-comment'),
      Porteur_1: Number(refs.Porteur_1.input.dataset.id),
      Porteur_2: Number(refs.Porteur_2.input.dataset.id) || null,
      Porteur_3: Number(refs.Porteur_3.input.dataset.id) || null,
      VP_porteur_signataire_notif: Number(refs.VP_porteur_signataire_notif.input.dataset.id) || null,
      Accompagnateur: Number(refs.Accompagnateur.input.dataset.id) || null,
      Instance_ratachee: Number(refs.Instance_ratachee.input.dataset.id) || null,
      Date_limite_financement: dateFieldValue(refs.Date_limite_financement),
      Date_debut_Projet: dateFieldValue(refs.Date_debut_Projet),
      Date_de_fin_Projet: dateFieldValue(refs.Date_de_fin_Projet),
      // Ligne_OPE est une ReferenceList côté Grist : même format que
      // Partenaire_s_convention_reversement ci-dessous (['L'] vide, ['L', id] renseigné),
      // jamais un id nu qui serait rejeté ou mal réinterprété à la relecture.
      Ligne_OPE: refs.Ligne_OPE.input.dataset.id ? ['L', Number(refs.Ligne_OPE.input.dataset.id)] : ['L'],
      Action_Ligne_OPE_a_faire: refs.Action_Ligne_OPE_a_faire.value,
      Commentaire_ligne_OPE: get('cp-Commentaire_ligne_OPE'),
      Convention_de_reversement: m.querySelector('#cp-Convention_de_reversement').checked,
      Partenaire_s_convention_reversement: ['L', ...refs.Partenaire_s_convention_reversement.ids],
      Description_rapide_projet: get('cp-Description_rapide_projet')
    };
    // Audit E1 (15/12/2026) : les montants des partenaires de la convention n'existent que dans une convention. Sans la case cochée, le total du budget que la fiche affiche par défaut
    // dans ces champs n'est PAS une saisie et ne s'écrit jamais (il passait de 0 au total du budget sur des projets sans convention).
    if (fields.Convention_de_reversement) CONVENTION_AMOUNTS.forEach((col, index) => { fields[col] = Number(m.querySelector(`#cp-Convention_montant_partenaire_${index + 1}`).value) || 0; });
    const saved = refs._opeCountToSave();
    const existingColumns = projectColumns(m._projectRecord);
    refs._opes.slice(0, saved).forEach(card => card.el.querySelectorAll('[data-fin]').forEach(i => {
      const column = i.dataset.fin, value = normaliseBudgetValue(i.value);
      // Une case « en plus » (sans masse, année d'avant 2026 ou d'après 2029) ne s'écrit que si elle a changé (ou, colonne formule, jamais) : un enregistrement qui n'y touche pas la laisse telle quelle.
      if (i.dataset.finExtra) {
        const before = m.dataset.mode === 'edit' ? normaliseBudgetValue(m._projectRecord?.[column]) : 0;
        if (value === before && (before !== 0 || !existingColumns.has(column) || m.dataset.mode !== 'edit')) return;
        if (global.CoreGrist?.isFormulaColumn?.('Projets', column)) return;
      }
      fields[column] = value;
    }));
    m.querySelectorAll('tbody tr[data-detail]').forEach(tr => fields[tr.dataset.detail] = tr.querySelector('th input').value);
    // OPE 2 à 4 : les montants viennent des [data-fin] ci-dessus ; la ligne, l'action et le commentaire se lisent sur chaque carte.
    // Bailleur de l'OPE 1 : colonne créée par le widget à l'enregistrement ; jamais écrite si elle n'existe pas (Grist refuserait tout l'enregistrement).
    if (projectColumns(m._projectRecord).has(global.CoreOpes.bailleurColumn(1))) fields[global.CoreOpes.bailleurColumn(1)] = refs._opes[0].bailleur.value;
    refs._opes.slice(1, saved).forEach(card => {
      const id = Number(card.ref.input.dataset.id);
      fields[global.CoreOpes.ligneColumn(card.rank)] = id ? ['L', id] : ['L'];
      fields[global.CoreOpes.actionColumn(card.rank)] = card.select.value;
      fields[global.CoreOpes.bailleurColumn(card.rank)] = card.bailleur.value;
      fields[global.CoreOpes.commentColumn(card.rank)] = card.comment.value.trim();
    });
    // OPE retirée (ou remontée d'un rang) : si ses colonnes existent déjà dans Grist, on les vide pour qu'aucune donnée ne reste.
    if (m.dataset.mode === 'edit') {
      const existing = projectColumns(m._projectRecord);
      for (let rank = saved + 1; rank <= global.CoreOpes.MAX; rank += 1) {
        global.CoreOpes.columnsOf(rank).concat(global.CoreOpes.extraColumnsOf(m._projectRecord, rank)).filter(col => existing.has(col) && !global.CoreGrist?.isFormulaColumn?.('Projets', col)).forEach(col => {
          fields[col] = col === global.CoreOpes.ligneColumn(rank) ? ['L'] : (/^c\d{4}_/.test(col) ? 0 : '');
        });
      }
    }
    // Le projet parent ne s'écrit que pour les Types qui en exigent un (et si la colonne existe et n'est pas une formule) : les autres Types gardent la colonne telle quelle.
    if (global.CoreProjectType.needsParent(fields.Type_projet) && parentWritable(m)) fields[PARENT_COLUMN] = Number(refs.Projet_Parent.input.dataset.id) || 0;
    Object.assign(fields, refs._cofin.collect());
    return fields;
  }

  // Colonnes de Projets qu'on sait exister : le schéma lu au démarrage, sinon les clés d'une ligne lue (celle qu'on modifie, ou la première).
  function projectColumns(record) {
    const known = new Set(global.CoreGrist?.knownColumns?.('Projets') || []);
    [record, rows('Projets')[0]].forEach(row => { if (row) Object.keys(row).forEach(key => known.add(key)); });
    return known;
  }

  // Crée la colonne Bailleur de l'OPE 1 quand elle manque (Choice, bulle d'aide). Au mieux : sans droit de structure l'enregistrement continue, le bailleur
  // n'est simplement pas enregistré (collectFields ne l'écrit que si la colonne existe) ; l'utilisateur en est prévenu une fois par session.
  let bailleurWarned = false;
  async function ensureBailleurColumn(m) {
    const missing = global.CoreOpes.missingBailleurColumn(projectColumns(m._projectRecord));
    if (!missing.length || !global.CoreGrist || typeof global.CoreGrist.ensureColumns !== 'function') return;
    try {
      await global.CoreGrist.ensureColumns('Projets', missing);
    } catch (error) {
      if (bailleurWarned) return;
      bailleurWarned = true;
      if (global.CoreUtils && global.CoreUtils.toastFailure) global.CoreUtils.toastFailure(error, 'Colonne Bailleur non créée : le bailleur n\'est pas enregistré', { what: 'création de la colonne Bailleur dans Projets', table: 'Projets' });
    }
  }

  // Reversement par OPE : ce que la modale inscrit SUR chaque ligne OPE choisie (Lignes_OPE, pas Projets) : le ou les établissements reversés (`Reverse_a_partenaire[_2]`) et les tranches de
  // versement (`Reversement_tranche_*`), seulement quand la convention est cochée. Rend [{ id, values }] : uniquement les lignes dont une valeur change (une ligne partagée avec un autre projet
  // n'est jamais réécrite pour rien).
  function reversementWrites(m, count) {
    const RV = global.OpeReversement;
    if (!RV || !m.querySelector('#cp-Convention_de_reversement').checked) return [];
    const st = reversementInputs(m), writes = [];
    m._refs._opes.slice(0, count).forEach((card, index) => {
      const id = cardLineId(card);
      if (!id) return;
      const row = st.state.rows[index];
      const rules = RV.tranches(row.amount, st.conventionTotal, card.tranches).map(tranche => tranche.rule);
      const values = Object.assign(RV.partnerValues(st.assignment.perCard[index]), RV.trancheValues(card.tranches, rules, iso => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 1000)));
      if (!reversementUnchanged(rows('Lignes_OPE').find(line => Number(line.id) === id), values)) writes.push({ id, values });
    });
    return writes;
  }
  // Les valeurs voulues sont-elles déjà celles de la ligne ? (vide = 0 = absent ; montants à 0,005 € près)
  function reversementUnchanged(line, values) {
    const RV = global.OpeReversement;
    return Object.keys(values).every(column => {
      const wanted = values[column] || null, raw = line ? line[column] : null;
      const stored = RV.PARTNER_COLUMNS.includes(column) ? (global.CoreOpes.refIds(raw)[0] || null) : (raw == null || raw === '' || Number(raw) === 0 ? null : Number(raw));
      return wanted === stored || (wanted != null && stored != null && Math.abs(wanted - stored) < 0.005);
    });
  }

  // Colonnes de Lignes_OPE (Reverse_a_partenaire[_2], Reversement_tranche_*) : créées par le widget au premier enregistrement qui en écrit une valeur, jamais pour un projet sans
  // reversement. Au mieux, comme le Bailleur : sans droit de structure l'enregistrement du projet n'est pas touché, le partenaire et les tranches ne sont simplement pas enregistrés ;
  // l'utilisateur en est prévenu une fois par session. Écrit ensuite, ligne par ligne, ce que reversementWrites a retenu.
  let reversementWarned = false;
  async function saveReversement(m, count) {
    const RV = global.OpeReversement;
    const writes = reversementWrites(m, count);
    if (!writes.length) return;
    const known = new Set(global.CoreGrist?.knownColumns?.('Lignes_OPE') || []);
    rows('Lignes_OPE').slice(0, 1).forEach(line => Object.keys(line).forEach(key => known.add(key)));
    const wanted = new Set();
    writes.forEach(write => Object.keys(write.values).forEach(column => { if (write.values[column]) wanted.add(column); }));
    const missing = RV.missingColumns(known, column => global.CoreGrist?.getColumnDescription?.('Lignes_OPE', column) || '', Array.from(wanted));
    try {
      if (missing.length) {
        if (!global.CoreGrist || typeof global.CoreGrist.ensureColumns !== 'function') throw new Error('Création de colonnes indisponible');
        await global.CoreGrist.ensureColumns('Lignes_OPE', missing);
        missing.forEach(def => known.add(def.id));
      }
    } catch (error) {
      if (!reversementWarned) {
        reversementWarned = true;
        if (global.CoreUtils && global.CoreUtils.toastFailure) global.CoreUtils.toastFailure(error, 'Colonnes du reversement non créées dans les lignes OPE : le partenaire et les tranches ne sont pas enregistrés', { what: 'création des colonnes Reverse_a_partenaire et Reversement_tranche dans Lignes_OPE', table: 'Lignes_OPE' });
      }
      return;
    }
    for (const write of writes) {
      const values = {};
      Object.keys(write.values).forEach(column => { if (known.has(column)) values[column] = write.values[column]; });
      if (!Object.keys(values).length) continue;
      try {
        await updateRecord('Lignes_OPE', write.id, values);
      } catch (error) {
        if (global.CoreUtils && global.CoreUtils.toastFailure) global.CoreUtils.toastFailure(error, 'Le projet est enregistré, mais pas le partenaire ni les tranches du reversement sur la ligne OPE', { what: `inscription du reversement sur la ligne OPE ${write.id}`, table: 'Lignes_OPE' });
        return;
      }
    }
  }

  // Crée dans Projets les colonnes des OPE 2 à `upTo` qui n'y sont pas encore (15 par OPE, bulles d'aide reprises de l'OPE 1).
  async function ensureOpeColumns(m, upTo) {
    const describe = col => global.CoreGrist?.getColumnDescription?.('Projets', col) || '';
    const missing = global.CoreOpes.missingColumns(projectColumns(m._projectRecord), upTo, describe);
    if (!missing.length) return;
    try {
      await global.CoreGrist.ensureColumns('Projets', missing);
    } catch (error) {
      // `cause` : le diagnostic d'accès classe l'erreur de Grist (droit « structure » refusé…) au lieu de ce texte d'enveloppe.
      throw Object.assign(new Error(`les colonnes ${upTo > 2 ? `des OPE 2 à ${upTo}` : 'de l\'OPE 2'} n'ont pas pu être créées dans la table Projets (${error.message}).`),
        { cause: error, gristAccess: { op: 'write', table: 'Projets', columns: missing.map(col => col.id), what: `création des colonnes ${upTo > 2 ? `des OPE 2 à ${upTo}` : 'de l\'OPE 2'} dans Projets` } });
    }
  }

  // Les colonnes de montants « en plus » qu'on s'apprête à écrire (une OPE qui change de rang emporte son « sans masse » et ses années anciennes) et que Projets n'a pas encore : créées d'abord,
  // jamais un enregistrement refusé par Grist pour une colonne absente.
  async function ensureExtraAmountColumns(m, fields) {
    const existing = projectColumns(m._projectRecord), describe = col => global.CoreGrist?.getColumnDescription?.('Projets', col) || '';
    // Seules les cases « en plus » : les colonnes 2026-2029 des trois masses ont leurs propres voies (2029 : totaux, rangs 2 à 4 : ensureOpeColumns).
    const missing = Object.keys(fields).filter(col => !existing.has(col) && !global.CoreOpes.isStandardColumn(col)).map(col => global.CoreOpes.amountDefinition(col, describe)).filter(Boolean);
    if (!missing.length) return;
    try {
      await global.CoreGrist.ensureColumns('Projets', missing);
    } catch (error) {
      throw Object.assign(new Error(`les colonnes de montants « sans masse » ou d'années anciennes n'ont pas pu être créées dans la table Projets (${error.message}).`),
        { cause: error, gristAccess: { op: 'write', table: 'Projets', columns: missing.map(col => col.id), what: 'création des colonnes de montants dans Projets' } });
    }
  }

  // Liste des champs obligatoires à la création (demande d'Antoine du 13/10/2026) — pas
  // à l'édition, pour ne jamais bloquer l'enregistrement d'une fiche déjà existante et
  // incomplète (beaucoup de projets réels n'ont pas encore ces champs renseignés).
  // L'ordre suit celui des onglets (TABS) : en cas de plusieurs champs manquants,
  // saveProject() bascule sur le premier onglet concerné en partant de la gauche.
  function validateRequiredFields(m, refs) {
    const get = id => m.querySelector('#' + id)?.value.trim() || '';
    const hasId = ref => !!(ref && ref.input && ref.input.dataset.id);
    const budgetTotal = () => [...m.querySelectorAll('[data-fin]')].reduce((sum, i) => sum + normaliseBudgetValue(i.value), 0);

    const checks = [
      { tab: 'general', label: 'Programme', ok: hasId(refs.programme) },
      { tab: 'general', label: 'Projet', ok: !!get('cp-Projet') },
      { tab: 'general', label: 'Acronyme', ok: !!get('cp-Acronyme') },
      { tab: 'general', label: 'Type de projet', ok: !!refs.type.input.value },
      { tab: 'general', label: 'Description rapide du projet', ok: !!get('cp-Description_rapide_projet') },
      { tab: 'porteurs', label: 'Porteur 1', ok: hasId(refs.Porteur_1) },
      { tab: 'porteurs', label: 'VP porteur', ok: hasId(refs.VP_porteur_signataire_notif) },
      { tab: 'porteurs', label: 'Accompagnateur', ok: hasId(refs.Accompagnateur) },
      // Email de chaque porteur retenu (1 à 3) : un porteur laissé vide n'est pas concerné (seul le porteur 1 est exigé, ci-dessus).
      ...PORTEUR_EMAIL_KEYS.filter(k => personWithoutEmail(refs[k])).map(k => ({
        tab: 'porteurs', label: `Email du porteur ${k.slice(-1)} (${refs[k].input.value.trim()})`, ok: false, email: true
      })),
      { tab: 'dates', label: 'Instance rattachée', ok: hasId(refs.Instance_ratachee) },
      { tab: 'dates', label: 'Date limite de financement', ok: !!global.DateInput.iso(refs.Date_limite_financement), dateKey: 'Date_limite_financement' },
      { tab: 'budget', label: 'Action ligne OPE', ok: !!refs.Action_Ligne_OPE_a_faire.value },
      { tab: 'budget', label: 'Budget (le total ne peut pas être à 0)', ok: budgetTotal() !== 0 }
    ];
    // Partenaire(s) et montant de convention ne sont exigés que si "Convention de
    // reversement" est activée — sinon ces champs n'ont pas de sens (la description rapide, elle, l'est toujours : onglet Général).
    if (m.querySelector('#cp-Convention_de_reversement').checked) {
      const conventionAmount = (Number(m.querySelector('#cp-Convention_montant_partenaire_1').value) || 0) +
        (Number(m.querySelector('#cp-Convention_montant_partenaire_2').value) || 0);
      checks.push({ tab: 'conventions', label: 'Partenaire(s) de convention', ok: refs.Partenaire_s_convention_reversement.ids.length >= 1 });
      checks.push({ tab: 'conventions', label: 'Montant de convention (ne peut pas être à 0)', ok: conventionAmount !== 0 });
    }
    // Le projet parent se choisit dans le DERNIER onglet (« Réattribution / Prolongation », 17/12/2026) : il vient donc en dernier, l'ordre des constats suit celui des onglets.
    if (global.CoreProjectType.needsParent(refs.type.input.value)) checks.push({ tab: 'suites', label: 'Projet parent', ok: hasId(refs.Projet_Parent) });
    return checks.filter(c => !c.ok);
  }

  // Projet parent (15/12/2026) : une prolongation, une réattribution ou un arrêt (« forcément un projet fils », Antoine) est toujours la suite ou le fils d'un projet qui existe. Le champ n'apparaît que
  // pour ces Types (CoreProjectType.needsParent) ; il est exigé à la création (validateRequiredFields → blockingIssue) et seulement signalé en orange à la modification, comme toute validation.
  // Le projet lui-même et ceux qui descendent de lui ne sont jamais proposés (une boucle). Pour les autres Types, la colonne n'est ni affichée ni écrite : un enregistrement ne la touche pas.
  // 17/12/2026 : le champ vit dans l'onglet « Réattribution / Prolongation » (le dernier), avec la famille du projet ; l'onglet Général n'en garde qu'un résumé d'une ligne (wireParentSummary).
  function wireParentField(m, refs, panel) {
    const PT = global.CoreProjectType, PC = global.ParentCheck;
    const exclude = row => {
      const self = Number(m._projectRecord && m._projectRecord.id) || 0;
      if (!self) return false;
      if (Number(row.id) === self) return true;
      return !!PC && PC.descendantsOf(self, rows('Projets')).has(Number(row.id));
    };
    refs.Projet_Parent = refField(panel, PARENT_COLUMN, 'Projets', { label: 'Projet parent', fields: ['Acronyme', 'Projet'], exclude, format: row => PT.withType(global.CoreUtils.projectName(row), row, rows('Projets')) }, true);
    refs.Projet_Parent.wrap.classList.add('cp-full', 'cp-parent');
    refs._syncParent = () => {
      refs.Projet_Parent.wrap.classList.toggle('cp-hidden', !PT.needsParent(refs.type.input.value));
      if (refs._refreshFamily) refs._refreshFamily();
    };
    // Un choix, une croix : la famille, la pastille de l'onglet et le résumé de Général suivent tout de suite.
    const baseSync = refs.Projet_Parent.input._cpRefSync;
    refs.Projet_Parent.input._cpRefSync = () => { baseSync(); if (refs._refreshFamily) refs._refreshFamily(); };
    refs.Projet_Parent.input.addEventListener('input', () => { if (refs._refreshFamily) refs._refreshFamily(); });
    refs.type.input.addEventListener('change', refs._syncParent);
    refs._syncParent();
  }

  // Résumé du projet parent dans l'onglet Général (17/12/2026) : une ligne, seulement pour les Types qui en exigent un ; « Modifier » / « Choisir » mène au champ, dans le dernier onglet.
  function wireParentSummary(m, refs, panel) {
    const box = document.createElement('div');
    box.className = 'cp-field cp-full cp-parent-sum cp-hidden';
    box.setAttribute('data-cp-parent-summary', '');
    box.setAttribute('role', 'status');
    box.onclick = event => {
      if (!event.target.closest('[data-cp-parent-edit]')) return;
      m._setActiveTab('suites');
      refs.Projet_Parent.input.focus();
    };
    panel.appendChild(box);
    refs._parentSummary = box;
  }

  // --- Onglet « Réattribution / Prolongation » (17/12/2026, Antoine : « un onglet dédié réattribution/prolongation dans la modale projet ») -----------------------------------------------------
  // Le projet parent, puis la famille du projet : le projet initial et toutes ses suites en arbre, une ligne = un fait (acronyme, décision, statut, fin de financement, budget). Les règles sont dans
  // CoreProjectFamily (js/core/project-family.js) : tout est LU dans Projets, l'onglet n'écrit rien d'autre que le projet parent (déjà écrit par « Enregistrer »).
  //  - une réattribution est un ajout de financement : son montant s'affiche « + 43 550 € » et le « Nouveau montant » (projet initial + réattributions) est dit une fois, sous le tableau ;
  //  - une prolongation montre la fin de financement qu'elle prolonge (celle de son parent), puis la sienne ;
  //  - « + Prolongation / + Réattribution / + Arrêt » ouvre la création d'une suite déjà rattachée à cette fiche (acronyme, titre, programme et parent repris), rien n'est écrit avant « Créer le projet ».
  const FAMILY_HELP = {
    title: 'Le projet initial et toutes ses suites : prolongations, réattributions, arrêts. Cliquer un nom ouvre sa fiche. Les montants sont ceux saisis dans Grist ; l\'attribué fait foi chez UB Invest.',
    end: 'Date limite de financement saisie dans chaque fiche. Une prolongation montre la date de son parent (celle qu\'elle prolonge), puis la sienne.',
    budget: 'Budget saisi dans la fiche (toutes OPE, toutes années). Une réattribution est un ajout de financement : son montant s\'ajoute à celui du projet initial (« Nouveau montant »).'
  };
  const FAMILY_ADD = [['prolongation', '+ Prolongation', 'Créer une prolongation de cette fiche'], ['reattribution', '+ Réattribution', 'Créer une réattribution de cette fiche'], ['arret', '+ Arrêt', 'Créer l\'arrêt de cette fiche']];
  const helpBubble = text => global.HelpTooltip.markup('Projets', '__famille_du_projet__', text);

  function wireFamilyTab(m, refs, panel) {
    const section = document.createElement('div');
    section.className = 'cp-fam';
    section.setAttribute('data-cp-family', '');
    section.innerHTML = `<div class="cp-fam-head"><h3>Parent et fils${helpBubble(FAMILY_HELP.title)}</h3><div class="cp-fam-add" data-cp-fam-add>` +
      FAMILY_ADD.map(([kind, label, title]) => `<button type="button" data-cp-fam-add-kind="${kind}" title="${esc(title)}">${esc(label)}</button>`).join('') + `</div></div>` +
      `<div class="cp-fam-confirm cp-hidden" data-cp-fam-confirm role="alert"><span>Cette fiche a des modifications non enregistrées.</span><button type="button" data-cp-fam-go>Abandonner et continuer</button><button type="button" data-cp-fam-stay>Rester ici</button></div>` +
      `<div class="cp-fam-body" data-cp-fam-body></div>`;
    panel.appendChild(section);
    refs._family = section;
    section.onclick = event => {
      const add = event.target.closest('[data-cp-fam-add-kind]');
      if (add) { guardUnsaved(m, refs, () => openFamilyMember(m, refs, add.dataset.cpFamAddKind)); return; }
      const open = event.target.closest('[data-fam-open]');
      if (open) {
        const row = rows('Projets').find(item => String(item.id) === String(open.dataset.famOpen));
        if (row) guardUnsaved(m, refs, () => global.ProjectModal.open(row, { tab: 'suites' }));
        return;
      }
      if (event.target.closest('[data-cp-fam-stay]')) { m._famPending = null; section.querySelector('[data-cp-fam-confirm]').classList.add('cp-hidden'); return; }
      if (event.target.closest('[data-cp-fam-go]')) { const go = m._famPending; m._famPending = null; section.querySelector('[data-cp-fam-confirm]').classList.add('cp-hidden'); if (go) go(); }
    };
    refs._refreshFamily = () => refreshFamily(m, refs);
  }

  // Ce que la fiche contient maintenant, sous la forme d'une ligne de Projets (Type, parent, dates, statut, budget saisis) : l'onglet montre ce qui sera enregistré.
  function familySelf(m, refs) {
    const PT = global.CoreProjectType, record = m._projectRecord;
    const type = refs.type.input.value || 'Projet';
    // Un Type sans parent ne touche pas la colonne : la fiche garde le parent déjà enregistré (jamais celui d'un champ caché).
    const parent = PT.needsParent(type) ? (Number(refs.Projet_Parent.input.dataset.id) || 0) : (record ? Number(record[PARENT_COLUMN]) || 0 : 0);
    const own = Object.assign({}, record || {}, {
      id: record ? record.id : 0,
      Acronyme: m.querySelector('#cp-Acronyme').value.trim(),
      Projet: m.querySelector('#cp-Projet').value.trim(),
      Type_projet: type,
      [PARENT_COLUMN]: parent,
      Date_limite_financement: global.DateInput.iso(refs.Date_limite_financement),
      Statut_operationnel_projet: m.querySelector('#cp-statut').value
    });
    const saved = refs._opeCountToSave();
    let budget = 0;
    refs._opes.slice(0, saved).forEach(card => card.el.querySelectorAll('[data-fin]').forEach(input => { budget += normaliseBudgetValue(input.value); }));
    return { self: own, selfBudget: budget };
  }

  function refreshFamily(m, refs) {
    const PF = global.CoreProjectFamily, PT = global.CoreProjectType;
    if (!PF || !refs._family || !refs.Date_limite_financement || !refs._opes) return;
    const { self, selfBudget } = familySelf(m, refs);
    const view = PF.build({ pool: rows('Projets'), self, selfBudget, decisions: rows('Suivi_Descisions_Instances') });
    m._family = view;
    const needs = PT.needsParent(self.Type_projet), missingParent = needs && !refs.Projet_Parent.input.dataset.id;
    // Pastille de l'onglet : orange « ! » si le parent manque, sinon le nombre de suites (bleu) ; rien sans suite.
    const badge = m.querySelector('[data-cp-tab="suites"] .cp-tab-count');
    if (badge) {
      badge.hidden = !missingParent && view.others === 0;
      badge.classList.toggle('is-warn', missingParent);
      badge.textContent = missingParent ? '!' : String(view.others);
      badge.setAttribute('aria-label', missingParent ? 'Projet parent à renseigner' : `${view.others} suite${view.others > 1 ? 's' : ''}`);
    }
    // Résumé de l'onglet Général.
    const box = refs._parentSummary;
    if (box) {
      box.classList.toggle('cp-hidden', !needs);
      box.innerHTML = refs.Projet_Parent.input.dataset.id
        ? `<span class="cp-ps-label">Projet parent</span><b>${esc(refs.Projet_Parent.input.value)}</b><button type="button" data-cp-parent-edit>Modifier</button>`
        : `<span class="cp-ps-todo">Projet parent à renseigner</span><button type="button" data-cp-parent-edit>Choisir</button>`;
    }
    // Un « À renseigner » orange dans le libellé du champ, tant que le parent manque (le même constat que la pastille, au bon endroit).
    let todo = refs.Projet_Parent.wrap.querySelector('.cp-fam-todo');
    if (missingParent && !todo) {
      todo = document.createElement('span');
      todo.className = 'cp-fam-todo';
      todo.textContent = 'À renseigner';
      refs.Projet_Parent.wrap.querySelector('label').appendChild(todo);
    } else if (!missingParent && todo) todo.remove();
    // Les boutons « + » : seulement sur une fiche enregistrée (une suite se rattache à une fiche qui existe).
    refs._family.querySelector('[data-cp-fam-add]').classList.toggle('cp-hidden', !m._projectRecord);
    refs._family.querySelector('[data-cp-fam-body]').innerHTML = familyHtml(view, needs && missingParent);
  }

  function familyHtml(view, orphan) {
    const PF = global.CoreProjectFamily, eur = global.CoreUtils.formatCurrency;
    if (view.others === 0) return `<p class="cp-fam-empty">${orphan ? 'Choisissez le projet parent pour voir sa famille.' : 'Pas encore de prolongation ni de réattribution.'}</p>`;
    const date = iso => (PF.frDate(iso) ? `<span class="cp-fam-date">${esc(PF.frDate(iso))}</span>` : '<span class="cp-fam-none">—</span>');
    const rowsHtml = view.lines.map(line => {
      const tag = line.tag ? `<small class="type-tag is-${esc(line.tagKind || 'typed')}" title="${esc(line.tagTitle)}">${esc(line.tag)}</small>` : '';
      const name = line.current ? `<b>${esc(line.name)}</b> <span class="cp-fam-here">${line.isNew ? 'Nouvelle' : 'Cette fiche'}</span>` : `<button type="button" class="cp-fam-link" data-open-project="${line.id}" data-fam-open="${line.id}">${esc(line.name)}</button>`;
      const decision = line.decision.number || line.decision.date
        ? `<span class="cp-fam-num">${esc(line.decision.number || '—')}</span>${line.decision.date ? `<span class="cp-fam-date">${esc(PF.frDate(line.decision.date))}</span>` : ''}`
        : '<span class="cp-fam-none">—</span>';
      const end = line.kind === 'prolongation'
        ? `${date(line.endFrom)} <span class="cp-fam-arrow" aria-hidden="true">→</span> <b>${line.endTo ? esc(PF.frDate(line.endTo)) : '—'}</b>`
        : date(line.endTo);
      const endTitle = line.kind === 'prolongation' ? ` title="${esc(`Fin de financement : ${PF.frDate(line.endFrom) || 'non renseignée'} avant la prolongation, ${PF.frDate(line.endTo) || 'non renseignée'} avec elle`)}"` : '';
      const amount = !line.budget ? '<span class="cp-fam-none">—</span>' : (line.added ? `<span class="cp-fam-plus">+</span> <span class="cp-fam-eur">${esc(eur(line.budget))}</span>` : `<span class="cp-fam-eur">${esc(eur(line.budget))}</span>`);
      return `<tr class="${line.current ? (line.isNew ? 'is-new' : 'is-current') : ''}" data-fam-row="${line.id}">` +
        `<td class="cp-fam-name" style="--d:${line.depth}">${line.depth ? '<span class="cp-fam-branch" aria-hidden="true"></span>' : ''}${tag} ${name}</td>` +
        `<td class="cp-fam-dec">${decision}</td><td class="cp-fam-status">${line.status ? esc(line.status) : '<span class="cp-fam-none">—</span>'}</td>` +
        `<td class="cp-fam-end"${endTitle}>${end}</td><td class="cp-fam-amt">${amount}</td></tr>`;
    }).join('');
    const total = view.reattribution ? `<div class="cp-fam-total"><span>Nouveau montant</span><b class="cp-fam-eur">${esc(eur(view.reattribution.total))}</b></div>` : '';
    return `<div class="cp-fam-scroll"><table class="cp-fam-table"><colgroup><col><col class="cp-fam-c-dec"><col class="cp-fam-c-status"><col class="cp-fam-c-end"><col class="cp-fam-c-amt"></colgroup><thead><tr><th scope="col">Acronyme</th><th scope="col">Décision</th><th scope="col">Statut</th>` +
      `<th scope="col">Fin de financement${helpBubble(FAMILY_HELP.end)}</th><th scope="col" class="cp-fam-amt">Budget Grist${helpBubble(FAMILY_HELP.budget)}</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>${total}`;
  }

  // Une suite : la création d'un projet de ce Type, déjà rattaché à cette fiche (acronyme, titre complet, programme et parent repris ; le reste garde ses valeurs par défaut).
  function openFamilyMember(m, refs, kind) {
    const record = m._projectRecord;
    if (!record) return;
    const programmeId = Number(record.Programme && typeof record.Programme === 'object' ? record.Programme.id : record.Programme) || 0;
    global.ProjectModal.open(null, { prefill: { titre: text(record.Projet), acronyme: text(record.Acronyme), programmeId, typeProjet: kind, parentId: Number(record.id) } });
  }

  // Quitter cette fiche pour une autre (une suite, une ligne de la famille) ne perd JAMAIS une saisie : s'il y a des modifications non enregistrées (fiche déjà créée ; une création garde son brouillon),
  // une ligne le dit et propose d'abandonner ou de rester.
  // « Modifié » = ce qu'« Enregistrer » enverrait (changedFields : l'écart avec l'état d'ouverture, audit E1) : une seule définition, jamais deux qui divergent.
  function hasUnsavedChanges(m, refs) {
    if ((m.dataset.mode || 'create') !== 'edit') return false;
    try { return Object.keys(changedFields(m, collectFields(m, refs))).length > 0; } catch (err) { return true; }
  }
  function guardUnsaved(m, refs, proceed) {
    const confirmBar = refs._family.querySelector('[data-cp-fam-confirm]');
    if (!hasUnsavedChanges(m, refs)) { confirmBar.classList.add('cp-hidden'); proceed(); return; }
    m._famPending = proceed;
    confirmBar.classList.remove('cp-hidden');
  }
  const parentWritable = m => projectColumns(m._projectRecord).has(PARENT_COLUMN) && !global.CoreGrist?.isFormulaColumn?.('Projets', PARENT_COLUMN);

  // Même nom qu'une autre ligne de Projets (demande d'Antoine du 30/11/2026) : un projet peut avoir plusieurs lignes de même nom (prolongation, réattribution), ce n'est pas un
  // doublon. Sous le « Type de projet », une note n'apparaît que s'il y a doute (une autre ligne porte le même nom ou le même acronyme) : elle dit quelles lignes existent et, si la
  // ligne est de type « Projet », propose d'indiquer en un clic qu'il s'agit d'une prolongation ou d'une réattribution. Aucune place prise sans homonyme ; rien n'est bloqué.
  function wireHomonymNote(m, refs, panel) {
    const PT = global.CoreProjectType;
    const note = document.createElement('div');
    note.className = 'cp-field cp-full cp-homonym';
    note.id = 'cp-homonyms';
    note.setAttribute('role', 'status');
    note.hidden = true;
    panel.appendChild(note);
    const refresh = () => {
      note.hidden = true; note.textContent = '';
      if (!PT) return;
      const self = m._projectRecord;
      const probe = { id: self ? self.id : 0, Projet: m.querySelector('#cp-Projet').value, Acronyme: m.querySelector('#cp-Acronyme').value, Type_projet: refs.type.input.value };
      const pool = (global.CoreState && global.CoreState.getTable('Projets') || []).filter(row => !self || String(row.id) !== String(self.id));
      const others = PT.homonyms(probe, pool);
      if (!others.length) return;
      const kinds = others.map(other => `« ${CoreUtils.projectName(other)} » (${PT.label(other.Type_projet) || 'Projet'})`);
      const intro = document.createElement('p');
      const plain = PT.isPlain(probe.Type_projet);
      intro.textContent = `${others.length > 1 ? 'Des lignes portent' : 'Une ligne porte'} déjà ce nom : ${kinds.join(', ')}. ` +
        (plain ? 'Ce n\'est pas un doublon s\'il s\'agit d\'une prolongation ou d\'une réattribution : indiquez-le.' : `Cette ligne est ${PT.label(probe.Type_projet) === 'Prolongation' ? 'une prolongation' : (PT.label(probe.Type_projet) === 'Réattribution' ? 'une réattribution' : `de type « ${PT.label(probe.Type_projet)} »`)} : ce n'est pas un doublon.`);
      note.appendChild(intro);
      if (plain) {
        const row = document.createElement('div');
        row.className = 'cp-homonym-actions';
        [['prolongation', 'C\'est une prolongation'], ['reattribution', 'C\'est une réattribution']].forEach(([value, label]) => {
          const button = document.createElement('button');
          button.type = 'button'; button.dataset.homonymType = value; button.textContent = label;
          button.onclick = () => { refs.type.input.value = value; refs.type.input.dispatchEvent(new Event('change')); };
          row.appendChild(button);
        });
        note.appendChild(row);
      }
      note.hidden = false;
    };
    m._refreshHomonyms = refresh;
    ['#cp-Projet', '#cp-Acronyme'].forEach(selector => m.querySelector(selector).addEventListener('input', refresh));
    refs.type.input.addEventListener('change', refresh);
  }

  // TOUTES les validations de la modale passent par ici (règle d'Antoine, répétée : « bloquantes seulement à la création, en modification c'est juste en orange », 07/12/2026).
  // Quatre sortes : champs obligatoires (validateRequiredFields : Programme… Budget, email des porteurs, partenaire et montant de la convention), couverture de la convention par le
  // Fonctionnement, dates à moitié tapées, dates de versement des tranches à moitié tapées. Toute nouvelle validation s'ajoute ICI, jamais directement dans saveProject() : c'est ce qui garantit qu'en modification elle ne bloque pas
  // (tests/suite-project-modal-edition-jamais-bloquante.js déroule le pire cas et vérifie qu'aucune ne retient l'enregistrement).
  function collectIssues(m, refs) {
    return {
      missing: validateRequiredFields(m, refs),
      convention: conventionFonctionnementIssue(m),
      conventionSoft: conventionFonctionnementIssue(m, true),
      dates: invalidDateFields(m),
      tranches: invalidTrancheLabels(m)
    };
  }

  // Ce qui retient l'enregistrement : `{ text, tab, openOpe }` ou null. SEULE la création bloque ; en modification la réponse est toujours null, quoi qu'il manque.
  function blockingIssue(m, issues) {
    if ((m.dataset.mode || 'create') !== 'create') return null;
    if (issues.missing.length) {
      return {
        // Un email manquant ne se corrige pas dans le projet mais dans la fiche du porteur : on dit où (pastille « Compléter » de l'onglet Porteurs).
        text: `Champs obligatoires manquants : ${issues.missing.map(c => c.label).join(', ')}.` +
          (issues.missing.some(c => c.email) ? ' Pour un email : bouton « Compléter » à côté du porteur, dans l\'onglet Porteurs.' : ''),
        tab: issues.missing[0].tab,
        // L'action de l'OPE 1 se choisit dans sa carte : on la déploie si elle était repliée.
        openOpe: issues.missing.some(c => c.label === 'Action ligne OPE')
      };
    }
    if (issues.convention) return { text: issues.convention, tab: 'budget' };
    if (issues.dates.length) return { text: `Date non valide (jj/mm/aaaa attendu) : ${issues.dates.map(([, label]) => label).join(', ')}.`, tab: 'dates' };
    if (issues.tranches.length) return { text: `Date de versement non valide (jj/mm/aaaa attendu) : ${issues.tranches.join(' ; ')}.`, tab: 'budget' };
    return null;
  }

  // Modification d'un projet (demandes d'Antoine des 22/10 et 07/12/2026) : l'enregistrement n'est jamais bloqué ; un bandeau ORANGE (jamais rouge) liste ce qui manque ou cloche,
  // une ligne par sorte de constat. Recalculé à l'ouverture et à chaque clic sur « Enregistrer ». Une date à moitié tapée n'est pas écrite (la date de la fiche est conservée).
  function projectWarnings(m, refs) {
    const issues = collectIssues(m, refs);
    const badDates = issues.dates.map(([key]) => key);
    const lines = [];
    const missing = issues.missing.filter(c => !(c.dateKey && badDates.includes(c.dateKey))); // une date fausse n'est dite qu'une fois, par la ligne des dates
    if (missing.length) lines.push(`Champs obligatoires manquants : ${missing.map(c => c.label).join(', ')}.`);
    if (issues.conventionSoft) lines.push(issues.conventionSoft);
    if (issues.dates.length) lines.push(`Date non enregistrée (jj/mm/aaaa attendu) : ${issues.dates.map(([, label]) => label).join(', ')}.`);
    if (issues.tranches.length) lines.push(`Date de versement non enregistrée (jj/mm/aaaa attendu) : ${issues.tranches.join(' ; ')}.`);
    return lines;
  }

  function renderMissingBanner(m, refs) {
    const el = m.querySelector('#cp-project-warning');
    if (!el) return;
    el.replaceChildren(...projectWarnings(m, refs).map(line => {
      const row = document.createElement('div');
      row.textContent = line;
      return row;
    }));
  }

  // --- Brouillon (js/core/drafts.js) -----------------------------------------------------------------------------------------------------------------
  // Ce que la fiche contient, en texte JSON : les colonnes de Projets telles que l'enregistrement les écrirait (collectFields), plus ce qui n'y figure pas — l'état complet de
  // chaque carte OPE (partenaires et tranches du reversement, forme du tableau, carte repliée ou non), les intitulés des lignes du budget, l'onglet affiché.
  function draftSnapshot(m, refs) {
    if ((m.dataset.mode || 'create') !== 'create') return null;
    let fields = {};
    try { fields = collectFields(m, refs); } catch (err) { fields = {}; }
    // Le brouillon garde tout ce qui est saisi, convention cochée ou non (jamais de saisie perdue) : les montants de convention n'ont pas d'autre trace.
    CONVENTION_AMOUNTS.forEach((col, index) => { const input = m.querySelector(`#cp-Convention_montant_partenaire_${index + 1}`); if (input && !(col in fields)) fields[col] = Number(input.value) || 0; });
    const details = {};
    m.querySelectorAll('tbody tr[data-detail]').forEach(tr => { const input = tr.querySelector('th input'); if (input) details[tr.dataset.detail] = input.value; });
    return {
      v: 1,
      tab: m.dataset.activeTab || 'general',
      fields,
      opes: refs._opes.map(card => refs._readCardState(card)),
      details,
      conv: { p1: !!m._conventionPartner1Manual, p2: !!m._conventionPartner2Manual }
    };
  }
  // Le nom du brouillon dans la liste : l'acronyme, à défaut le titre complet (règle du widget : un projet se nomme par son acronyme).
  function draftTitle(snap) {
    const fields = (snap && snap.fields) || {};
    return global.CoreUtils.projectName({ Acronyme: fields.Acronyme, Projet: fields.Projet }, '');
  }
  function parseDraft(item) {
    try { const snap = JSON.parse(item && item.donnees); return snap && typeof snap === 'object' && snap.fields && typeof snap.fields === 'object' ? snap : null; } catch (err) { return null; }
  }
  // Ce que populateModal (qui relit les colonnes de Projets) ne restitue pas : les cartes OPE telles qu'elles étaient, les intitulés du budget, les montants de convention saisis à la main.
  function applyDraftExtras(m, refs, snap) {
    if (Array.isArray(snap.opes) && snap.opes.length) {
      refs._clearExtraCards();
      snap.opes.forEach((state, index) => refs._applyCardState(index === 0 ? refs._opes[0] : refs._addOpeCard(true), state));
    }
    Object.keys(snap.details || {}).forEach(detail => { const input = m.querySelector(`tbody tr[data-detail="${detail}"] th input`); if (input) input.value = snap.details[detail]; });
    if (snap.conv) { m._conventionPartner1Manual = !!snap.conv.p1; m._conventionPartner2Manual = !!snap.conv.p2; }
    refs._refreshOpeUi();
  }

  async function saveProject(m, refs) {
    const mode = m.dataset.mode || 'create', record = m._projectRecord;
    const issues = collectIssues(m, refs);
    const blocking = blockingIssue(m, issues);
    if (blocking) {
      m.querySelector('#cp-project-error').textContent = blocking.text;
      m._setActiveTab(blocking.tab);
      if (blocking.openOpe) refs._opes[0].setOpen(true);
      return;
    }
    if (mode === 'edit') renderMissingBanner(m, refs);
    m.querySelector('#cp-project-error').textContent = ''; // un échec précédent ne reste pas affiché pendant la nouvelle tentative
    // Un seul enregistrement à la fois : un second clic (ou Entrée) avant la réponse de Grist créerait
    // le projet en double, sans que rien ne le signale.
    if (m._saving) return;
    m._saving = true;
    const saveButton = m.querySelector('[data-cp-save]');
    global.CoreUtils.greyOut(saveButton, global.CoreUtils.BUSY);
    try {
      // Les colonnes des OPE 2 à 4 sont créées par le widget au premier enregistrement qui en a besoin (jamais pour un projet à une OPE).
      const opeCount = refs._opeCountToSave();
      if (opeCount > 1) {
        await ensureOpeColumns(m, opeCount);
        // Colonne affichée des colonnes référence des OPE 2 à 4 (sinon Grist y montre des numéros de ligne), y compris celles créées avant.
        await global.CoreOpes.ensureDisplays(opeCount);
      }
      // Totaux de Projets (formules Grist) additionnés sur 2029 et sur les OPE 2 à 4 existantes, pour un projet classique comme pour un projet à
      // plusieurs OPE ; au mieux (un refus ne bloque jamais l'enregistrement), une seule vérification par session.
      if (global.CoreOpeTotals) await global.CoreOpeTotals.adaptAndNotify(opeCount);
      await ensureBailleurColumn(m);
      let fields = collectFields(m, refs);
      // Modification : seules les colonnes changées depuis l'ouverture partent (audit E1) ; rien de changé = aucune écriture dans Projets.
      if (mode === 'edit') fields = changedFields(m, fields);
      await ensureExtraAmountColumns(m, fields);
      // Date à moitié tapée en modification : le champ n'est pas écrit (la date de la fiche reste ; l'écrire à null l'effacerait), le bandeau orange l'a dit.
      if (mode === 'edit') issues.dates.forEach(([key]) => delete fields[key]);
      if (mode === 'edit') { if (Object.keys(fields).length) await updateRecord('Projets', record.id, fields); }
      else await addRecord('Projets', fields);
      if (mode !== 'edit' && m._draft) m._draft.consumed();   // le projet existe : le brouillon a fini son travail
      // Le projet est enregistré : le partenaire et les tranches du reversement s'inscrivent ensuite sur les lignes OPE choisies (un refus ne défait jamais le projet).
      await saveReversement(m, opeCount);
      m.classList.add('cp-hidden');
      global.dispatchEvent(new CustomEvent('project-created'));
    } catch (e) {
      const box = m.querySelector('#cp-project-error');
      // Le brouillon garde la saisie ET la raison du refus ; le message porte de quoi régler (réessayer, copier la demande de droits, voir les droits) : jamais un refus sans geste.
      if (m._draft) m._draft.refused(e);
      global.CoreUtils.showErrorBox(box, e, mode === 'edit' ? 'Modification impossible' : 'Création impossible',
        { what: `${mode === 'edit' ? 'modification' : 'création'} du projet ${(m.querySelector('#cp-Acronyme') || {}).value || ''}`.trim(), table: 'Projets' });
      if (m._draft) m._draft.failureActions(box, e, () => saveProject(m, refs));
    } finally {
      m._saving = false;
      global.CoreUtils.greyOut(saveButton, '');
    }
  }

  // Insensible aux accents/casse : la fiche Annuaire peut porter "Étienne" ou
  // "Etienne" selon la saisie d'origine côté Grist.
  function normaliseName(v) {
    return text(v).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  }

  // Pré-remplissage VP porteur (création uniquement) : ne renvoie une personne que
  // si elle est identifiée sans ambiguïté (nom+prénom exacts, une seule fiche) —
  // sinon le champ reste vide plutôt que de pousser une mauvaise référence.
  function findDefaultVpPorteur() {
    const matches = rows('Annuaire').filter(r => normaliseName(r.NOM) === 'duguet' && normaliseName(r.Prenom) === 'etienne');
    return matches.length === 1 ? matches[0] : null;
  }

  // Le type d'instance (CTO Innovation, CTO FARE, Comité...) n'est pas chargé
  // directement : Suivi_Instance.Instance référence la table Instances, jamais
  // chargée par le widget (docs/grist_usage.md). La formule Nom l'embarque en
  // préfixe ("<type>#<numero> - <date>"), seul moyen côté client de le retrouver.
  function suiviInstanceType(row) {
    const nom = text(row?.Nom ?? row?.name);
    const idx = nom.indexOf('#');
    return normaliseName(idx === -1 ? nom : nom.slice(0, idx));
  }

  // Demande du 03/11/2026 : ne retenir que les instances CTO Innovation / CTO FARE
  // pour le pré-remplissage ci-dessous, jamais les autres types de comité.
  function isEligibleInstanceType(row) {
    const type = suiviInstanceType(row);
    return type === 'cto innovation' || type === 'cto fare';
  }

  // Pré-remplissage Instance rattachée (création uniquement) : la séance CTO Innovation / CTO FARE la plus PROCHE de la date du jour, passée OU à venir
  // (Antoine, 15/12/2026 : « peux-tu prendre le plus proche ? et pas forcément le suivant ? comme ça si rentré juste après un CTO ça reprend le bon »).
  // La distance se compte en jours entiers du calendrier (une séance d'aujourd'hui = 0, quelle que soit l'heure) ; à distance égale on prend la séance À VENIR (la
  // règle d'avant : elle peut encore recevoir le projet), puis, à même date, la première de la table. Suivi_Instance.date est un Grist Date() (timestamp Unix en
  // secondes, minuit UTC du jour), même convention que js/core/utils.js (gristDateToInput) ; les séances sans date sont ignorées. Fonction pure : `now` en paramètre (tests).
  function nearestCtoSeance(seances, now) {
    const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    const today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 1000;
    const dated = (seances || [])
      .filter(isEligibleInstanceType)
      .map(r => ({ row: r, date: Number(r.date), id: Number(r.id) }))
      .filter(x => Number.isFinite(x.date) && x.date !== 0)
      .map(x => ({ ...x, away: Math.abs(x.date - today), ahead: x.date >= today }));
    if (!dated.length) return null;
    dated.sort((a, b) => (a.away - b.away) || (Number(b.ahead) - Number(a.ahead)) || ((a.id || 0) - (b.id || 0)));
    return dated[0].row;
  }
  function findNearestInstance() {
    return nearestCtoSeance(rows('Suivi_Instance'), new Date());
  }

  // Création préremplie (Contrôle de gestion, 08/12/2026, Antoine : « « Créer le projet » : un bouton, pas « à la main » ») : titre complet, acronyme, programme et ligne OPE de l'export ; le reste garde ses
  // valeurs par défaut. Rien n'est écrit tant que « Créer le projet » n'est pas cliqué ; les champs restent modifiables.
  function applyPrefill(m, pre) {
    const set = (id, value) => { const el = m.querySelector('#' + id); if (el && value != null && String(value) !== '') el.value = String(value); };
    set('cp-Projet', pre.titre);
    set('cp-Acronyme', pre.acronyme);
    if (pre.programmeId) setRef(m._refs.programme, pre.programmeId, 'Programmes', ['Programme']);
    if (pre.ligneId && m._refs.Ligne_OPE) setRef(m._refs.Ligne_OPE, pre.ligneId, 'Lignes_OPE', ['N_OPE']);
    // Une suite d'un projet (onglet « Réattribution / Prolongation », 17/12/2026) : son Type et son projet parent. Le Type se prend dans la liste de la fiche (la graphie de Grist est gardée).
    if (pre.typeProjet) {
      const PT = global.CoreProjectType, wanted = PT.fold(pre.typeProjet), select = m._refs.type.input;
      const option = Array.from(select.options).find(item => PT.fold(item.value) === wanted);
      if (option) { select.value = option.value; m._refs.type.render(); select.dispatchEvent(new Event('change')); }
    }
    if (pre.parentId) { setRef(m._refs.Projet_Parent, pre.parentId, 'Projets', ['Acronyme', 'Projet']); m._refs._syncParent(); }
  }
  global.ProjectModal = {
    // Les colonnes de Projets que la fiche OUVERTE saurait écrire telle qu'elle est (collectFields), avant l'écart avec l'ouverture qui, en modification, ne laisse partir que les colonnes
    // changées. Sert à vérifier que la liste des champs de la fiche (RedactionVariables.MODAL_FIELDS) suit ce que la fiche sait écrire.
    currentFields() {
      const m = global.document.getElementById('cp-project-modal');
      return m && m._refs ? collectFields(m, m._refs) : {};
    },
    // Séance de Suivi_Instance de type CTO Innovation / CTO FARE : même règle que le pré-remplissage ci-dessus,
    // réutilisée par le filtre Instance du Kanban (prochain / dernier CTO épinglés, 24/11/2026).
    isCtoSeance: isEligibleInstanceType,
    // Séance CTO la plus proche d'un jour (passée ou à venir) : le choix automatique de l'Instance rattachée à la création (testable : `now` en paramètre).
    nearestCtoSeance,
    // options.tab : onglet à afficher à l'ouverture (clé de TABS, ex. 'conventions') ; « Général » par défaut.
    open(record, options) {
      const m = createModal();
      // Reprise d'un brouillon (menu « Brouillons ») : la fiche reprend la saisie telle qu'elle était, sans les valeurs par défaut d'une fiche neuve. Un brouillon illisible est dit, la fiche s'ouvre vide.
      const resumed = !record && options && options.draft ? options.draft : null;
      const draftSnap = resumed ? parseDraft(resumed) : null;
      if (resumed && !draftSnap) global.CoreUtils.showToast('Ce brouillon est illisible : la fiche s\'ouvre vide.', true);
      m.dataset.mode = record ? 'edit' : 'create';
      m._projectRecord = record || null;
      // Le titre dit QUEL projet (23/12/2026) ; son Type l'accompagne, deux lignes de Grist pouvant porter le même acronyme.
      m.querySelector('.cp-head h2').textContent = record ? global.CoreProjectType.withType(global.CoreUtils.projectName(record, 'Projet sans nom'), record) : 'Créer un projet';
      m.querySelector('[data-cp-save]').textContent = record ? 'Enregistrer les modifications' : 'Créer le projet';
      m.querySelector('#cp-project-error').textContent = '';
      m.querySelector('#cp-project-warning').textContent = '';
      m._refs._conventionNotice.classList.add('cp-hidden');
      m._refs._convention7030Notice.classList.add('cp-hidden');
      m._convention7030Shown = false;
      populateModal(m, m._refs, record || (draftSnap ? draftSnap.fields : null));
      if (draftSnap) {
        applyDraftExtras(m, m._refs, draftSnap);
      } else if (!record) {
        m.querySelector('#cp-statut').value = 'En attente des dispo des fonds';
        m._renderStatusDot();
        m._refs.type.input.value = 'Projet';
        m._refs.type.render();
        m.querySelector('#cp-Convention_montant_partenaire_1').value = String(conventionTotal(m));
        syncConventionAmounts(m, true);
        const vp = findDefaultVpPorteur();
        if (vp) setRef(m._refs.VP_porteur_signataire_notif, vp.id, 'Annuaire', ['nom_et_Prenom', 'Prenom', 'NOM']);
        const instance = findNearestInstance();
        if (instance) setRef(m._refs.Instance_ratachee, instance.id, 'Suivi_Instance', ['Nom', 'name']);
      } else {
        renderMissingBanner(m, m._refs);
      }
      if (!record && !draftSnap && options && options.prefill) applyPrefill(m, options.prefill);
      m._refreshHomonyms();
      m._refs._refreshFamily();
      m._famPending = null;
      m._refs._family.querySelector('[data-cp-fam-confirm]').classList.add('cp-hidden');
      m.classList.remove('cp-hidden');
      const wantedTab = options && TABS.some(t => t.key === options.tab) ? options.tab : (draftSnap && TABS.some(t => t.key === draftSnap.tab) ? draftSnap.tab : 'general');
      m._setActiveTab(wantedTab);
      global.ProjectWay.show(m, record, options);
      m.querySelector('#cp-project-form').scrollTop = 0;
      m._refs.Periode.oninput = () => {};
      // La fiche est dans son état de départ : tout écart avec lui est une saisie, gardée en brouillon au fil de l'eau (création seulement).
      // Point de départ de la modification (audit E1) : ce que la fiche écrirait telle qu'elle est, avant tout geste ; « Enregistrer » n'envoie que l'écart avec lui,
      // et l'onglet « Réattribution / Prolongation » s'en sert pour savoir s'il y a une saisie à ne pas perdre (guardUnsaved).
      m._baseline = record ? safeCollect(m, m._refs) : null;
      if (m._draft) m._draft.begin({ mode: record ? 'edit' : 'create', draft: draftSnap ? resumed : null });
      return m;
    }
  };
}(window));
