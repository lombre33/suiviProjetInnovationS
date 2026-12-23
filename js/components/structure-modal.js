/* Création et modification d'une structure (table Structures), 30/11/2026 : demande d'Antoine (« un moyen de créer la structure, quitte à une
   modale dédiée, même style que projet, personne et OPE ») et du fil Import financier (anomalie « Structure inconnue dans Grist »).
   Même patron que ope-modal.js (ouverture par `existing`, `originInput`, `onSaved`) et poste-modal.js (relecture de la ligne dans Grist après
   l'écriture : les formules `Toutes_les_tutelles`, `Nom_Complet_clean`, `Duplica_dans_Acronyme` ne sont connues que de lui ; évènement
   `directory-changed` pour la page Annuaire).

   Écrit seulement : Acronyme, Nom_Complet, Type, Directon_Structure_mere et les cinq colonnes de tutelle (Etablissement_Tutuelle_gestionaire,
   Co_tutuelle_1_Principale, Co_tutuelle_2_principales, Tutuelle_Secondaire_1, Tutuelle_Secondaire_2). Jamais les colonnes formule. En
   modification, seules les colonnes changées sont écrites (une ligne ouverte puis enregistrée telle quelle ne touche à rien).

   Utilisable depuis n'importe quelle page :
     openCreateStructureModal(initialName, originInput, { acronyme, nom, onSaved, onCancel })
     openEditStructureModal(structureId, onSaved)
     openStructureModal({ existing, initialName, acronyme, nom, originInput, onSaved, onCancel })
     StructureModal.ask({ initialName }) -> Promise<ligne enregistrée | null>   (null : annulée)
   `initialName` (un libellé tel qu'un export le donne) devient l'acronyme s'il en a l'allure (un seul mot court), sinon le nom complet. */
