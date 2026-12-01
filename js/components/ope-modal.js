/* Création d'une ligne OPE (table Lignes_OPE) à la volée, depuis le champ
   "Ligne OPE" de l'onglet Budget et OPE de la modale Projet (carte de chaque OPE) — même patron que le
   "+ Créer" du champ Porteur (person-modal.js) : refField() (project-modal.js)
   propose ce bouton quand la recherche ne correspond à aucune ligne existante.
   Même modale pour modifier une ligne existante (openEditOpeModal) : la page
   Installation des fonds l'ouvre d'un clic sur le nom de l'OPE d'une carte. */
(function (global) {
  'use strict';

  const text = value => value == null ? '' : String(value);
  const rows = name => global.CoreState && typeof global.CoreState.getTable === 'function'
    ? (global.CoreState.getTable(name) || []) : [];
  const esc = value => global.CoreUtils.escapeHtml(value);
  const extractAddedRecordId = response => global.CoreUtils.extractAddedRecordId(response);
  // Bulle d'aide Grist (description de colonne) — toujours la table Lignes_OPE
  // ici, seule table que cette modale écrit (cf. js/components/help-tooltip.js).
  const withHelp = (labelEl, colId) => global.HelpTooltip?.attach(labelEl, 'Lignes_OPE', colId);

  const api = () => {
    const value = global.CoreGrist?.gristInstance;
    if (!value) throw new Error('API Grist indisponible. Rechargez la page puis réessayez.');
    return value;
  };

  // Colonnes de Lignes_OPE écrites par l'import UB Invest, montrées en LECTURE SEULE dans la fiche (Antoine, 01/12/2026 : « la modale OPE affiche les éléments
  // nouvellement créés dans la table OPE »). Rien ne s'y écrit depuis le widget : seul l'import les alimente (contrôle de gestion). Une colonne absente de la
  // ligne (pas encore créée par l'import) n'est pas montrée.
  const UB_FIELDS = [
    ['N_OPE_LibelleOperation', 'Libellé de l\'opération', 'text', true],
    ['Bailleur', 'Bailleur', 'list'], ['Reverse_a', 'Reversé à', 'structure'], ['Date_fin_OPE', 'Date de fin de l\'OPE', 'date'],
    ['Montant_attribue', 'Montant attribué (AE)', 'money'], ['Consomme_AE', 'Consommé AE', 'money'],
    ['totalCPConsomme', 'Consommé CP', 'money'], ['Disponible_AE', 'Disponible AE', 'money'], ['Disponible_CP', 'Disponible CP', 'money'],
    ['Attribue_2022', 'Attribué 2022', 'money'], ['Attribue_2023', 'Attribué 2023', 'money'], ['Attribue_2024', 'Attribué 2024', 'money'],
    ['Attribue_2025', 'Attribué 2025', 'money'], ['Attribue_2026', 'Attribué 2026', 'money'],
    ['Date_maj_conso', 'Données UB Invest au', 'date']
  ];
  const isEmpty = value => value == null || value === '' || (Array.isArray(value) && value.filter(item => item !== 'L').length === 0);
  function formatUb(value, kind) {
    if (isEmpty(value)) return '—';
    if (kind === 'money') {
      const n = Math.round(Number(value));
      return Number.isFinite(n) ? `${n < 0 ? '-' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0€` : text(value);
    }
    if (kind === 'date') {
      const n = Number(value);
      if (!Number.isFinite(n)) return text(value);
      const d = new Date(n * 1000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    }
    if (kind === 'list') return listItems(value).map(text).join(', ');
    if (kind === 'structure') { const s = rows('Structures').find(row => Number(row.id) === Number(value)); return s ? text(s.Acronyme) || text(s.Structure) || '—' : '—'; }
    return text(value);
  }
  const listItems = value => (Array.isArray(value) ? value.filter(item => item !== 'L') : [value]);
  // Bailleur = liste de références vers Grands_Programmes (colonne créée par l'import) : Grist rend des identifiants, on affiche les noms (lecture de la table à l'ouverture).
  function fillBailleurNames(cell, value) {
    const items = listItems(value);
    if (!items.some(item => typeof item === 'number') || !global.CoreGrist || typeof global.CoreGrist.getTable !== 'function') return;
    cell.textContent = '…';
    Promise.resolve(global.CoreGrist.getTable('Grands_Programmes')).then(table => {
      const names = new Map((table || []).map(row => [Number(row.id), text(row.Nom) || text(row.Acronymes) || text(row.Acronyme)]));
      cell.textContent = items.map(item => (typeof item === 'number' ? names.get(item) : text(item))).filter(Boolean).join(', ') || '—';
    }).catch(() => { cell.textContent = '—'; });
  }
  function ubSection(existing) {
    const present = UB_FIELDS.filter(([colId]) => Object.prototype.hasOwnProperty.call(existing, colId));
    if (!present.length) return null;
    const box = document.createElement('div');
    box.className = 'cp-full cp-ub';
    box.innerHTML = '<h3 class="cp-ro-title">Données de l\'import UB Invest</h3><small class="cp-hint">Lecture seule : seul l\'import UB Invest écrit ces colonnes (contrôle de gestion).</small><div class="cp-grid cp-ub-grid"></div>';
    const grid = box.querySelector('.cp-ub-grid');
    present.forEach(([colId, label, kind, full]) => {
      const field = document.createElement('div');
      field.className = `cp-field${full ? ' cp-full' : ''}`;
      field.innerHTML = `<label>${esc(label)}</label><div class="cp-ro" data-ub-col="${esc(colId)}">${esc(formatUb(existing[colId], kind))}</div>`;
      withHelp(field.querySelector('label'), colId);
      if (colId === 'Bailleur') fillBailleurNames(field.querySelector('.cp-ro'), existing[colId]);
      grid.appendChild(field);
    });
    return box;
  }

  function addRecord(fields) {
    return api().docApi.applyUserActions([['AddRecord', 'Lignes_OPE', null, fields]]);
  }

  function updateRecord(id, fields) {
    return api().docApi.applyUserActions([['UpdateRecord', 'Lignes_OPE', Number(id), fields]]);
  }

  // `existing` : ligne à modifier (mode modification) ; sinon création, avec le texte tapé pour numéro.
  // `defaultInstalleChez` : structure proposée d'office à la création d'une ligne SANS numéro (celle du porteur 1 du projet, demande
  // d'Antoine du 24/11/2026) ; sans effet si un numéro est déjà tapé ou en modification.
  function openOpeModal({ initialName = '', originInput, existing = null, onSaved, defaultInstalleChez = 0 } = {}) {
    const old = document.getElementById('cp-ope-modal');
    if (old) old.remove();
    const modal = document.createElement('div');
    modal.id = 'cp-ope-modal';
    modal.className = 'cp-modal cp-person-modal cp-poste-modal';
    modal.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2>${existing ? 'Modifier la ligne OPE' : 'Créer une ligne OPE'}</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>` +
      `<div class="cp-body"><div class="cp-grid" id="cpo-form"></div></div>` +
      `<p class="cp-error" role="alert"></p>` +
      `<div class="cp-actions"><button type="button" data-cp-cancel>Annuler</button><button type="button" data-cp-save>${existing ? 'Enregistrer' : 'Créer la ligne'}</button></div>` +
      `</div>`;
    document.body.appendChild(modal);
    const form = modal.querySelector('#cpo-form');

    const opeWrap = document.createElement('div');
    opeWrap.className = 'cp-field cp-full';
    opeWrap.innerHTML = '<label for="cpo-nope">N° de ligne OPE</label><input id="cpo-nope" type="text" placeholder="Pas encore attribué"><small class="cp-hint">Facultatif tant que la ligne n\'est pas ouverte.</small>';
    withHelp(opeWrap.querySelector('label'), 'N_OPE');
    form.appendChild(opeWrap);
    const opeInput = opeWrap.querySelector('input');
    opeInput.value = existing ? text(existing.N_OPE) : text(initialName).trim();

    // "installé chez" : sélection parmi les Structures existantes seulement (jamais de
    // texte libre sur un champ référence, cf. memory grist-referenceList-vs-reference-fixe),
    // triée par Acronyme pour rester facilement repérable dans une liste potentiellement longue.
    const structures = rows('Structures').slice().sort((a, b) => text(a.Acronyme).localeCompare(text(b.Acronyme), 'fr'));
    const structureWrap = document.createElement('div');
    structureWrap.className = 'cp-field cp-full';
    structureWrap.innerHTML = `<label for="cpo-structure">Installée chez</label><select id="cpo-structure"><option value="">— Sélectionner —</option>${structures.map(s => `<option value="${esc(s.id)}">${esc(text(s.Acronyme))}</option>`).join('')}</select>`;
    structureWrap.insertAdjacentHTML('beforeend', '<small class="cp-hint">Structure où la ligne est ou sera ouverte.</small>');
    withHelp(structureWrap.querySelector('label'), 'installe_chez');
    form.appendChild(structureWrap);
    const structureSelect = structureWrap.querySelector('select');
    if (existing) {
      const chez = existing.installe_chez && typeof existing.installe_chez === 'object' ? existing.installe_chez.id : existing.installe_chez;
      structureSelect.value = chez ? String(chez) : '';
    } else {
      // Sans numéro, la structure où la ligne sera ouverte est obligatoire : on propose celle du porteur 1 (à changer si besoin).
      const preset = Number(defaultInstalleChez) || 0;
      if (preset && !opeInput.value.trim() && structures.some(s => Number(s.id) === preset)) {
        structureSelect.value = String(preset);
        structureWrap.querySelector('.cp-hint').textContent = 'Structure où la ligne est ou sera ouverte. Reprise du porteur 1 : à modifier si besoin.';
      }
    }

    // Type de la ligne (Reversement / RH / Projet) : facultatif. La colonne Type_ligne_OPE est créée par le widget au premier enregistrement qui en
    // a besoin ; tant qu'aucun type n'est choisi, rien n'est créé ni écrit.
    const typeWrap = document.createElement('div');
    typeWrap.className = 'cp-field cp-full';
    typeWrap.innerHTML = `<label for="cpo-type">Type de ligne OPE</label><select id="cpo-type"><option value="">— Non précisé —</option>${global.CoreOpes.LINE_TYPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>`;
    typeWrap.insertAdjacentHTML('beforeend', '<small class="cp-hint">Reversement, RH ou Projet.</small>');
    withHelp(typeWrap.querySelector('label'), global.CoreOpes.LINE_TYPE_COLUMN);
    form.appendChild(typeWrap);
    const typeSelect = typeWrap.querySelector('select');
    if (existing && global.CoreOpes.LINE_TYPES.includes(text(existing[global.CoreOpes.LINE_TYPE_COLUMN]))) typeSelect.value = text(existing[global.CoreOpes.LINE_TYPE_COLUMN]);

    // Les montants et dates de l'import (lecture seule), seulement pour une ligne existante.
    const ub = existing ? ubSection(existing) : null;
    if (ub) form.appendChild(ub);

    const close = () => modal.remove();
    modal.querySelector('[data-cp-close]').onclick = close;
    modal.querySelector('[data-cp-cancel]').onclick = close;

    modal.querySelector('[data-cp-save]').onclick = async () => {
      const error = modal.querySelector('.cp-error'), button = modal.querySelector('[data-cp-save]');
      const nOpe = opeInput.value.trim();
      const installeChez = Number(structureSelect.value) || null;
      // Le numéro peut manquer tant que la ligne n'est pas ouverte, à condition de savoir où elle le sera.
      if (!nOpe && !installeChez) {
        error.textContent = 'Renseignez le numéro de la ligne OPE ou, à défaut, la structure où elle sera ouverte (l\'un des deux est obligatoire).';
        return;
      }
      button.disabled = true;
      error.textContent = '';
      try {
        const fields = { N_OPE: nOpe, installe_chez: installeChez };
        // Le type n'est écrit que s'il est choisi ou s'il change (une ligne sans type n'en reçoit pas, et n'oblige pas à créer la colonne).
        const typeColumn = global.CoreOpes.LINE_TYPE_COLUMN, lineType = typeSelect.value;
        const typeChanged = existing ? lineType !== text(existing[typeColumn]) : !!lineType;
        if (typeChanged) {
          if (lineType) await global.CoreGrist.ensureColumns('Lignes_OPE', [global.CoreOpes.lineTypeColumn()]);
          fields[typeColumn] = lineType;
        }
        if (existing) {
          await updateRecord(existing.id, fields);
          const saved = { ...existing, N_OPE: nOpe, installe_chez: installeChez, ...(typeChanged ? { [typeColumn]: lineType } : {}) };
          if (global.CoreState?.setTable) {
            global.CoreState.setTable('Lignes_OPE', rows('Lignes_OPE').map(row => String(row.id) === String(existing.id) ? saved : row));
          }
          close();
          if (typeof onSaved === 'function') onSaved(saved);
          return;
        }
        const result = await addRecord(fields);
        const current = rows('Lignes_OPE');
        let id = extractAddedRecordId(result);
        if (!id && nOpe) {
          const found = current.filter(row => row.N_OPE === nOpe).pop();
          id = found?.id;
        }
        if (!id) throw new Error('La ligne OPE a été créée mais son identifiant n’a pas pu être retrouvé.');

        const updated = { N_OPE: nOpe, installe_chez: installeChez, id: Number(id), ...(typeChanged ? { [typeColumn]: lineType } : {}) };
        if (global.CoreState?.setTable) {
          global.CoreState.setTable('Lignes_OPE', [...current, updated]);
        }
        if (originInput) {
          originInput.value = global.CoreUtils.opeLabel(updated);
          originInput.dataset.id = String(id);
          originInput._cpRefSync?.();
        }
        close();
      } catch (e) {
        button.disabled = false;
        global.CoreUtils.showErrorBox(error, e, `${existing ? 'Enregistrement' : 'Création'} impossible`, { what: `${existing ? 'modification' : 'création'} d'une ligne OPE (table Lignes_OPE)`, table: 'Lignes_OPE' });
      }
    };

    opeInput.focus();
    return modal;
  }

  // options.installeChez : id de la Structure proposée par défaut pour une ligne sans numéro.
  function openCreateOpeModal(initialName = '', originInput, options) {
    return openOpeModal({ initialName, originInput, defaultInstalleChez: options && options.installeChez });
  }

  // Ouvre la ligne OPE `ligneId` en modification ; `onSaved(ligne)` est appelé une fois enregistrée.
  function openEditOpeModal(ligneId, onSaved) {
    const existing = global.CoreUtils.findById(rows('Lignes_OPE'), ligneId);
    if (!existing) {
      global.CoreUtils.showToast('Ligne OPE introuvable', true);
      return null;
    }
    return openOpeModal({ existing, onSaved });
  }

  global.openCreateOpeModal = openCreateOpeModal;
  global.openEditOpeModal = openEditOpeModal;
}(window));
