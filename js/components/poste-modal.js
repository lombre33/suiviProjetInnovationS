(function (global) {
  'use strict';

  const text = value => value == null ? '' : String(value);
  const rows = name => global.CoreState?.getTable ? (global.CoreState.getTable(name) || []) : [];
  const esc = value => global.CoreUtils.escapeHtml(value);
  // Bulle d'aide Grist (description de colonne) — toujours la table Postes2 ici,
  // seule table que cette modale écrit (cf. js/components/help-tooltip.js).
  const withHelp = (labelEl, colId) => global.HelpTooltip?.attach(labelEl, 'Postes2', colId);

  const refId = value => {
    if (value && typeof value === 'object') return value.id ?? value.rowId;
    return value;
  };

  const ids = value => Array.isArray(value)
    ? value.flatMap(item => {
        const id = refId(item);
        return Array.isArray(id) ? id : (id == null ? [] : [id]);
      })
    : (value == null || value === '' ? [] : [refId(value)]);

  const label = (row, fields) => {
    for (const field of fields) if (row?.[field] != null && text(row[field])) return text(row[field]);
    return row?.id == null ? '' : text(row.id);
  };

  const api = () => {
    const value = global.CoreGrist?.gristInstance;
    if (!value) throw new Error('API Grist indisponible. Rechargez la page puis réessayez.');
    return value;
  };

  const fieldValue = (row, names) => {
    for (const name of names) if (row?.[name] != null) return row[name];
    return '';
  };

  const recordFromTable = (table, id) => {
    if (!table?.id) return null;
    const i = table.id.findIndex(value => Number(value) === Number(id));
    if (i < 0) return null;
    const record = { id: table.id[i] };
    Object.keys(table).filter(k => k !== 'id').forEach(k => { record[k] = table[k]?.[i]; });
    return record;
  };

  const extractAddedRecordId = response => global.CoreUtils.extractAddedRecordId(response);
  const acronym = (row) => text(row?.Acronyme);

  function calculatedPosteName({ titre, precisions, structureRow, employeurRow, id }) {
    const directionRow = structureRow
      ? rows('Structures').find(row => Number(row.id) === Number(structureRow.Directon_Structure_mere))
      : null;
    return `${text(titre)}  ${text(precisions)} - ${acronym(structureRow)} - ${acronym(directionRow)} - ${acronym(employeurRow)} ${id == null || id === '' ? '(nouveau)' : text(id)}`;
  }

  async function nextPosteId() {
    const table = await api().docApi.fetchTable('Postes2');
    const values = Array.isArray(table?.ID2) ? table.ID2 : [];
    const max = values.reduce((highest, value) => {
      const id = Number(value);
      return Number.isFinite(id) ? Math.max(highest, id) : highest;
    }, 0);
    return max + 1;
  }

  function refSelect(parent, id, labelText, table, fields, value, colId) {
    const wrap = document.createElement('div');
    wrap.className = 'cp-field';
    wrap.innerHTML = `<label for="${id}">${esc(labelText)}</label><select id="${id}"><option value="">— Sélectionner —</option></select>`;
    if (colId) withHelp(wrap.querySelector('label'), colId);
    const select = wrap.querySelector('select');
    parent.appendChild(wrap);
    const render = (items, selected) => {
      select.innerHTML = '<option value="">— Sélectionner —</option>' +
        items.map(row => `<option value="${esc(row.id)}">${esc(label(row, fields))}</option>`).join('');
      if (selected != null && selected !== '') select.value = String(refId(selected));
    };
    render(rows(table), value);
    return { wrap, select, render };
  }

  // Même champ référence "recherche + liste déroulante" que project-modal.js (refField) :
  // réutilise les classes cp-ref/cp-ref-control/cp-ref-clear/cp-ref-list déjà stylées dans
  // creation-projet.css, plutôt qu'un <select> natif — demande d'Antoine du 15/10/2026
  // (recherche dynamique sur le champ Structure). La vraie valeur (id) continue de vivre
  // dans un <select> caché qui garde le même id et déclenche toujours 'change' : tout le
  // reste de buildPosteFieldset() (structure.select.value, addEventListener('change', ...),
  // getFields()) continue de fonctionner sans modification, seule la façade change.
  // Partagé (15/12/2026, Antoine : « il me faudrait un champ de recherche » sur « Installée chez ») : la fiche ligne OPE (Structures) et la fiche structure (tutelles = Etablissements)
  // l'utilisent aussi, exposé par `PosteModal.searchableRefSelect`. `options` : { helpTable : table dont la bulle « ? » lit la description de la colonne (défaut : Postes2),
  // className : classes en plus sur le champ (« cp-full cp-half-wide »), sorted : liste par ordre alphabétique (défaut : l'ordre de la table) }. La recherche lit TOUS les champs
  // de `fields` (acronyme ET nom complet) ; seul le premier renseigné s'affiche.
  function searchableRefSelect(parent, id, labelText, table, fields, value, colId, options = {}) {
    const wrap = document.createElement('div');
    wrap.className = `cp-field cp-ref${options.className ? ` ${options.className}` : ''}`;
    wrap.innerHTML = `<label for="${id}-search">${esc(labelText)}</label><div class="cp-ref-control"><input id="${id}-search" autocomplete="off" placeholder="Rechercher…"><button type="button" class="cp-ref-clear" aria-label="Retirer la valeur" tabindex="-1">×</button><div class="cp-ref-list cp-hidden"></div></div>`;
    if (colId) {
      const labelEl = wrap.querySelector('label');
      if (options.helpTable) global.HelpTooltip?.attach(labelEl, options.helpTable, colId); else withHelp(labelEl, colId);
    }
    const input = wrap.querySelector('input'), list = wrap.querySelector('.cp-ref-list'), clearBtn = wrap.querySelector('.cp-ref-clear');
    const select = document.createElement('select');
    select.id = id;
    select.className = 'cp-visually-hidden';
    // Façade : le champ de recherche visible porte l'étiquette et le clavier ; ce <select> n'est ni tabulable ni lu deux fois, mais garde un nom (contrôle d'accessibilité du parcours).
    select.setAttribute('aria-label', labelText.replace(/\s*\*$/, ''));
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    wrap.appendChild(select);
    parent.appendChild(wrap);

    const displayValue = row => label(row, fields);

    // Le <select> caché garde TOUTES les options de la table, comme refSelect() —
    // pas seulement celle sélectionnée — pour que du code extérieur (tests,
    // buildPosteFieldset) puisse continuer à faire select.value = id puis déclencher
    // 'change' sans jamais passer par la liste de recherche visible.
    const syncFacade = () => {
      const row = rows(table).find(r => String(r.id) === String(select.value));
      input.value = row ? displayValue(row) : '';
      wrap.classList.toggle('cp-ref-has-value', !!row);
    };

    const render = (items, selected) => {
      select.innerHTML = '<option value=""></option>' +
        items.map(row => `<option value="${esc(row.id)}">${esc(displayValue(row))}</option>`).join('');
      if (selected != null && selected !== '') select.value = String(refId(selected));
      syncFacade();
    };

    const selectRow = row => {
      select.value = row ? String(row.id) : '';
      syncFacade();
      select.dispatchEvent(new Event('change'));
    };

    // Sans accents ni casse ; tous les champs de `fields` comptent (« bordeaux » retrouve « UB » dont le nom complet est « Université de Bordeaux »).
    const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const searchText = row => fold(fields.map(field => row?.[field]).concat(displayValue(row)).map(text).join(' '));
    // Tous les mots tapés doivent s'y trouver, dans n'importe quel ordre (« bordeaux 7 » trouve « Université … n° 7 (Bordeaux) »).
    const rowMatches = (row, query) => { const hay = searchText(row); return query.split(/\s+/).filter(Boolean).every(word => hay.includes(word)); };
    const ordered = () => (options.sorted ? rows(table).slice().sort((a, b) => displayValue(a).localeCompare(displayValue(b), 'fr')) : rows(table));
    const MAX_SHOWN = 30;
    // `typing` : la frappe surligne la première proposition (Entrée la choisit, comme dans les filtres) ; à l'ouverture sans frappe, rien n'est surligné (Entrée ne choisit jamais au hasard).
    const renderList = (typing = false) => {
      const q = fold(input.value.trim());
      const all = ordered().filter(row => !q || rowMatches(row, q));
      const matches = all.slice(0, MAX_SHOWN);
      // Un nom complet (deuxième champ) s'ajoute en gris à côté de l'acronyme : parmi cent structures, l'acronyme seul ne dit pas laquelle choisir.
      const subOf = row => { const sub = fields.length > 1 ? text(row?.[fields[1]]).trim() : ''; return sub && fold(sub) !== fold(displayValue(row)) ? sub : ''; };
      list.innerHTML = matches.map(row => `<button type="button" class="cp-ref-opt" data-id="${esc(row.id)}" title="${esc([displayValue(row), subOf(row)].filter(Boolean).join(' — '))}">${esc(displayValue(row))}${subOf(row) ? ` <span class="cp-ref-sub">${esc(subOf(row))}</span>` : ''}</button>`).join('');
      // Structure introuvable : « + Créer la structure » (modale Structure, 30/11/2026), qui renvoie la structure créée dans ce champ.
      if (!matches.length && q && table === 'Structures' && typeof global.openCreateStructureModal === 'function') {
        list.innerHTML = `<button type="button" data-create-structure="${esc(input.value.trim())}">+ Créer la structure "${esc(input.value.trim())}"</button>`;
      }
      // Liste tronquée : la dernière ligne le dit (sans elle, on croirait que le reste n'existe pas) ; ce n'est pas un choix (ni bouton, ni flèches).
      if (all.length > MAX_SHOWN && matches.length) list.insertAdjacentHTML('beforeend', `<span class="cp-ref-more">${all.length - MAX_SHOWN} autres : tapez pour chercher</span>`);
      list.classList.toggle('cp-hidden', !list.innerHTML);
      if (typing && q && matches.length) list.querySelector('button').classList.add('is-active');
      list.querySelectorAll('button').forEach(b => b.onclick = () => {
        if (b.dataset.createStructure !== undefined) {
          list.classList.add('cp-hidden');
          global.openCreateStructureModal(b.dataset.createStructure, null, { onSaved: row => { render(rows(table), row.id); selectRow(row); } });
          return;
        }
        selectRow(rows(table).find(row => String(row.id) === b.dataset.id));
        list.classList.add('cp-hidden');
      });
    };

    input.oninput = () => { wrap.classList.remove('cp-ref-has-value'); renderList(true); };
    input.onfocus = () => renderList();
    // Comme refField() (project-modal.js) : du texte tapé sans sélectionner de suggestion
    // ne doit pas rester affiché comme si une structure avait été retenue — on revient à
    // l'état réel du <select> caché (sa dernière vraie sélection, vide ou non).
    input.onblur = () => setTimeout(() => {
      list.classList.add('cp-hidden');
      syncFacade();
    }, 150);
    clearBtn.onmousedown = event => {
      event.preventDefault();
      event.stopPropagation();
      selectRow(null);
      renderList();
      input.focus();
    };
    global.CoreUtils.wireRefListKeyNav(input, list);

    render(rows(table), value);
    // Choisit une valeur sans événement (préremplissage) : le <select> caché ET le champ visible la montrent.
    const setValue = id => { select.value = id ? String(id) : ''; syncFacade(); };
    return { wrap, select, input, render, setValue };
  }

  async function save(mode, poste, fields) {
    const action = mode === 'edit'
      ? ['UpdateRecord', 'Postes2', Number(poste.id), fields]
      : ['AddRecord', 'Postes2', null, fields];
    return api().docApi.applyUserActions([action]);
  }

  // Construit le jeu de champs Structure / Tutelle-Employeur / Titre / Précisions / Nom
  // calculé dans `parent`, avec le filtrage dynamique des tutelles et l'aperçu en direct
  // du nom de poste. Réutilisé tel quel par la modale autonome (openPosteModal) et par
  // l'onglet "Poste" de la fiche Personne (création à la volée, sans ouvrir de 2e modale) —
  // seul `idPrefix` change pour ne jamais dupliquer un id sur la page.
  function buildPosteFieldset(parent, poste, idPrefix) {
    const editing = !!poste;
    const id = suffix => `${idPrefix}-${suffix}`;

    const structure = searchableRefSelect(parent, id('structure'), 'Structure *', 'Structures', ['Acronyme', 'Nom_Complet'], fieldValue(poste, ['Structure2']), 'Structure2');
    const employeur = refSelect(parent, id('employeur'), 'Tutelle / Employeur *', 'Etablissements', ['Acronyme', 'Nom_complet'], fieldValue(poste, ['Employeur_tutelle']), 'Employeur_tutelle');

    const titreWrap = document.createElement('div');
    titreWrap.className = 'cp-field cp-full';
    titreWrap.innerHTML = `<label for="${id('titre')}">Titre du poste *</label><input id="${id('titre')}" type="text" required>`;
    withHelp(titreWrap.querySelector('label'), 'Titre');
    parent.appendChild(titreWrap);

    const precisionWrap = document.createElement('div');
    precisionWrap.className = 'cp-field cp-full';
    precisionWrap.innerHTML = `<label for="${id('precisions')}">Précisions du poste</label><textarea id="${id('precisions')}" rows="3"></textarea>`;
    withHelp(precisionWrap.querySelector('label'), 'Precisions_Poste');
    parent.appendChild(precisionWrap);

    const nameWrap = document.createElement('div');
    nameWrap.className = 'cp-field cp-full';
    nameWrap.innerHTML = `<label for="${id('nom-poste')}">Nom du poste (calculé)</label><input id="${id('nom-poste')}" type="text" readonly aria-readonly="true" class="cp-readonly">`;
    withHelp(nameWrap.querySelector('label'), 'Nom_du_poste');
    parent.appendChild(nameWrap);

    const titreInput = titreWrap.querySelector('input');
    const precisionsInput = precisionWrap.querySelector('textarea');
    const nameInput = nameWrap.querySelector('input');

    titreInput.value = text(fieldValue(poste, ['Titre']));
    precisionsInput.value = text(fieldValue(poste, ['Precisions_Poste']));
    nameInput.value = text(fieldValue(poste, ['Nom_du_poste']));

    let estimatedId = editing ? poste?.id : null;

    const refreshPreview = () => {
      const structureRow = rows('Structures').find(row => Number(row.id) === Number(structure.select.value));
      const employeurRow = rows('Etablissements').find(row => Number(row.id) === Number(employeur.select.value));
      nameInput.value = calculatedPosteName({
        titre: titreInput.value,
        precisions: precisionsInput.value,
        structureRow, employeurRow,
        id: editing ? poste?.id : estimatedId
      });
    };

    const refreshEmployeurs = () => {
      const structureRow = rows('Structures').find(row => Number(row.id) === Number(structure.select.value));
      const allowed = ids(structureRow?.Toutes_les_tutelles);
      const all = rows('Etablissements');
      const primaryId = refId(structureRow?.Etablissement_Tutuelle_gestionaire);
      const filtered = allowed.length
        ? all.filter(row => allowed.some(id => Number(id) === Number(row.id)) || Number(row.id) === Number(primaryId))
        : [];
      employeur.render(filtered, primaryId);
      refreshPreview();
    };

    structure.select.addEventListener('change', refreshEmployeurs);
    employeur.select.addEventListener('change', refreshPreview);
    titreInput.addEventListener('input', refreshPreview);
    precisionsInput.addEventListener('input', refreshPreview);
    refreshEmployeurs();

    if (!editing) {
      nextPosteId().then(newId => { estimatedId = newId; refreshPreview(); }).catch(() => { /* l'aperçu du prochain ID2 est facultatif : sans lui, le champ reste vide et l'enregistrement recalcule l'ID2 */ });
    }

    return {
      structureSelect: structure.select,
      employeurSelect: employeur.select,
      titreInput, precisionsInput, nameInput,
      // structure est maintenant un champ recherche (searchableRefSelect) : le <select>
      // sous-jacent est visuellement masqué, on focalise donc le vrai champ visible.
      focus() { (structure.input || structure.select).focus(); },
      getFields() {
        return {
          Structure2: Number(structure.select.value.trim()) || 0,
          Employeur_tutelle: Number(employeur.select.value.trim()) || 0,
          Titre: titreInput.value.trim(),
          Precisions_Poste: precisionsInput.value.trim()
        };
      },
      validate() {
        const fields = this.getFields();
        if (!fields.Structure2 || !fields.Employeur_tutelle || !fields.Titre) {
          return 'Structure, tutelle/employeur et titre sont obligatoires.';
        }
        return null;
      }
    };
  }

  // Enregistre un poste (Create ou Update), calcule son nom d'affichage et reflète le
  // changement dans CoreState.Postes2 — factorisé pour que le bouton "Créer le poste" de
  // la modale autonome et le flux de création à la volée (fiche Personne) partagent
  // exactement la même logique plutôt que de la dupliquer.
  async function persistPoste(mode, poste, fields) {
    // « Écrire seulement ce qui change » (22/12/2026) : en modification, seules les colonnes qui diffèrent de ce que le poste porte déjà partent ; rien de changé =
    // aucune écriture, aucune relecture, aucun signal (CoreWrite, js/core/write-changed.js). Le point de départ est la ligne enregistrée, jamais ce que le formulaire
    // montre : un employeur que la liste filtrée a remplacé à l'affichage reste un changement à écrire.
    const stored = mode === 'edit' ? {
      Structure2: poste && poste.Structure2, Employeur_tutelle: poste && poste.Employeur_tutelle,
      Titre: text(poste && poste.Titre).trim(), Precisions_Poste: text(poste && poste.Precisions_Poste).trim()
    } : null;
    const toWrite = mode === 'edit' ? global.CoreWrite.changedFields(stored, fields, { refs: ['Structure2', 'Employeur_tutelle'] }) : fields;
    if (mode === 'edit' && !Object.keys(toWrite).length) return { ...(poste || {}), id: Number(poste.id) };

    const result = await save(mode, poste, toWrite);
    let id = mode === 'edit' ? poste.id : extractAddedRecordId(result);
    if (!id && mode !== 'edit') {
      const found = rows('Postes2').filter(row => row.Titre === fields.Titre && row.Precisions_Poste === fields.Precisions_Poste).pop();
      id = found?.id;
    }
    if (!id) throw new Error('Le poste a été enregistré mais son identifiant n’a pas pu être retrouvé.');

    let calculated = '';
    try {
      calculated = text(recordFromTable(await api().docApi.fetchTable('Postes2'), id)?.Nom_du_poste);
    } catch (_) { /* nom calculé illisible (règle d'accès) : repli ci-dessous sur le nom composé à la main */ }
    if (!calculated) {
      const structureRow = rows('Structures').find(row => Number(row.id) === Number(fields.Structure2));
      const employeurRow = rows('Etablissements').find(row => Number(row.id) === Number(fields.Employeur_tutelle));
      calculated = calculatedPosteName({ titre: fields.Titre, precisions: fields.Precisions_Poste, structureRow, employeurRow, id });
    }

    const updated = { ...(poste || {}), ...fields, id: Number(id), ...(calculated ? { Nom_du_poste: calculated } : {}) };
    const current = rows('Postes2');
    if (global.CoreState?.setTable) {
      global.CoreState.setTable('Postes2', mode === 'edit'
        ? current.map(row => Number(row.id) === Number(id) ? updated : row)
        : [...current, updated]);
    }
    // La page Annuaire relit la table des postes (nom de poste calculé par Grist) et se redessine.
    global.dispatchEvent(new CustomEvent('directory-changed', { detail: { table: 'Postes2', id: Number(id), created: mode !== 'edit' } }));
    return updated;
  }

  function openPosteModal({ mode = 'create', poste = null, initialName = '', originInput = null } = {}) {
    const old = document.getElementById('cp-poste-modal');
    if (old) old.remove();
    const editing = mode === 'edit', modal = document.createElement('div');
    modal.id = 'cp-poste-modal';
    modal.className = 'cp-modal cp-person-modal cp-poste-modal';
    modal.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2>${editing ? 'Modifier un poste' : 'Créer un poste'}</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>` +
      `<div class="cp-body"><div class="cp-grid" id="cpp-poste-form"></div></div>` +
      `<p class="cp-error" role="alert"></p>` +
      `<div class="cp-actions"><button type="button" data-cp-cancel>Annuler</button><button type="button" data-cp-save>${editing ? 'Enregistrer les modifications' : 'Créer le poste'}</button></div>` +
      `</div>`;
    document.body.appendChild(modal);
    const form = modal.querySelector('#cpp-poste-form');
    const fieldset = buildPosteFieldset(form, poste, 'cpp');
    if (!editing && initialName) fieldset.nameInput.value = initialName;

    const close = () => modal.remove();
    modal.querySelector('[data-cp-close]').onclick = close;
    modal.querySelector('[data-cp-cancel]').onclick = close;

    modal.querySelector('[data-cp-save]').onclick = async () => {
      const error = modal.querySelector('.cp-error'), button = modal.querySelector('[data-cp-save]');
      const validationError = fieldset.validate();
      if (validationError) {
        error.textContent = validationError;
        return;
      }
      window.CoreUtils.greyOut(button, window.CoreUtils.BUSY);
      error.textContent = '';
      try {
        const updated = await persistPoste(mode, poste, fieldset.getFields());
        if (originInput) {
          originInput.value = updated.Nom_du_poste || text(poste?.Nom_du_poste) || '';
          originInput.dataset.id = String(updated.id);
        }
        close();
      } catch (e) {
        window.CoreUtils.greyOut(button, '');
        global.CoreUtils.showErrorBox(error, e, `${editing ? 'Modification' : 'Création'} impossible`, { what: `${editing ? 'modification' : 'création'} d'un poste (table Postes2)`, table: 'Postes2' });
      }
    };

    fieldset.focus();
    return modal;
  }

  global.openPosteModal = openPosteModal;
  global.openCreatePosteModal = (initialName = '', originInput) => openPosteModal({ mode: 'create', initialName, originInput });
  global.openEditPosteModal = (poste, originInput) => openPosteModal({ mode: 'edit', poste, originInput });
  global.PosteModal = { open: openPosteModal, buildFieldset: buildPosteFieldset, persist: persistPoste, searchableRefSelect };
}(window));
