/**
 * Doublons de Projets (point 14, 07/12/2026) — les règles de la fusion, SANS accès à Grist ni à l'écran (tests/suite-duplicates.js).
 *
 * Trois morceaux :
 *  - groupsOf(result, dismissed) : les groupes de lignes que la mesure (js/core/structure-audit.js) juge doublons, rangés par force du soupçon
 *    (« sure » quasi sûrs, « shell » lignes vides, « check » à vérifier), sans ceux qu'Antoine a écartés (« Pas un doublon ») ;
 *  - compare(input, ids, keepId, choices) : ce que la fusion ferait, ligne par ligne, champ par champ. Une valeur remplie qui manque sur la ligne
 *    gardée est REPRISE (bleu) ; deux valeurs remplies qui diffèrent sont un CONFLIT à choisir (orange), jamais devinée ; le reste est inchangé (gris).
 *    Les OPE sont des blocs (rang 1 à 4 : ligne, action, commentaire, bailleur, montants) : un bloc d'une OPE déjà sur la ligne gardée s'y fond champ
 *    par champ, un bloc d'une autre OPE prend le premier rang libre ; plus de rang libre = fusion refusée, avec la raison ;
 *  - describe(...) : le résumé d'une ligne pour la liste (OPE, montant, références).
 * La suppression, le report des références et l'annulation sont dans js/core/deletion-history.js (la même table pour les lignes OPE).
 */