(function (global) {
  'use strict';

  const TABLE = 'Structures';
  const text = value => value == null ? '' : String(value);
  const rows = name => global.CoreState && typeof global.CoreState.getTable === 'function' ? (global.CoreState.getTable(name) || []) : [];
  const esc = value => global.CoreUtils.escapeHtml(value);
  const extractAddedRecordId = response => global.CoreUtils.extractAddedRecordId(response);
  // Bulle d'aide Grist (description de colonne) : toujours la table Structures ici, seule table que cette modale écrit (help-tooltip.js).
  const withHelp = (labelEl, colId) => global.HelpTooltip?.attach(labelEl, TABLE, colId);
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const refId = value => {
    const raw = value && typeof value === 'object' ? (value.id ?? value.rowId) : value;
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : 0;
  };
  const labelOf = (row, fields) => {
    for (const field of fields) if (row && row[field] != null && text(row[field]).trim()) return text(row[field]).trim();
    return row && row.id != null ? text(row.id) : '';
  };
  const structureLabel = row => labelOf(row, ['Acronyme', 'Nom_Complet']);
  const byLabel = labelFn => (a, b) => labelFn(a).localeCompare(labelFn(b), 'fr');

  const api = () => {
    const value = global.CoreGrist && global.CoreGrist.gristInstance;
    if (!value) throw new Error('API Grist indisponible. Rechargez la page puis réessayez.');
    return value;
  };

  // Les cinq colonnes de tutelle (références vers Etablissements) : la première est celle que la modale Poste présélectionne ; les quatre autres, avec
  // elle, alimentent la formule Toutes_les_tutelles (liste des employeurs proposés pour un poste de la structure).
  const TUTELLE = { col: 'Etablissement_Tutuelle_gestionaire', id: 'cps-tutelle', label: 'Tutelle gestionnaire' };
  const AUTRES_TUTELLES = [
    { col: 'Co_tutuelle_1_Principale', id: 'cps-co1', label: 'Co-tutelle principale 1' },
    { col: 'Co_tutuelle_2_principales', id: 'cps-co2', label: 'Co-tutelle principale 2' },
    { col: 'Tutuelle_Secondaire_1', id: 'cps-sec1', label: 'Tutelle secondaire 1' },
    { col: 'Tutuelle_Secondaire_2', id: 'cps-sec2', label: 'Tutelle secondaire 2' }
  ];
  const REF_COLUMNS = ['Directon_Structure_mere', TUTELLE.col, ...AUTRES_TUTELLES.map(t => t.col)];

  // « LMTC », « DR-Gestion », « Service_Dev_Valo » : un seul mot court = un acronyme ; « Laboratoire matériaux et transitions climatiques » = un nom.
  function looksLikeAcronym(value) {
    const raw = text(value).trim();
    return !!raw && raw.length <= 24 && !/\s/.test(raw);
  }

  // La structure qui porte déjà cet acronyme (sans accents ni casse), hors `exceptId` ; null sinon. Grist signale les doublons (Duplica_dans_Acronyme) mais
  // les laisse passer : ici on les refuse, une structure de plus du même nom rend la recherche d'une structure ambiguë (import, filtres, nom de poste).
  function findDuplicate(acronyme, exceptId) {
    const key = fold(acronyme);
    if (!key) return null;
    return rows(TABLE).find(row => Number(row.id) !== Number(exceptId || 0) && fold(row.Acronyme) === key) || null;
  }

  // La structure et toutes celles qui en descendent (Directon_Structure_mere) : jamais proposées comme mère d'elle-même (cycle). Garde-fou contre un cycle
  // déjà présent dans les données.
  function descendantIds(id) {
    const out = new Set([Number(id)]);
    const all = rows(TABLE);
    let grew = true;
    while (grew) {
      grew = false;
      all.forEach(row => {
        if (!out.has(Number(row.id)) && out.has(refId(row.Directon_Structure_mere))) { out.add(Number(row.id)); grew = true; }
      });
    }
    return out;
  }

  const recordFromTable = (table, id) => {
    if (!table || !table.id) return null;
    const i = table.id.findIndex(value => Number(value) === Number(id));
    if (i < 0) return null;
    const record = { id: table.id[i] };
    Object.keys(table).filter(k => k !== 'id').forEach(k => { record[k] = table[k] ? table[k][i] : undefined; });
    return record;
  };

  // Liste des choix de la colonne Type : ceux de Grist, sinon les valeurs déjà utilisées ; la valeur actuelle y est toujours (jamais effacée en silence).
  function typeChoices(current) {
    let choices = [];
    try { choices = global.CoreGrist && typeof global.CoreGrist.columnChoices === 'function' ? global.CoreGrist.columnChoices(TABLE, 'Type') : []; } catch (e) { choices = []; }
    if (!choices.length) choices = [...new Set(rows(TABLE).map(row => text(row.Type).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (current && !choices.includes(current)) choices = [...choices, current];
    return choices;
  }

  // Champ référence « recherche + liste » (mêmes classes cp-ref que project-modal.js et poste-modal.js). La vraie valeur (id) vit dans un <select> caché.
  function refPicker(parent, id, labelText, items, value, colId) {
    const wrap = document.createElement('div');
    wrap.className = 'cp-field cp-ref cp-full';
    wrap.innerHTML = `<label for="${id}-search">${esc(labelText)}</label><div class="cp-ref-control"><input id="${id}-search" autocomplete="off" placeholder="Rechercher…"><button type="button" class="cp-ref-clear" aria-label="Retirer la valeur" tabindex="-1">×</button><div class="cp-ref-list cp-hidden"></div></div>`;
    withHelp(wrap.querySelector('label'), colId);
    const input = wrap.querySelector('input'), list = wrap.querySelector('.cp-ref-list'), clearBtn = wrap.querySelector('.cp-ref-clear');
    const select = document.createElement('select');
    select.id = id;
    select.className = 'cp-visually-hidden';
    // Façade : le champ de recherche visible porte l'étiquette et le clavier ; ce <select> n'est ni tabulable ni lu deux fois.
    select.setAttribute('aria-label', labelText);
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    select.innerHTML = '<option value=""></option>' + items.map(row => `<option value="${esc(row.id)}">${esc(structureLabel(row))}</option>`).join('');
    wrap.appendChild(select);
    parent.appendChild(wrap);

    const sync = () => {
      const row = items.find(r => String(r.id) === String(select.value));
      input.value = row ? structureLabel(row) : '';
      wrap.classList.toggle('cp-ref-has-value', !!row);
    };
    const pick = row => { select.value = row ? String(row.id) : ''; sync(); select.dispatchEvent(new Event('change')); };
    const renderList = () => {
      const q = fold(input.value);
      const matches = items.filter(row => fold(structureLabel(row)).includes(q) || fold(row.Nom_Complet).includes(q)).slice(0, 30);
      list.innerHTML = matches.map(row => `<button type="button" data-id="${esc(row.id)}">${esc(structureLabel(row))}</button>`).join('');
      list.classList.toggle('cp-hidden', !list.innerHTML);
      list.querySelectorAll('button').forEach(b => { b.onclick = () => { pick(items.find(row => String(row.id) === b.dataset.id)); list.classList.add('cp-hidden'); }; });
    };
    input.oninput = () => { wrap.classList.remove('cp-ref-has-value'); renderList(); };
    input.onfocus = renderList;
    // Du texte tapé sans choisir de suggestion ne reste pas affiché comme une valeur retenue : retour à la vraie sélection (vide ou non).
    input.onblur = () => setTimeout(() => { list.classList.add('cp-hidden'); sync(); }, 150);
    clearBtn.onmousedown = event => { event.preventDefault(); event.stopPropagation(); pick(null); renderList(); input.focus(); };
    if (global.CoreUtils.wireRefListKeyNav) global.CoreUtils.wireRefListKeyNav(input, list);
    if (value) select.value = String(value);
    sync();
    return { wrap, select, input };
  }

  // Champ référence vers Etablissements (tutelles) : recherche + liste, comme les structures (15/12/2026, « vérifier s'il reste des listes sans champ de recherche » : une centaine
  // d'établissements et de tutelles ne se parcourent pas dans un <select>). Même composant que « Installée chez » et la fiche poste (`PosteModal.searchableRefSelect`) ; le <select>
  // caché garde l'id du champ (`.value` = id de l'établissement).
  function etablissementSelect(parent, def, required, value) {
    const field = global.PosteModal.searchableRefSelect(parent, def.id, `${def.label}${required ? ' *' : ''}`, 'Etablissements', ['Acronyme', 'Nom_complet'], value || null, def.col, { helpTable: TABLE, sorted: true });
    return { wrap: field.wrap, select: field.select, input: field.input };
  }

  async function save(mode, existing, fields) {
    const action = mode === 'edit'
      ? ['UpdateRecord', TABLE, Number(existing.id), fields]
      : ['AddRecord', TABLE, null, fields];
    return api().docApi.applyUserActions([action]);
  }

  // Enregistre une structure (création ou modification), relit sa ligne dans Grist (formules), la reflète dans CoreState.Structures et prévient la page
  // Annuaire. Rend la ligne enregistrée.
  async function persistStructure(mode, existing, fields) {
    const result = await save(mode, existing, fields);
    let id = mode === 'edit' ? existing.id : extractAddedRecordId(result);
    if (!id && mode !== 'edit') {
      const found = rows(TABLE).filter(row => text(row.Acronyme) === text(fields.Acronyme) && text(row.Nom_Complet) === text(fields.Nom_Complet)).pop();
      id = found && found.id;
    }
    if (!id) throw new Error('La structure a été enregistrée mais son identifiant n’a pas pu être retrouvé.');

    let fresh = null;
    try { fresh = recordFromTable(await api().docApi.fetchTable(TABLE), id); } catch (e) { fresh = null; }
    const updated = { ...(existing || {}), ...fields, ...(fresh || {}), id: Number(id) };
    // Sans relecture (ou si Grist n'a pas encore recalculé la formule), la liste des tutelles est refaite ici pour que la modale Poste propose tout de suite
    // les employeurs de la structure ; Grist la recalcule à la prochaine lecture.
    if (!updated.Toutes_les_tutelles || !Array.isArray(updated.Toutes_les_tutelles) || updated.Toutes_les_tutelles.length < 2) {
      const ids = [...new Set([TUTELLE.col, ...AUTRES_TUTELLES.map(t => t.col)].map(col => refId(updated[col])).filter(Boolean))];
      updated.Toutes_les_tutelles = ['L', ...ids];
    }
    const current = rows(TABLE);
    if (global.CoreState && global.CoreState.setTable) {
      global.CoreState.setTable(TABLE, mode === 'edit'
        ? current.map(row => Number(row.id) === Number(id) ? updated : row)
        : [...current, updated]);
    }
    global.dispatchEvent(new CustomEvent('directory-changed', { detail: { table: TABLE, id: Number(id), created: mode !== 'edit' } }));
    return updated;
  }

  function openStructureModal({ existing = null, initialName = '', acronyme = '', nom = '', mere = 0, tutelle = 0, originInput = null, onSaved = null, onCancel = null } = {}) {
    const old = document.getElementById('cp-structure-modal');
    if (old) old.remove();
    const editing = !!existing;
    const modal = document.createElement('div');
    modal.id = 'cp-structure-modal';
    modal.className = 'cp-modal cp-person-modal cp-poste-modal cp-structure-modal';
    modal.innerHTML = '<div class="cp-box" role="dialog" aria-modal="true" aria-labelledby="cps-title">' +
      `<div class="cp-head"><h2 id="cps-title">${editing ? 'Modifier la structure' : 'Créer une structure'}</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>` +
      '<div class="cp-body"><div class="cp-grid" id="cps-form"></div></div>' +
      '<p class="cp-warning-banner" role="status"></p><p class="cp-error" role="alert"></p>' +
      `<div class="cp-actions"><button type="button" data-cp-cancel>Annuler</button><button type="button" data-cp-save>${editing ? 'Enregistrer les modifications' : 'Créer la structure'}</button></div>` +
      '</div>';
    document.body.appendChild(modal);
    const form = modal.querySelector('#cps-form');
    const banner = modal.querySelector('.cp-warning-banner'), error = modal.querySelector('.cp-error');

    // Acronyme * et Type
    const acronymeWrap = document.createElement('div');
    acronymeWrap.className = 'cp-field';
    acronymeWrap.innerHTML = '<label for="cps-acronyme">Acronyme *</label><input id="cps-acronyme" type="text" autocomplete="off" required>';
    withHelp(acronymeWrap.querySelector('label'), 'Acronyme');
    form.appendChild(acronymeWrap);
    const acronymeInput = acronymeWrap.querySelector('input');

    const typeWrap = document.createElement('div');
    typeWrap.className = 'cp-field';
    const currentType = editing ? text(existing.Type).trim() : '';
    typeWrap.innerHTML = `<label for="cps-type">Type</label><select id="cps-type"><option value="">— Non précisé —</option>${typeChoices(currentType).map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>`;
    withHelp(typeWrap.querySelector('label'), 'Type');
    form.appendChild(typeWrap);
    const typeSelect = typeWrap.querySelector('select');
    typeSelect.value = currentType;
    if (global.SearchSelect) global.SearchSelect.field(typeSelect); // beaucoup de types : champ de recherche (à partir de 10), liste native sinon

    // Nom complet *
    const nomWrap = document.createElement('div');
    nomWrap.className = 'cp-field cp-full';
    nomWrap.innerHTML = '<label for="cps-nom">Nom complet *</label><input id="cps-nom" type="text" autocomplete="off" required>';
    withHelp(nomWrap.querySelector('label'), 'Nom_Complet');
    form.appendChild(nomWrap);
    const nomInput = nomWrap.querySelector('input');

    if (editing) {
      acronymeInput.value = text(existing.Acronyme);
      nomInput.value = text(existing.Nom_Complet);
    } else {
      const initial = text(initialName).trim();
      acronymeInput.value = text(acronyme).trim() || (initial && looksLikeAcronym(initial) ? initial : '');
      nomInput.value = text(nom).trim() || (initial && !looksLikeAcronym(initial) ? initial : '');
    }

    // Structure mère : jamais la structure elle-même ni une de ses descendantes (cycle).
    const excluded = editing ? descendantIds(existing.id) : new Set();
    const candidates = rows(TABLE).filter(row => !excluded.has(Number(row.id))).sort(byLabel(structureLabel));
    const mereField = refPicker(form, 'cps-mere', 'Structure mère', candidates, editing ? refId(existing.Directon_Structure_mere) : refId(mere), 'Directon_Structure_mere');

    // Tutelle gestionnaire : obligatoire à la création (sans elle, la modale Poste ne propose aucun employeur) ; jamais exigée en modification
    // (une structure plus ancienne peut ne pas en avoir).
    const tutelleField = etablissementSelect(form, TUTELLE, !editing, editing ? refId(existing[TUTELLE.col]) : refId(tutelle));
    tutelleField.wrap.classList.add('cp-full');

    // Autres tutelles : volet replié, ouvert d'office quand la structure en a déjà.
    const details = document.createElement('details');
    details.className = 'cp-cofin cp-full';
    const hasOthers = editing && AUTRES_TUTELLES.some(def => refId(existing[def.col]));
    details.open = hasOthers;
    details.innerHTML = '<summary><span class="cp-cofin-title">Autres tutelles</span><span class="cp-cofin-sum"></span></summary><div class="cp-cofin-body"><div class="cp-grid" id="cps-others"></div></div>';
    form.appendChild(details);
    const others = details.querySelector('#cps-others');
    const otherFields = AUTRES_TUTELLES.map(def => ({ def, field: etablissementSelect(others, def, false, editing ? refId(existing[def.col]) : 0) }));
    const sumEl = details.querySelector('.cp-cofin-sum');
    const refreshSummary = () => {
      const names = otherFields.map(({ field }) => field.select.selectedOptions[0]).filter((option, i) => option && otherFields[i].field.select.value).map(option => option.textContent);
      sumEl.textContent = names.join(', ');
    };
    otherFields.forEach(({ field }) => field.select.addEventListener('change', refreshSummary));
    refreshSummary();

    const exceptId = editing ? existing.id : 0;
    const refreshDuplicate = () => {
      const duplicate = findDuplicate(acronymeInput.value, exceptId);
      banner.textContent = duplicate ? `Une structure « ${text(duplicate.Acronyme)} » existe déjà${text(duplicate.Nom_Complet) && text(duplicate.Nom_Complet) !== text(duplicate.Acronyme) ? ` (${text(duplicate.Nom_Complet)})` : ''} : choisissez un autre acronyme.` : '';
      return duplicate;
    };
    acronymeInput.addEventListener('input', refreshDuplicate);
    refreshDuplicate();

    let saved = false;
    const close = () => { modal.remove(); if (!saved && typeof onCancel === 'function') onCancel(); };
    modal.querySelector('[data-cp-close]').onclick = close;
    modal.querySelector('[data-cp-cancel]').onclick = close;

    const readFields = () => {
      const fields = { Acronyme: acronymeInput.value.trim(), Nom_Complet: nomInput.value.trim() };
      const refs = { Directon_Structure_mere: Number(mereField.select.value) || 0, [TUTELLE.col]: Number(tutelleField.select.value) || 0 };
      otherFields.forEach(({ def, field }) => { refs[def.col] = Number(field.select.value) || 0; });
      return { fields, refs, type: typeSelect.value };
    };

    modal.querySelector('[data-cp-save]').onclick = async () => {
      const button = modal.querySelector('[data-cp-save]');
      const { fields, refs, type } = readFields();
      if (!fields.Acronyme || !fields.Nom_Complet) { error.textContent = 'L’acronyme et le nom complet sont obligatoires.'; return; }
      if (!editing && !refs[TUTELLE.col]) { error.textContent = 'La tutelle gestionnaire est obligatoire : sans elle, aucun employeur n’est proposé pour les postes de la structure.'; return; }
      if (refreshDuplicate()) { error.textContent = banner.textContent; return; }
      // Écriture : à la création, seulement ce qui est renseigné ; en modification, seulement ce qui change.
      const toWrite = {};
      if (editing) {
        if (fields.Acronyme !== text(existing.Acronyme)) toWrite.Acronyme = fields.Acronyme;
        if (fields.Nom_Complet !== text(existing.Nom_Complet)) toWrite.Nom_Complet = fields.Nom_Complet;
        if (type !== currentType) toWrite.Type = type;
        REF_COLUMNS.forEach(col => { if (refs[col] !== refId(existing[col])) toWrite[col] = refs[col]; });
        if (!Object.keys(toWrite).length) { saved = true; modal.remove(); if (typeof onSaved === 'function') onSaved(existing); return; }
      } else {
        Object.assign(toWrite, fields);
        if (type) toWrite.Type = type;
        REF_COLUMNS.forEach(col => { if (refs[col]) toWrite[col] = refs[col]; });
      }
      window.CoreUtils.greyOut(button, window.CoreUtils.BUSY);
      error.textContent = '';
      try {
        const updated = await persistStructure(editing ? 'edit' : 'create', existing, toWrite);
        saved = true;
        if (originInput) {
          originInput.value = structureLabel(updated);
          originInput.dataset.id = String(updated.id);
          if (typeof originInput._cpRefSync === 'function') originInput._cpRefSync();
        }
        modal.remove();
        if (typeof onSaved === 'function') onSaved(updated);
      } catch (e) {
        window.CoreUtils.greyOut(button, '');
        global.CoreUtils.showErrorBox(error, e, `${editing ? 'Modification' : 'Création'} impossible`, { what: `${editing ? 'modification' : 'création'} d'une structure (table ${TABLE})`, table: TABLE });
      }
    };

    (acronymeInput.value ? nomInput : acronymeInput).focus();
    return modal;
  }

  // Ouvre la structure `structureId` en modification ; `onSaved(structure)` est appelé une fois enregistrée.
  function openEditStructureModal(structureId, onSaved) {
    const existing = global.CoreUtils.findById(rows(TABLE), structureId);
    if (!existing) {
      global.CoreUtils.showToast('Structure introuvable : rechargez la page.', true);
      return null;
    }
    return openStructureModal({ existing, onSaved });
  }

  function openCreateStructureModal(initialName = '', originInput, options) {
    return openStructureModal({ ...(options || {}), initialName, originInput });
  }

  // Version « promesse » pour les pages qui enchaînent après la création (ex. l'import financier relance sa vérification) : rend la ligne enregistrée, ou
  // null si la modale est fermée sans enregistrer.
  const ask = (options = {}) => new Promise(resolve => { openStructureModal({ ...options, onSaved: resolve, onCancel: () => resolve(null) }); });

  global.openStructureModal = openStructureModal;
  global.openCreateStructureModal = openCreateStructureModal;
  global.openEditStructureModal = openEditStructureModal;
  global.StructureModal = { open: openStructureModal, ask, persist: persistStructure, findDuplicate, descendantIds, looksLikeAcronym };
}(window));
