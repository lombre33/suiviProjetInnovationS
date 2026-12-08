/**
 * Historique des suppressions (point 14, 07/12/2026) — UNE table commune, `Historique_Suppressions`, pour toute ligne que le widget supprime
 * réellement de Grist : doublons de Projets fusionnés (js/pages/duplicates-*.js), lignes OPE supprimées depuis la page OPE.
 *
 * Règle d'Antoine : la table d'origine reste propre (la ligne en trop disparaît tout de suite, aucune colonne « archivée »), mais tout est gardé
 * ici pour annuler. Une ligne d'historique = une suppression ou une fusion :
 *   Horodatage · Table_source ('Projets' | 'Lignes_OPE') · Motif ('fusion' | 'suppression' | 'retrait') · Libelle · Statut ('Faite' | 'Annulée') · Auteur
 *   Lignes      JSON : [{ id, fields }]  copie de chaque ligne supprimée, avec son identifiant d'origine (colonnes de données seulement) ;
 *   References  JSON : [{ table, column, row, avant, apres }]  colonnes Ref / RefList des AUTRES lignes qui pointaient dessus (reportées sur la
 *               ligne gardée pour une fusion, retirées pour une suppression) ;
 *   Modifs      JSON : { id, changes: { colonne: { avant, apres } } }  champs repris sur la ligne gardée (fusion).
 *
 * API (les écritures d'une suppression passent TOUTES par un seul applyUserActions : tout ou rien) :
 *   await DeletionHistory.prepare(io, { table, ids })   lit la structure du document et les colonnes qui pointent vers la table ;
 *   DeletionHistory.plan({ ...prepare, keepId?, label, motif?, changes?, at?, author?, detachOnly? })   PURE : { ok, reason?, actions, entry, counts } ;
 *               `detachOnly` : retire seulement les références (« Retirer du projet »), la ligne reste ; l'annulation les rétablit ;
 *   await DeletionHistory.apply(io, plan)               écrit (table d'historique créée au besoin) → { entryId, counts } ;
 *   await DeletionHistory.undo(io, entryId)             recrée les lignes sous leur identifiant d'origine, rétablit les références ;
 *   await DeletionHistory.mark(io, { table, ids, label }) une décision qui ne supprime rien (« Pas un doublon », motif 'écarté') ;
 *   await DeletionHistory.list(io, { table?, limit? })  les dernières suppressions (les plus récentes d'abord).
 * `io` : { read(nom) → table au format fetchTable, write(actions) → résultat d'applyUserActions, ensure() } ; omis, le widget utilise CoreGrist.
 *
 * Jamais deviné : structure du document illisible, ou table qui pointe vers la ligne mais illisible avec les droits de la personne → le plan est
 * REFUSÉ avec la raison (une référence non reportée deviendrait vide en silence dans Grist).
 */