(function (global) {
  'use strict';

  const BLOCK_RE = /^(Ligne_OPE|Action_Ligne_OPE_a_faire|Commentaire_ligne_OPE|Bailleur|c\d{4}_M\d0_[A-Za-z]+)(?:_([2-4]))?$/;
  const AMOUNT_BASE = /^c\d{4}_M\d0_/;
  const RANKS = [1, 2, 3, 4];
  const DEFAULTS = { Action_Ligne_OPE_a_faire: 'à determiner', Bailleur: 'InnovationS' };
  const KIND_OF = { 'dup-sure': 'sure', 'dup-shell': 'shell', 'dup-same': 'check', 'dup-near': 'check' };
  const NB = ' ';

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const idsOf = value => (Array.isArray(value) ? value.filter(item => typeof item === 'number' && item > 0) : (typeof value === 'number' && value > 0 ? [value] : []));
  const isEmpty = value => value == null || value === '' || value === false || value === 0 || (Array.isArray(value) && (value.length === 0 || (value.length === 1 && value[0] === 'L')));
  const hidden = id => id === 'id' || id === 'manualSort' || /^gristHelper_/.test(id);
  const suffix = rank => (rank > 1 ? `_${rank}` : '');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const money = value => `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NB)}${NB}€`;
  const cellEmpty = (base, value) => isEmpty(value) || (Object.prototype.hasOwnProperty.call(DEFAULTS, base) && String(value) === DEFAULTS[base]);
  const sortedKey = value => (Array.isArray(value) ? JSON.stringify(idsOf(value).slice().sort((a, b) => a - b)) : JSON.stringify(value));

  const KIND_LABELS = { sure: 'Quasi sûrs', shell: 'Lignes vides', check: 'À vérifier' };
  const TABLE_LABELS = { Notifications: 'Notifications', Instance_Points: 'Points d\'ODJ', Postes2: 'Postes en gestion', Export_VP: 'Export VP', ODJ: 'Ordres du jour', BudgetInnovationS: 'Budget InnovationS', Envoi_Postaux: 'Envois postaux', Envoie_Email_Notifications: 'E-mails de notification', RDE_Instance: 'RDE d\'instance', Projets: 'Projets rattachés' };
  const tableLabel = name => TABLE_LABELS[name] || String(name).replace(/_/g, ' ');

  // --- Groupes ---------------------------------------------------------------------------------------------------
  const keyOf = (kind, ids) => `${kind}:${ids.slice().sort((a, b) => a - b).join('-')}`;

  /**
   * result : sortie de StructureAudit.analyse ; dismissed : [[id, id…], …] (groupes écartés par Antoine). Rend { open: [groupes], dismissed: [groupes] } ;
   * un groupe : { key, kind: 'sure' | 'shell' | 'check', sub ('sure' | 'shell' | 'same' | 'near'), ids (la ligne à garder d'abord), signals }.
   */
  function groupsOf(result, dismissed) {
    const out = { open: [], dismissed: [] };
    if (!result || !Array.isArray(result.checks)) return out;
    const sets = (dismissed || []).map(ids => new Set(ids.map(Number)));
    result.checks.forEach(check => {
      const kind = KIND_OF[check.key];
      if (!kind) return;
      (check.clusters || []).forEach(cluster => {
        const group = { key: keyOf(kind, cluster.ids), kind, sub: check.key.replace(/^dup-/, ''), ids: cluster.ids.slice(), signals: (cluster.signals || []).slice() };
        (sets.some(set => group.ids.every(id => set.has(id))) ? out.dismissed : out.open).push(group);
      });
    });
    return out;
  }

  // --- Lecture d'une table Projets au format fetchTable ------------------------------------------------------------
  function reader(raw) {
    const index = new Map((raw.id || []).map((id, at) => [id, at]));
    return { has: id => index.has(id), get: (id, col) => { const at = index.get(id); return at === undefined || !raw[col] ? undefined : raw[col][at]; } };
  }
  const typeOf = (columns, col) => { const found = columns.find(item => item.id === col); return found ? found.type : ''; };
  const labelOfColumn = (columns, col) => { const found = columns.find(item => item.id === col); return found ? found.label : col; };

  // Texte d'une valeur de cellule : une référence se lit par le libellé de sa cible (ctx.labelOf(table, id)), une date en jj/mm/aaaa.
  function display(type, value, ctx, colId) {
    if (isEmpty(value)) return '—';
    const ref = /^(Ref|RefList):(.+)$/.exec(type || '');
    if (ref) {
      const label = id => (ctx && ctx.labelOf ? ctx.labelOf(ref[2], id) : '') || `#${id}`;
      return idsOf(value).map(label).join(', ') || '—';
    }
    if (/^Date/.test(type || '') && typeof value === 'number') { const d = new Date(value * 1000); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; }
    if (value === true) return 'Oui';
    if (typeof value === 'number' && /^(Numeric|Currency|Int)/.test(type || '')) return /^c\d{4}_|montant/i.test(colId || '') ? money(value) : String(value).replace('.', ',');
    const text = String(Array.isArray(value) ? value.filter(item => item !== 'L').join(', ') : value).replace(/\s+/g, ' ').trim();
    return text.length > 600 ? `${text.slice(0, 599)}…` : text; // jamais coupé à l'écran (le texte passe à la ligne) ; seul un texte de plusieurs paragraphes est abrégé
  }

  /**
   * input : { projets (table au format fetchTable), columns [{ id, type, isFormula, label }] de Projets, lignes (Lignes_OPE), refs { idDeProjet: { table: nombre } },
   *           labelOf(table, id) }.
   * ids : les lignes du groupe ; keepId : celle qu'on garde ; choices : { champ: idDeLigne } pour les conflits.
   */
  function compare(input, ids, keepId, choices) {
    const raw = input.projets, columns = input.columns || [], pick = choices || {};
    const read = reader(raw);
    const rows = [keepId].concat(ids.filter(id => id !== keepId));
    const others = rows.slice(1);
    const names = new Set(Object.keys(raw));
    const data = columns.filter(col => !col.isFormula && !hidden(col.id) && names.has(col.id));
    const dataIds = new Set(data.map(col => col.id));
    const lignes = input.lignes ? reader(input.lignes) : null;
    const opeCode = id => (lignes && lignes.has(id) ? String(lignes.get(id, 'N_OPE') || '') : '') || `OPE #${id}`;
    const ctx = { labelOf: input.labelOf };
    const final = {}, fields = [], blockers = [], sameLabels = [];
    let conflicts = 0;

    // Colonnes d'un rang OPE : { base → colonne } ; un rang n'existe que si sa colonne « ligne » existe dans Projets.
    const rankCols = {};
    data.forEach(col => {
      const match = BLOCK_RE.exec(col.id);
      if (!match) return;
      const rank = match[2] ? Number(match[2]) : 1;
      (rankCols[rank] = rankCols[rank] || {})[match[1]] = col.id;
    });
    const ranks = RANKS.filter(rank => rankCols[rank] && rankCols[rank].Ligne_OPE);
    const blockCols = new Set();
    ranks.forEach(rank => Object.keys(rankCols[rank]).forEach(base => blockCols.add(rankCols[rank][base])));
    Object.keys(rankCols).forEach(rank => Object.keys(rankCols[rank]).forEach(base => blockCols.add(rankCols[rank][base]))); // un rang sans colonne « ligne » reste hors des blocs : jamais touché

    // --- Champs ordinaires -------------------------------------------------------------------------------------
    data.forEach(col => {
      if (blockCols.has(col.id)) return;
      const vals = rows.map(id => ({ id, v: read.get(id, col.id) }));
      const keptValue = vals[0].v;
      const filled = vals.filter(item => !isEmpty(item.v));
      if (!filled.length) return;
      const entry = { key: col.id, label: col.label, type: col.type, vals, state: 'same', result: keptValue, group: 'champ' };
      if (/^RefList:/.test(col.type)) {
        const union = [];
        filled.forEach(item => idsOf(item.v).forEach(id => { if (!union.includes(id)) union.push(id); }));
        entry.result = ['L'].concat(union);
        entry.state = sortedKey(entry.result) === sortedKey(keptValue) ? 'same' : 'moved';
      } else {
        const distinct = new Map(); filled.forEach(item => { const key = sortedKey(item.v); if (!distinct.has(key)) distinct.set(key, item); });
        if (distinct.size === 1) {
          entry.result = filled[0].v;
          entry.state = isEmpty(keptValue) ? 'moved' : 'same';
        } else if (pick[col.id] != null && filled.some(item => item.id === pick[col.id])) {
          entry.result = filled.find(item => item.id === pick[col.id]).v;
          entry.state = 'picked';
          entry.pick = pick[col.id];
        } else { entry.state = 'conflict'; entry.result = keptValue; conflicts += 1; }
      }
      final[col.id] = entry.result;
      if (entry.state === 'same') { sameLabels.push(col.label); return; }
      fields.push(entry);
    });

    // --- Blocs OPE ---------------------------------------------------------------------------------------------
    const blockOf = (id, rank) => {
      const cols = rankCols[rank] || {}, cells = {};
      Object.keys(cols).forEach(base => { cells[base] = read.get(id, cols[base]); });
      const ope = idsOf(cells.Ligne_OPE);
      const empty = Object.keys(cells).every(base => (base === 'Ligne_OPE' ? !ope.length : cellEmpty(base, cells[base])));
      return { rank, id, ope, cells, empty };
    };
    const slots = ranks.map(rank => {
      const block = blockOf(keepId, rank);
      return { rank, ope: block.ope.slice(), cells: Object.assign({}, block.cells), empty: block.empty, from: Object.fromEntries(Object.keys(block.cells).map(base => [base, keepId])), moved: false, candidates: {} };
    });
    const opeBefore = slots.flatMap(slot => slot.ope);
    others.forEach(id => ranks.forEach(rank => {
      const block = blockOf(id, rank);
      if (block.empty) return;
      // Un bloc sans OPE dont chaque valeur remplie existe déjà, identique, dans un bloc de la ligne gardée n'apporte rien : il s'y fond.
      const alreadyThere = slot => !slot.empty && !block.ope.length && Object.keys(block.cells).every(base => base === 'Ligne_OPE' || cellEmpty(base, block.cells[base]) || same(block.cells[base], slot.cells[base]));
      const target = slots.find(slot => !slot.empty && (block.ope.length ? slot.ope.some(ope => block.ope.includes(ope)) : (!slot.ope.length && slot.rank === rank))) || slots.find(alreadyThere);
      if (target) {
        Object.keys(block.cells).forEach(base => {
          const incoming = block.cells[base];
          if (base === 'Ligne_OPE') { block.ope.forEach(ope => { if (!target.ope.includes(ope)) { target.ope.push(ope); target.cells.Ligne_OPE = ['L'].concat(target.ope); target.moved = true; } }); return; }
          if (cellEmpty(base, incoming)) return;
          (target.candidates[base] = target.candidates[base] || []).push({ id, v: incoming });
          if (cellEmpty(base, target.cells[base])) { target.cells[base] = incoming; target.from[base] = id; target.moved = true; }
        });
        return;
      }
      const free = slots.find(slot => slot.empty);
      if (!free) { blockers.push(block.ope.length ? `plus de ${ranks.length} OPE sur la ligne gardée (la ligne #${id} en apporte une de plus)` : `la ligne #${id} a des montants sans OPE qui diffèrent de ceux de la ligne gardée`); return; }
      free.ope = block.ope.slice(); free.cells = Object.assign({}, block.cells); free.empty = false; free.moved = true;
      Object.keys(block.cells).forEach(base => { free.from[base] = id; });
    }));
    // Conflits dans un bloc fondu : deux valeurs remplies qui diffèrent pour la même OPE.
    slots.forEach(slot => {
      Object.keys(slot.candidates).forEach(base => {
        const col = rankCols[slot.rank][base];
        const keptCell = read.get(keepId, col);
        const all = (cellEmpty(base, keptCell) ? [] : [{ id: keepId, v: keptCell }]).concat(slot.candidates[base]);
        const distinct = new Set(all.map(item => sortedKey(item.v)));
        if (distinct.size < 2) return;
        const label = `${slot.ope.map(opeCode).join(' + ')} · ${labelOfColumn(columns, col)}`;
        const vals = rows.map(id => ({ id, v: all.find(item => item.id === id) ? all.find(item => item.id === id).v : undefined }));
        const chosen = pick[col];
        if (chosen != null && all.some(item => item.id === chosen)) {
          slot.cells[base] = all.find(item => item.id === chosen).v; slot.moved = true;
          fields.push({ key: col, label, type: columns.find(item => item.id === col).type, vals, state: 'picked', result: slot.cells[base], pick: chosen, group: 'ope' });
        } else {
          slot.cells[base] = keptCell;
          conflicts += 1;
          fields.push({ key: col, label, type: columns.find(item => item.id === col).type, vals, state: 'conflict', result: keptCell, group: 'ope' });
        }
      });
    });
    slots.forEach(slot => Object.keys(slot.cells).forEach(base => { final[rankCols[slot.rank][base]] = slot.cells[base]; }));

    // Lignes de synthèse : les OPE et le montant total (somme des colonnes de montants de tous les rangs).
    const opesOfRow = id => ranks.flatMap(rank => blockOf(id, rank).ope).filter((ope, at, list) => list.indexOf(ope) === at);
    const totalOf = id => ranks.reduce((sum, rank) => sum + Object.keys(rankCols[rank]).filter(base => AMOUNT_BASE.test(base)).reduce((s, base) => s + (Number(read.get(id, rankCols[rank][base])) || 0), 0), 0);
    const opesAfter = slots.flatMap(slot => slot.ope).filter((ope, at, list) => list.indexOf(ope) === at);
    const totalAfter = slots.reduce((sum, slot) => sum + Object.keys(slot.cells).filter(base => AMOUNT_BASE.test(base)).reduce((s, base) => s + (Number(slot.cells[base]) || 0), 0), 0);
    const opeVals = rows.map(id => ({ id, v: opesOfRow(id) }));
    if (opeVals.some(item => item.v.length)) {
      const moved = opesAfter.some(ope => !opeBefore.includes(ope));
      fields.unshift({ key: '__ope', label: 'OPE', type: 'OPE', vals: opeVals, state: moved ? 'moved' : 'same', result: opesAfter, group: 'ope' }); // toujours montrée (cliquable) : c'est ce qui dit que ce sont les mêmes projets
    }
    const totalVals = rows.map(id => ({ id, v: totalOf(id) }));
    if (totalVals.some(item => item.v)) {
      const moved = totalAfter !== totalVals[0].v;
      if (moved) fields.push({ key: '__total', label: 'Montants', type: 'Total', vals: totalVals, state: 'moved', result: totalAfter, group: 'ope' });
      else sameLabels.push('Montants');
    }

    // Références des autres tables qui seront reportées sur la ligne gardée.
    const refTables = new Set();
    rows.forEach(id => Object.keys((input.refs && input.refs[id]) || {}).forEach(name => refTables.add(name)));
    const refs = Array.from(refTables).sort().map(name => {
      const per = Object.fromEntries(rows.map(id => [id, (input.refs && input.refs[id] && input.refs[id][name]) || 0]));
      return { table: name, label: tableLabel(name), per, moved: others.reduce((sum, id) => sum + per[id], 0) };
    }).filter(item => item.moved > 0);

    // Ce que la fusion écrit sur la ligne gardée.
    const changes = {};
    Object.keys(final).forEach(col => { if (dataIds.has(col) && !same(final[col], read.get(keepId, col)) && !(isEmpty(final[col]) && isEmpty(read.get(keepId, col)))) changes[col] = { avant: read.get(keepId, col), apres: final[col] }; });

    const header = rows.map(id => ({
      id, kept: id === keepId,
      name: global.CoreUtils.projectName({ Acronyme: read.get(id, 'Acronyme'), Projet: read.get(id, 'Projet') }), title: String(read.get(id, 'Projet') || ''),
      type: String(read.get(id, 'Type_projet') || '') || 'Projet',
      programme: display(typeOf(columns, 'Programme'), read.get(id, 'Programme'), ctx), instance: display(typeOf(columns, 'Instance_ratachee'), read.get(id, 'Instance_ratachee'), ctx),
      opes: opesOfRow(id).map(ope => ({ id: ope, code: opeCode(ope) })), refs: Object.values((input.refs && input.refs[id]) || {}).reduce((sum, n) => sum + n, 0), total: totalOf(id)
    }));
    fields.forEach(entry => {
      entry.shown = entry.vals.map(item => (entry.key === '__ope' ? (item.v.length ? item.v.map(opeCode).join(', ') : '—') : entry.type === 'Total' ? (item.v ? money(item.v) : '—') : display(entry.type, item.v, ctx, entry.key)));
      entry.resultText = entry.state === 'conflict' ? 'À choisir' : (entry.key === '__ope' ? opesAfter.map(opeCode).join(', ') : entry.type === 'Total' ? money(entry.result) : display(entry.type, entry.result, ctx, entry.key));
    });
    const reason = blockers[0] || (conflicts ? `${plural(conflicts, 'champ', 'champs')} à choisir (cases orange)` : '');
    return { keepId, others, header, fields, refs, same: sameLabels, conflicts, blockers, changes, ready: !reason, reason, opesAfter };
  }

  // Résumé d'une ligne de la liste : OPE, montant, références (pour le détail d'un groupe).
  function describe(input, id) {
    const read = reader(input.projets), columns = input.columns || [];
    const lignes = input.lignes ? reader(input.lignes) : null;
    const opes = [];
    let total = 0;
    RANKS.forEach(rank => {
      idsOf(read.get(id, `Ligne_OPE${suffix(rank)}`)).forEach(ope => { if (!opes.some(item => item.id === ope)) opes.push({ id: ope, code: (lignes && lignes.has(ope) ? String(lignes.get(ope, 'N_OPE') || '') : '') || `OPE #${ope}`, type: lignes && lignes.has(ope) ? String(lignes.get(ope, 'Type_ligne_OPE') || '') : '' }); });
      columns.forEach(col => { const match = BLOCK_RE.exec(col.id); if (match && AMOUNT_BASE.test(match[1]) && (match[2] ? Number(match[2]) : 1) === rank && !col.isFormula) total += Number(read.get(id, col.id)) || 0; });
    });
    const refs = (input.refs && input.refs[id]) || {};
    return {
      id, name: global.CoreUtils.projectName({ Acronyme: read.get(id, 'Acronyme'), Projet: read.get(id, 'Projet') }), title: String(read.get(id, 'Projet') || ''), type: String(read.get(id, 'Type_projet') || '') || 'Projet',
      programmeId: Number(read.get(id, 'Programme')) || 0, opes, total, refs: Object.keys(refs).map(name => ({ table: name, label: tableLabel(name), n: refs[name] })), refCount: Object.values(refs).reduce((sum, n) => sum + n, 0)
    };
  }

  // Nombre de références par ligne de Projets et par table, d'après les colonnes lues (`incoming` de StructureAudit.measure) et la colonne « Projet parent » de Projets.
  function countRefs(incoming, projets, parentColumn) {
    const out = {};
    const add = (id, table) => { if (!id) return; (out[id] = out[id] || {})[table] = ((out[id] || {})[table] || 0) + 1; };
    (incoming || []).forEach(ref => (ref.values || []).forEach(value => idsOf(value).forEach(id => add(id, ref.table))));
    if (projets && projets[parentColumn]) projets[parentColumn].forEach(value => idsOf(value).forEach(id => add(id, 'Projets')));
    return out;
  }

  global.DuplicatesLogic = { groupsOf, compare, describe, countRefs, display, keyOf, tableLabel, KIND_LABELS, plural, money };
})(typeof window !== 'undefined' ? window : globalThis);