(function (global) {
  'use strict';

  const TABLE = 'Historique_Suppressions';
  const COLUMNS = [
    { id: 'Horodatage', type: 'Text' }, { id: 'Table_source', type: 'Text' }, { id: 'Motif', type: 'Text' }, { id: 'Libelle', type: 'Text' },
    { id: 'Lignes', type: 'Text' }, { id: 'References', type: 'Text' }, { id: 'Modifs', type: 'Text' },
    { id: 'Statut', type: 'Text' }, { id: 'Auteur', type: 'Text' }, { id: 'Annule_le', type: 'Text' }
  ];
  const MAX_REF_TABLES = 20;
  const DONE = 'Faite', UNDONE = 'Annulée';

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const idsOf = value => (Array.isArray(value) ? value.filter(item => typeof item === 'number' && item > 0) : (typeof value === 'number' && value > 0 ? [value] : []));
  const hiddenColumn = id => id === 'id' || id === 'manualSort' || /^gristHelper_/.test(id);
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  // Nouvelle valeur d'une cellule Ref / RefList quand les lignes `gone` disparaissent : reportée sur `keepId` (fusion) ou retirée (suppression).
  function repoint(value, gone, keepId) {
    if (Array.isArray(value)) {
      const out = [];
      idsOf(value).forEach(id => { const next = gone.has(id) ? keepId : id; if (next > 0 && !out.includes(next)) out.push(next); });
      return ['L'].concat(out);
    }
    return gone.has(value) ? (keepId || 0) : value;
  }
  const mentions = (value, gone) => idsOf(value).some(id => gone.has(id));

  // Structure du document : { table → [{ id, type, isFormula, label }] } d'après _grist_Tables et _grist_Tables_column.
  function columnsByTable(tables, columns) {
    const name = new Map((tables.id || []).map((id, index) => [id, tables.tableId[index]]));
    const out = new Map();
    (columns.id || []).forEach((id, index) => {
      const table = name.get(columns.parentId[index]);
      if (!table) return;
      if (!out.has(table)) out.set(table, []);
      out.get(table).push({ id: columns.colId[index], type: String(columns.type[index] || ''), isFormula: !!(columns.isFormula || [])[index], label: String((columns.label && columns.label[index]) || columns.colId[index]) });
    });
    return out;
  }

  function rowOf(raw, id, columnsToKeep) {
    const at = (raw.id || []).indexOf(id);
    if (at === -1) return null;
    const fields = {};
    columnsToKeep.forEach(col => { if (Object.prototype.hasOwnProperty.call(raw, col)) fields[col] = raw[col][at]; });
    return fields;
  }

  function defaultIo() {
    const grist = global.CoreGrist;
    if (!grist) throw new Error('CoreGrist indisponible');
    let ensured = false;
    return {
      read: async name => { await grist.ready(); return grist.gristInstance.docApi.fetchTable(name); },
      // { undo: false } : cette suppression a SON annulation (l'historique ci-dessous, avec ses références) ; elle ne passe pas par la pile Ctrl+Z commune (js/core/undo.js).
      write: async actions => { await grist.ready(); return grist.gristInstance.docApi.applyUserActions(actions, { undo: false }); },
      ensure: async () => {
        if (ensured) return;
        await grist.ready();
        if (!await grist.ensureTable(TABLE, COLUMNS)) await grist.ensureColumns(TABLE, COLUMNS);
        ensured = true;
      }
    };
  }

  /**
   * Lit ce qu'il faut pour supprimer `ids` de `table` : les lignes (colonnes de données), la structure du document, les colonnes de TOUT le
   * document qui pointent vers cette table (hors formules) et, parmi leurs lignes, celles qui visent une ligne supprimée.
   */
  async function prepare(io, options) {
    io = io || defaultIo();
    const table = options.table, ids = (options.ids || []).map(Number);
    const reads = await Promise.all(['_grist_Tables', '_grist_Tables_column', table].map(name => io.read(name).catch(() => null)));
    const [metaTables, metaColumns, source] = reads;
    if (!metaTables || !metaColumns) throw new Error('structure du document illisible : impossible de reporter les références');
    if (!source) throw new Error(`table ${table} illisible`);
    const byTable = columnsByTable(metaTables, metaColumns);
    const own = byTable.get(table) || [];
    const writable = own.filter(col => !col.isFormula && !hiddenColumn(col.id)).map(col => col.id);
    const labels = {}, types = {};
    own.forEach(col => { labels[col.id] = col.label; types[col.id] = col.type; });
    const gone = new Set(ids);
    const wanted = new Map(); // table → [{ column, type }]
    byTable.forEach((list, name) => {
      if (/^_grist_/.test(name) || name === TABLE) return;
      list.forEach(col => {
        const match = /^(Ref|RefList):(.+)$/.exec(col.type);
        if (col.isFormula || !match || match[2] !== table) return;
        if (!wanted.has(name)) wanted.set(name, []);
        wanted.get(name).push({ column: col.id, type: match[1] });
      });
    });
    const names = Array.from(wanted.keys());
    const failed = names.slice(MAX_REF_TABLES).concat([]);
    const readable = names.slice(0, MAX_REF_TABLES);
    const data = await Promise.all(readable.map(name => (name === table ? Promise.resolve(source) : io.read(name)).catch(() => null)));
    const refs = [];
    readable.forEach((name, index) => {
      const raw = data[index];
      if (!raw) { failed.push(name); return; }
      wanted.get(name).forEach(({ column, type }) => {
        const values = raw[column];
        if (!values) return;
        const rows = [];
        (raw.id || []).forEach((id, at) => { if (!(name === table && gone.has(id)) && mentions(values[at], gone)) rows.push({ id, value: values[at] }); });
        refs.push({ table: name, column, type, rows });
      });
    });
    return { table, ids, source, writable, labels, types, refs, failed };
  }

  /**
   * Le plan d'une suppression (ou d'une fusion quand `keepId` est donné) : actions Grist + ligne d'historique. PURE.
   * `changes` : { colonne: { avant, apres } } = champs repris sur la ligne gardée.
   */
  function plan(input) {
    const table = input.table, ids = (input.ids || []).map(Number), keepId = Number(input.keepId) || 0;
    const refuse = reason => ({ ok: false, reason, actions: [], entry: null, counts: { deleted: 0, repointed: 0, changed: 0 } });
    if (!ids.length) return refuse('aucune ligne à supprimer');
    if (keepId && ids.includes(keepId)) return refuse('la ligne gardée ne peut pas être supprimée');
    const failed = input.failed || [];
    if (failed.length) return refuse(`${failed.join(', ')} ${failed.length > 1 ? 'sont illisibles' : 'est illisible'} avec vos droits : les références ne pourraient pas être reportées`);
    if (!input.source) return refuse(`table ${table} illisible`);
    // `detachOnly` : retirer la ou les lignes des références (ex. « Retirer du projet ») SANS les supprimer ; l'entrée d'historique n'a alors aucune ligne supprimée.
    const detachOnly = !!input.detachOnly;
    const deleted = [];
    for (const id of ids) {
      const fields = rowOf(input.source, id, input.writable || []);
      if (!fields) return refuse(`ligne #${id} introuvable dans ${table}`);
      if (!detachOnly) deleted.push({ id, fields });
    }
    if (keepId && !(input.source.id || []).includes(keepId)) return refuse(`ligne gardée #${keepId} introuvable dans ${table}`);
    const gone = new Set(ids);
    const changes = input.changes || {};
    const changed = Object.keys(changes).filter(col => !same(changes[col].avant, changes[col].apres));
    const references = [], actions = [];
    const grouped = new Map(); // « table|colonne » → { table, column, ids, values }
    (input.refs || []).forEach(ref => ref.rows.forEach(row => {
      if (!mentions(row.value, gone)) return;
      const apres = repoint(row.value, gone, keepId);
      if (same(apres, row.value)) return;
      references.push({ table: ref.table, column: ref.column, row: row.id, avant: row.value, apres });
      const key = `${ref.table}|${ref.column}`;
      if (!grouped.has(key)) grouped.set(key, { table: ref.table, column: ref.column, ids: [], values: [] });
      grouped.get(key).ids.push(row.id); grouped.get(key).values.push(apres);
    }));
    const entry = {
      Horodatage: input.at || new Date().toISOString(), Table_source: table, Motif: input.motif || (keepId ? 'fusion' : (detachOnly ? 'retrait' : 'suppression')), Libelle: input.label || '',
      Lignes: JSON.stringify(deleted), References: JSON.stringify(references),
      Modifs: keepId ? JSON.stringify({ id: keepId, changes: Object.fromEntries(changed.map(col => [col, changes[col]])) }) : '', // la ligne gardée est notée même sans champ repris
      Statut: DONE, Auteur: input.author || '', Annule_le: ''
    };
    actions.push(['AddRecord', TABLE, null, entry]); // en premier : l'identifiant de l'historique est le premier retour
    if (keepId && changed.length) actions.push(['UpdateRecord', table, keepId, Object.fromEntries(changed.map(col => [col, changes[col].apres]))]);
    grouped.forEach(group => actions.push(['BulkUpdateRecord', group.table, group.ids, { [group.column]: group.values }]));
    if (!detachOnly) actions.push(['BulkRemoveRecord', table, ids]);
    const where = new Map();
    references.forEach(ref => where.set(ref.table, (where.get(ref.table) || 0) + 1));
    return { ok: true, actions, entry, counts: { deleted: detachOnly ? 0 : ids.length, repointed: references.length, changed: changed.length, where: Object.fromEntries(where) } };
  }

  async function apply(io, built) {
    io = io || defaultIo();
    if (!built || !built.ok) throw new Error((built && built.reason) || 'suppression refusée');
    await io.ensure();
    const result = await io.write(built.actions);
    const entryId = Number(result && result.retValues && result.retValues[0]) || 0;
    return { entryId, counts: built.counts };
  }

  // Une ligne de la table d'historique, lue à plat.
  function entryOf(raw, at) {
    const json = (key, fallback) => { try { return raw[key] && raw[key][at] ? JSON.parse(raw[key][at]) : fallback; } catch (err) { return fallback; } };
    return {
      id: raw.id[at], at: String(raw.Horodatage[at] || ''), table: String(raw.Table_source[at] || ''), motif: String(raw.Motif[at] || ''), label: String(raw.Libelle[at] || ''),
      status: String(raw.Statut[at] || ''), author: String((raw.Auteur && raw.Auteur[at]) || ''), undoneAt: String((raw.Annule_le && raw.Annule_le[at]) || ''),
      deleted: json('Lignes', []), references: json('References', []), modifs: json('Modifs', null)
    };
  }

  /**
   * L'annulation d'une entrée : recrée les lignes sous leur identifiant, remet les références et les champs, marque l'entrée « Annulée ». PURE.
   * `current` : { table → table au format fetchTable } = l'état actuel des tables concernées. Une référence ou un champ qui a changé depuis n'est
   * PAS écrasé (compté dans `skipped`).
   */
  function undoPlan(entry, current) {
    const refuse = reason => ({ ok: false, reason, actions: [], counts: { restored: 0, references: 0, skipped: [] } });
    if (!entry) return refuse('suppression introuvable dans l\'historique');
    if (entry.status !== DONE) return refuse('déjà annulée');
    const source = current[entry.table];
    if (!source) return refuse(`table ${entry.table} illisible`);
    const taken = entry.deleted.filter(row => (source.id || []).includes(row.id));
    if (taken.length) return refuse(`${taken.length > 1 ? 'les lignes' : 'la ligne'} ${taken.map(row => `#${row.id}`).join(', ')} ${taken.length > 1 ? 'existent' : 'existe'} déjà dans ${entry.table} : annulation impossible`);
    const skipped = [], actions = [];
    entry.deleted.forEach(row => actions.push(['AddRecord', entry.table, row.id, row.fields]));
    const valueAt = (raw, column, id) => { const at = raw && raw.id ? raw.id.indexOf(id) : -1; return at === -1 || !raw[column] ? undefined : raw[column][at]; };
    const grouped = new Map();
    entry.references.forEach(ref => {
      const now = valueAt(current[ref.table], ref.column, ref.row);
      if (now === undefined) { skipped.push(`${ref.table} #${ref.row} (ligne disparue)`); return; }
      if (!same(now, ref.apres)) { skipped.push(`${ref.table} #${ref.row} (modifiée depuis)`); return; }
      const key = `${ref.table}|${ref.column}`;
      if (!grouped.has(key)) grouped.set(key, { table: ref.table, column: ref.column, ids: [], values: [] });
      grouped.get(key).ids.push(ref.row); grouped.get(key).values.push(ref.avant);
    });
    grouped.forEach(group => actions.push(['BulkUpdateRecord', group.table, group.ids, { [group.column]: group.values }]));
    let restoredFields = 0;
    if (entry.modifs && entry.modifs.changes) {
      const back = {};
      Object.keys(entry.modifs.changes).forEach(col => {
        const now = valueAt(source, col, entry.modifs.id);
        if (now === undefined) { skipped.push(`${entry.table} #${entry.modifs.id} (ligne gardée disparue)`); return; }
        if (!same(now, entry.modifs.changes[col].apres)) { skipped.push(`${col} de ${entry.table} #${entry.modifs.id} (modifié depuis)`); return; }
        back[col] = entry.modifs.changes[col].avant; restoredFields += 1;
      });
      if (Object.keys(back).length) actions.push(['UpdateRecord', entry.table, entry.modifs.id, back]);
    }
    actions.push(['UpdateRecord', TABLE, entry.id, { Statut: UNDONE, Annule_le: new Date().toISOString() }]);
    return { ok: true, actions, counts: { restored: entry.deleted.length, references: Array.from(grouped.values()).reduce((sum, group) => sum + group.ids.length, 0), fields: restoredFields, skipped } };
  }

  /**
   * Une décision qui ne supprime rien (« Pas un doublon » : motif 'écarté') : une ligne d'historique qui porte les identifiants, annulable comme le reste
   * (`undo` la marque « Annulée »). Rend { entryId }.
   */
  async function mark(io, options) {
    io = io || defaultIo();
    await io.ensure();
    const entry = { Horodatage: options.at || new Date().toISOString(), Table_source: options.table, Motif: options.motif || 'écarté', Libelle: options.label || '', Lignes: '', References: '', Modifs: JSON.stringify({ ids: options.ids }), Statut: DONE, Auteur: options.author || '', Annule_le: '' };
    const result = await io.write([['AddRecord', TABLE, null, entry]]);
    return { entryId: Number(result && result.retValues && result.retValues[0]) || 0 };
  }

  async function list(io, options) {
    io = io || defaultIo();
    let raw = null;
    try { raw = await io.read(TABLE); } catch (err) { return []; } // pas encore créée : rien n'a jamais été supprimé
    if (!raw || !Array.isArray(raw.id)) return [];
    const out = raw.id.map((id, at) => entryOf(raw, at));
    const wanted = options && options.table;
    return out.filter(entry => !wanted || entry.table === wanted).sort((a, b) => b.id - a.id).slice(0, (options && options.limit) || 50);
  }

  async function undo(io, entryId) {
    io = io || defaultIo();
    const raw = await io.read(TABLE).catch(() => null);
    const at = raw && raw.id ? raw.id.indexOf(Number(entryId)) : -1;
    if (at === -1) throw new Error('suppression introuvable dans l\'historique');
    const entry = entryOf(raw, at);
    const names = Array.from(new Set([entry.table].concat(entry.references.map(ref => ref.table))));
    const current = {};
    await Promise.all(names.map(async name => { current[name] = await io.read(name).catch(() => null); }));
    const built = undoPlan(entry, current);
    if (!built.ok) throw new Error(built.reason);
    await io.write(built.actions);
    return Object.assign({ entry }, built);
  }

  global.DeletionHistory = { TABLE, COLUMNS, prepare, plan, apply, undo, undoPlan, list, mark, repoint, plural, columnsByTable, _entryOf: entryOf };
})(typeof window !== 'undefined' ? window : globalThis);
