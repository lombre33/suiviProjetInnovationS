/**
 * Annuler / rétablir partout (07/12/2026, demande d'Antoine : « besoin d'un Contrôle Z partout sur le widget, notamment dans Instances »).
 *
 * UNE pile d'annulation pour tout le widget. Chaque écriture de données dans Grist (ajout, modification, suppression de ligne) passe par
 * `docApi.applyUserActions` : ce module s'y branche UNE fois (`install`, appelé par CoreGrist.ready) et en garde de quoi la défaire, sans que
 * aucune page ait à s'en occuper. Ctrl+Z (Cmd+Z) annule la dernière action, Ctrl+Y ou Ctrl+Maj+Z la rétablit ; un champ de saisie garde son
 * annuler natif ; un message « Annulé : … » dit ce qui a été défait. Deux boutons ↶ ↷ de l'en-tête font la même chose à la souris.
 *
 * Comment une écriture devient annulable
 *  - AVANT l'envoi, l'ancienne valeur de chaque cellule touchée est lue dans une copie des tables déjà lues par le widget (`cache`, alimentée par
 *    chaque fetchTable et tenue à jour par nos propres écritures) : aucun aller-retour de plus tant que la copie a moins de 5 minutes. Au-delà
 *    (ou table jamais lue), la table est relue d'abord, puis l'écriture part : les écritures restent dans l'ordre.
 *  - APRÈS la réponse de Grist (qui donne les numéros des lignes créées), le pas est posé sur la pile.
 *  - Un échec dans ce module ne bloque et ne change JAMAIS une écriture : le pire est un changement non annulable (un repère « non annulable »
 *    est alors posé, pour que Ctrl+Z ne remonte pas silencieusement par-dessus).
 *
 * Un pas = un GESTE de la personne : tout ce qui est écrit entre deux clics / touches / changements de champ forme un seul pas (enregistrer une
 * fiche qui écrit trois tables s'annule d'un coup). Une même cellule réécrite à moins de 4 s (saisie au fil de l'eau) reste un seul pas.
 *
 * Annuler ne devine jamais : l'état ACTUEL des lignes est relu dans Grist et comparé à ce que ce pas avait écrit. Si quelqu'un (ou une autre
 * action) a touché la cellule depuis, rien n'est écrit et le message dit laquelle. Une ligne supprimée est recréée sous son numéro d'origine,
 * avec les références qui pointaient vers elle.
 *
 * Hors pile (ils ont leur propre annulation) : brouillon et lots de l'import UB Invest, historique des suppressions (fusion de doublons), préférences,
 * tables de Publipostage+, et toute action de structure (création de table ou de colonne). Une écriture peut s'exclure avec `{ undo: false }` en
 * second argument d'applyUserActions, ou se nommer avec `{ undo: { label: '…' } }` ; l'option est retirée avant l'envoi à Grist.
 *
 * API : install, wire, mountUi, undo, redo, onChange, onApplied, offer, state, canUndo, canRedo ; purs (testés) : eq, buildPlan, describe.
 */
(function (global) {
  'use strict';

  const MAX_ENTRIES = 50;
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const MERGE_MS = 10 * 1000;
  const COALESCE_MS = 4 * 1000;
  const MAX_OPS = 1000;
  const MAX_REF_TABLES = 20;
  // Tables qui ne passent jamais par la pile : préférences, brouillon et journaux de l'import, historique des suppressions, Publipostage+.
  const UNTRACKED_TABLE = /^(_grist_|Preferences_Widget$|Import_|Depenses_OPE$|Historique_Suppressions$|Publipostage_|Brouillons_Projets$)/;
  const SCHEMA_ACTIONS = new Set(['AddTable', 'RemoveTable', 'RenameTable', 'AddColumn', 'ModifyColumn', 'RemoveColumn', 'RenameColumn', 'AddEmptyTable', 'SetDisplayFormula', 'AddVisibleColumn']);

  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const unique = list => Array.from(new Set(list));
  const hidden = col => col === 'id' || col === 'manualSort' || /^gristHelper_/.test(col);
  const clone = value => (value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value);
  const cut = (text, n) => { const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const trackedTable = name => typeof name === 'string' && !UNTRACKED_TABLE.test(name);

  // --- Égalité de deux valeurs de cellule (indulgente : vide = null = '' = 0 = false = liste vide ; ['L', 1] = [1]) ----------------------------------
  function norm(value) {
    if (value === undefined || value === null || value === false) return null;
    if (Array.isArray(value)) {
      const items = value.filter((item, i) => !(i === 0 && item === 'L'));
      return items.length ? items.map(norm) : null;
    }
    if (typeof value === 'string' && value.trim() !== '' && !isNaN(Number(value)) && String(Number(value)) === value.trim()) value = Number(value);
    if (value === '' || value === 0) return null;
    return value;
  }
  const eq = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

  // --- Libellés ----------------------------------------------------------------------------------------------------------------------------------
  const nameFirst = (...cols) => get => { for (const col of cols) { const v = get(col); if (v != null && String(v).trim() !== '') return String(v); } return ''; };
  const OBJECTS = {
    Projets: { one: 'Projet', many: 'projets', name: nameFirst('Acronyme', 'Projet', 'Nom') },
    Lignes_OPE: { one: 'Ligne OPE', many: 'lignes OPE', name: nameFirst('N_OPE', 'Nom', 'Libelle') },
    Annuaire: { one: 'Personne', many: 'personnes', name: get => nameFirst('nom_et_Prenom')(get) || [get('Prenom'), get('NOM')].filter(Boolean).join(' ') },
    Postes2: { one: 'Poste', many: 'postes', name: nameFirst('Nom_du_poste') },
    Structures: { one: 'Structure', many: 'structures', name: nameFirst('Nom_Complet', 'Nom') },
    Etablissements: { one: 'Établissement', many: 'établissements', name: nameFirst('Nom', 'Nom_Complet') },
    Programmes: { one: 'Programme', many: 'programmes', name: nameFirst('Programmes', 'Nom') },
    Notifications: { one: 'Notification', many: 'notifications', name: () => '' },
    Instances: { one: 'Instance', many: 'instances', name: nameFirst('Instances', 'Nom') },
    Suivi_Instance: { one: 'Séance', many: 'séances', name: () => '' },
    Instance_Points: { one: 'Point', many: 'points', name: nameFirst('Titre') },
    Instance_Invites: { one: 'Invité', many: 'invités', name: () => '' },
    Instance_Relectures: { one: 'Relecture', many: 'relectures', name: () => '' },
    Instance_Validations: { one: 'Étape validée', many: 'étapes validées', name: () => '' },
    Export_VP: { one: 'Mise à disposition du VP', many: 'mises à disposition du VP', name: () => '' }
  };
  // Noms de colonnes en clair pour les tables créées par le widget (leurs colonnes n'ont qu'un identifiant) ; les autres prennent le libellé de Grist.
  const COLUMN_LABELS = {
    Instance_Points: { Titre: 'titre', Duree_min: 'durée', Ordre: 'ordre', Nature: 'nature', Projets: 'projets', Invites: 'invités', Presentateurs: 'présentateurs', Lien_type: 'lien', Lien: 'lien', Parent: 'sous-point', Lie_a: 'lien avec un autre point', Notes: 'notes', Notes_cellule_op: 'notes de la cellule op', En_option: 'option', Grands_programmes: 'programmes', Seance: 'séance' },
    Instance_Invites: { Reponse: 'réponse', Dispo_de: 'disponible de', Dispo_a: 'disponible jusqu\'à', Commentaire: 'commentaire', Appel: 'appel', Ecrit_le: 'invitation écrite', Passage_envoye_le: 'passage envoyé', Passage_envoye_heure: 'horaire de passage', Origine: 'origine', Personne: 'personne', Seance: 'séance' },
    Suivi_Instance: { date: 'date', Heure: 'heure', Salle: 'salle', Numero: 'numéro', Mail_invitation_le: 'mail d\'invitation', CR_V0_le: 'V0 du compte rendu', CR_V0_par: 'V0 par', CR_PDF: 'PDF du compte rendu', Mail_CR_le: 'envoi du compte rendu' },
    Instance_Relectures: { Statut: 'relecture', Relu_le: 'relu le', Personne: 'personne' },
    Instance_Validations: { Etape: 'étape', Date: 'date', Par: 'validé par' },
    Export_VP: { A_envoyer: 'à envoyer', Mis_a_dispo_le: 'mise à disposition', Mis_a_dispo_par: 'mise à disposition par', Signee: 'signée' },
    Instances: { Heure_debut: 'heure de début', Duree_min: 'durée', Etapes_actives: 'étapes suivies', Relecteurs_CR: 'relecteurs du compte rendu', Invites_permanents: 'invités permanents', Modele_invitation: 'modèle d\'invitation', Modele_invitation_specifique: 'modèle d\'invitation spécifique', Modele_CR: 'modèle du compte rendu', Modele_notification: 'modèle de notification', Modele_courrier_notification: 'modèle de courrier' }
  };
  const humanize = id => String(id).replace(/^gristHelper_/, '').replace(/_+/g, ' ').trim();
  function columnLabel(table, col) {
    if (COLUMN_LABELS[table] && COLUMN_LABELS[table][col]) return COLUMN_LABELS[table][col];
    const grist = global.CoreGrist && global.CoreGrist.columnLabel ? global.CoreGrist.columnLabel(table, col) : '';
    return String(grist || humanize(col)).trim().toLowerCase();
  }
  const objectOf = table => OBJECTS[table] || { one: humanize(table), many: humanize(table), name: () => '' };
  const nameOfRow = (table, get) => { try { return cut(objectOf(table).name(get), 40); } catch (err) { return ''; } };
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  // Une phrase courte par pas : « Point « Revue » : durée », « Ajout : projet « INNOVX » », « 3 points : ordre ».
  function describeOps(ops) {
    if (!ops.length) return 'Modification';
    const op = ops[0];
    const obj = objectOf(op.table);
    const same = ops.filter(other => other.table === op.table && other.k === op.k);
    let label;
    if (op.k === 'set') {
      const cols = unique(same.flatMap(other => Object.keys(other.after))).map(col => columnLabel(op.table, col));
      const rows = unique(same.map(other => other.id)).length;
      const who = rows > 1 ? plural(rows, obj.one.toLowerCase(), obj.many) : (op.name ? `${obj.one} « ${op.name} »` : obj.one);
      label = `${who} : ${cols.slice(0, 3).join(', ')}${cols.length > 3 ? '…' : ''}`;
    } else {
      const verb = op.k === 'add' ? 'Ajout' : 'Suppression';
      label = same.length > 1 ? `${verb} : ${plural(same.length, obj.one.toLowerCase(), obj.many)}` : `${verb} : ${obj.one.toLowerCase()}${op.name ? ` « ${op.name} »` : ''}`;
    }
    const others = ops.length - same.length;
    return others > 0 ? `${label} (+${others})` : label;
  }

  // --- Copie des tables lues ---------------------------------------------------------------------------------------------------------------------
  const cache = new Map();      // table → { raw: table au format fetchTable (JAMAIS modifiée en place), at }
  const versions = new Map();   // table → nombre d'écritures vues (une lecture partie avant une écriture ne remplace pas la copie)
  const indexes = new WeakMap();
  const versionOf = table => versions.get(table) || 0;
  const bump = table => versions.set(table, versionOf(table) + 1);
  function positionOf(raw, id) {
    let map = indexes.get(raw);
    if (!map) { map = new Map(); (raw.id || []).forEach((value, at) => map.set(value, at)); indexes.set(raw, map); }
    const at = map.get(Number(id));
    return at === undefined ? -1 : at;
  }
  function remember(table, raw, startVersion) {
    if (!trackedTable(table) || !raw || typeof raw !== 'object' || !Array.isArray(raw.id)) return;
    if (versionOf(table) !== startVersion) return;
    cache.set(table, { raw, at: Date.now() });
  }
  // Modifie la copie d'une table SANS toucher à l'objet que l'appelant d'origine a reçu : les colonnes changées sont recopiées.
  function mutate(table, fn) {
    bump(table);
    const entry = cache.get(table);
    if (!entry) return;
    const raw = Object.assign({}, entry.raw), own = new Set();
    const col = name => {
      if (!own.has(name)) { raw[name] = hasOwn(raw, name) ? raw[name].slice() : new Array((raw.id || []).length).fill(null); own.add(name); }
      return raw[name];
    };
    let ok = false;
    try { ok = fn({ raw, col, at: id => positionOf(entry.raw, id) }) !== false; } catch (err) { ok = false; }
    if (ok) cache.set(table, { raw, at: entry.at }); else cache.delete(table);
  }
  // Rejoue sur la copie ce que Grist vient d'accepter (une action qu'on ne sait pas suivre jette la copie de la table : elle sera relue au besoin).
  function applyToCache(actions, retValues) {
    (actions || []).forEach((action, index) => {
      if (!Array.isArray(action)) return;
      const kind = action[0], table = action[1];
      if (!trackedTable(table)) return;
      if (SCHEMA_ACTIONS.has(kind)) { bump(table); cache.delete(table); return; }
      const ret = retValues ? retValues[index] : undefined;
      const cell = (cols, c, i) => (Array.isArray(cols[c]) ? cols[c][i] : undefined);
      if (kind === 'UpdateRecord' || kind === 'BulkUpdateRecord') {
        const bulk = kind === 'BulkUpdateRecord', ids = bulk ? action[2] : [action[2]], cols = action[3] || {};
        mutate(table, w => {
          const old = cache.get(table).raw;
          const at = ids.map(id => positionOf(old, id));
          if (at.some(p => p < 0)) return false;
          Object.keys(cols).forEach(c => { const arr = w.col(c); ids.forEach((id, i) => { arr[at[i]] = bulk ? cell(cols, c, i) : cols[c]; }); });
          return true;
        });
      } else if (kind === 'AddRecord' || kind === 'BulkAddRecord') {
        const bulk = kind === 'BulkAddRecord', cols = action[3] || {};
        const rows = bulk ? (action[2] || []).map((id, i) => ({ id: Number(id) || Number(Array.isArray(ret) ? ret[i] : 0) || 0, fields: Object.keys(cols).reduce((o, c) => { o[c] = cell(cols, c, i); return o; }, {}) }))
          : [{ id: Number(action[2]) || Number(ret) || 0, fields: cols }];
        mutate(table, w => {
          const old = cache.get(table).raw;
          if (rows.some(row => !row.id || positionOf(old, row.id) >= 0)) return false;
          rows.forEach(row => Object.keys(row.fields).forEach(c => { if (!hasOwn(w.raw, c)) w.col(c); }));
          const names = Object.keys(w.raw);
          rows.forEach(row => names.forEach(c => { w.col(c).push(c === 'id' ? row.id : (hasOwn(row.fields, c) ? row.fields[c] : null)); }));
          return true;
        });
      } else if (kind === 'RemoveRecord' || kind === 'BulkRemoveRecord') {
        const ids = kind === 'RemoveRecord' ? [action[2]] : (action[2] || []);
        mutate(table, w => {
          const old = cache.get(table).raw;
          const at = ids.map(id => positionOf(old, id)).filter(p => p >= 0).sort((x, y) => y - x);
          Object.keys(w.raw).forEach(c => { const arr = w.col(c); at.forEach(p => arr.splice(p, 1)); });
          return true;
        });
      } else { bump(table); cache.delete(table); }
    });
  }

  // --- Plan : ce qu'il faut garder d'une écriture pour la défaire (PUR : tout ce qu'il lit passe par `ctx`) ----------------------------------------
  // ctx : { raw(table) → table lue (récente) ou null, settled (les tables manquantes viennent d'être relues), isFormula(table, col), refColumns(table) → [{ table, col }] }
  // Rend { ok, reason, ops, missing, tables, noop }. Un pas = des `ops` :
  //   { k: 'set', table, id, before: { col: v }, after: { col: v }, name }   modification
  //   { k: 'add', table, id (connu après la réponse de Grist), fields, name } ajout
  //   { k: 'del', table, id, fields, refs: [{ table, col, id, before, after }], name }   suppression
  function buildPlan(actions, ctx) {
    const ops = [], missing = new Set(), tables = new Set(), overlay = new Map();
    let reason = '';
    const fail = why => { if (!reason) reason = why; };
    const key = (t, id, col) => `${t}\u0001${id}\u0001${col}`;
    const read = (t, id, col) => {
      const k = key(t, id, col);
      if (overlay.has(k)) return { ok: true, value: overlay.get(k) };
      const raw = ctx.raw(t);
      if (!raw) { missing.add(t); return { ok: false }; }
      const at = positionOf(raw, id);
      if (at < 0) { if (!ctx.settled) missing.add(t); else fail(`ligne ${id} introuvable dans ${t}`); return { ok: false }; }
      if (!hasOwn(raw, col)) { if (!ctx.settled) { missing.add(t); return { ok: false }; } return { ok: true, value: null }; }
      return { ok: true, value: raw[col][at] };
    };
    const getter = (t, id) => col => { const r = read(t, id, col); return r.ok ? r.value : undefined; };
    const rowsOf = action => {
      const kind = action[0];
      if (kind === 'UpdateRecord') return [{ id: Number(action[2]), fields: action[3] || {} }];
      if (kind === 'BulkUpdateRecord') return (action[2] || []).map((id, i) => ({ id: Number(id), fields: Object.keys(action[3] || {}).reduce((o, c) => { o[c] = action[3][c][i]; return o; }, {}) }));
      if (kind === 'AddRecord') return [{ id: Number(action[2]) || null, fields: action[3] || {} }];
      if (kind === 'BulkAddRecord') return (action[2] || []).map((id, i) => ({ id: Number(id) || null, fields: Object.keys(action[3] || {}).reduce((o, c) => { o[c] = action[3][c][i]; return o; }, {}) }));
      return (kind === 'RemoveRecord' ? [action[2]] : action[2] || []).map(id => ({ id: Number(id), fields: {} }));
    };
    (actions || []).forEach((action, index) => {
      if (!Array.isArray(action)) { fail('action illisible'); return; }
      const kind = action[0], table = action[1];
      if (SCHEMA_ACTIONS.has(kind)) return;
      if (!trackedTable(table)) return;
      if (!['UpdateRecord', 'BulkUpdateRecord', 'AddRecord', 'BulkAddRecord', 'RemoveRecord', 'BulkRemoveRecord'].includes(kind)) { fail(`action ${kind} non suivie`); return; }
      tables.add(table);
      rowsOf(action).forEach((row, at) => {
        if (kind === 'UpdateRecord' || kind === 'BulkUpdateRecord') {
          const before = {}, after = {};
          let unread = false;
          Object.keys(row.fields).forEach(col => {
            if (hidden(col)) return;
            const r = read(table, row.id, col);
            if (!r.ok) { unread = true; return; }
            if (eq(r.value, row.fields[col])) return; // rien ne change : rien à défaire
            before[col] = clone(r.value); after[col] = clone(row.fields[col]);
          });
          const cols = Object.keys(after);
          if (unread || !cols.length) return;
          const name = nameOfRow(table, getter(table, row.id));
          cols.forEach(col => overlay.set(key(table, row.id, col), after[col]));
          ops.push({ k: 'set', table, id: row.id, before, after, name });
        } else if (kind === 'AddRecord' || kind === 'BulkAddRecord') {
          const fields = {};
          Object.keys(row.fields).forEach(col => { if (!hidden(col)) fields[col] = clone(row.fields[col]); });
          Object.keys(fields).forEach(col => { if (row.id) overlay.set(key(table, row.id, col), fields[col]); });
          ops.push({ k: 'add', table, id: row.id, fields, name: nameOfRow(table, col => fields[col]), slot: { action: index, at, bulk: kind === 'BulkAddRecord' } });
        } else {
          const raw = ctx.raw(table);
          if (!raw) { missing.add(table); return; }
          const pos = positionOf(raw, row.id);
          if (pos < 0) { if (!ctx.settled) missing.add(table); else fail(`ligne ${row.id} introuvable dans ${table}`); return; }
          const fields = {};
          Object.keys(raw).forEach(col => { if (!hidden(col) && !(ctx.isFormula && ctx.isFormula(table, col))) fields[col] = clone(raw[col][pos]); });
          const refs = [];
          (ctx.refColumns ? ctx.refColumns(table) : []).forEach(ref => {
            const other = ctx.raw(ref.table);
            if (!other) { missing.add(ref.table); return; }
            if (!hasOwn(other, ref.col)) return;
            (other.id || []).forEach((otherId, otherAt) => {
              if (ref.table === table && otherId === row.id) return;
              const value = other[ref.col][otherAt];
              const mentions = Array.isArray(value) ? value.includes(row.id) : Number(value) === row.id;
              if (!mentions) return;
              const after = Array.isArray(value) ? ['L'].concat(value.filter(item => typeof item === 'number' && item !== row.id)) : 0;
              refs.push({ table: ref.table, col: ref.col, id: otherId, before: clone(value), after });
            });
          });
          ops.push({ k: 'del', table, id: row.id, fields, refs, name: nameOfRow(table, col => fields[col]) });
        }
      });
    });
    if (ops.length > MAX_OPS) fail(`trop de lignes à la fois (${ops.length})`);
    return { ok: !reason && !missing.size, reason, ops, missing, tables, noop: !reason && !missing.size && !ops.length && tables.size > 0 };
  }

  // --- Exécution : rejouer un pas dans un sens ou dans l'autre, après avoir relu l'état ACTUEL ------------------------------------------------------
  function simulation(raws) {
    const rows = new Map(); // table → Map(id → { col: valeur modifiée })
    const gone = new Set(), born = new Map();
    const bucket = t => { if (!rows.has(t)) rows.set(t, new Map()); return rows.get(t); };
    return {
      has(t, id) { if (born.has(`${t}|${id}`)) return true; if (gone.has(`${t}|${id}`)) return false; const raw = raws[t]; return !!raw && positionOf(raw, id) >= 0; },
      get(t, id, col) {
        const over = bucket(t).get(id);
        if (over && hasOwn(over, col)) return over[col];
        const raw = raws[t];
        if (!raw || !hasOwn(raw, col)) return undefined;
        const at = positionOf(raw, id);
        return at < 0 ? undefined : raw[col][at];
      },
      set(t, id, col, value) { const m = bucket(t); if (!m.has(id)) m.set(id, {}); m.get(id)[col] = value; },
      add(t, id, fields) { gone.delete(`${t}|${id}`); born.set(`${t}|${id}`, true); const m = bucket(t); m.set(id, Object.assign({}, fields)); },
      remove(t, id) { born.delete(`${t}|${id}`); gone.add(`${t}|${id}`); bucket(t).delete(id); }
    };
  }
  const NAMES = { undo: 'annulé', redo: 'rétabli' };
  // Actions à envoyer pour défaire (`undo`) ou refaire (`redo`) ces `ops`, ou le premier conflit constaté.
  function stepActions(ops, direction, raws) {
    const sim = simulation(raws), actions = [];
    const seq = direction === 'undo' ? ops.slice().reverse() : ops.slice();
    const conflict = (op, what) => ({ op, what, table: op.table, id: op.id });
    for (const op of seq) {
      const here = col => sim.get(op.table, op.id, col);
      if (op.k === 'set') {
        const expect = direction === 'undo' ? op.after : op.before, target = direction === 'undo' ? op.before : op.after;
        if (!sim.has(op.table, op.id)) return { ok: false, conflict: conflict(op, 'la ligne a été supprimée depuis') };
        for (const col of Object.keys(expect)) if (!eq(here(col), expect[col])) return { ok: false, conflict: Object.assign(conflict(op, 'modifié depuis'), { col }) };
        actions.push(['UpdateRecord', op.table, op.id, clone(target)]);
        Object.keys(target).forEach(col => sim.set(op.table, op.id, col, target[col]));
      } else if ((op.k === 'add') === (direction === 'undo')) {
        // retirer une ligne : annuler un ajout, ou rétablir une suppression
        if (!sim.has(op.table, op.id)) return { ok: false, conflict: conflict(op, 'la ligne a déjà disparu') };
        if (op.k === 'add') for (const col of Object.keys(op.fields)) if (!eq(here(col), op.fields[col])) return { ok: false, conflict: Object.assign(conflict(op, 'modifiée depuis'), { col }) };
        actions.push(['RemoveRecord', op.table, op.id]);
        sim.remove(op.table, op.id);
      } else {
        // recréer une ligne sous son numéro d'origine : annuler une suppression, ou rétablir un ajout
        if (sim.has(op.table, op.id)) return { ok: false, conflict: conflict(op, 'ce numéro de ligne est déjà pris') };
        actions.push(['AddRecord', op.table, op.id, clone(op.fields)]);
        sim.add(op.table, op.id, op.fields);
        if (op.k === 'del') (op.refs || []).forEach(ref => {
          if (!sim.has(ref.table, ref.id)) return;
          const now = sim.get(ref.table, ref.id, ref.col);
          if (eq(now, ref.before) || !eq(now, ref.after)) return; // déjà en place, ou modifiée depuis : on n'y touche pas
          actions.push(['UpdateRecord', ref.table, ref.id, { [ref.col]: clone(ref.before) }]);
          sim.set(ref.table, ref.id, ref.col, ref.before);
        });
      }
    }
    return { ok: true, actions };
  }
  const conflictText = c => {
    const obj = objectOf(c.table);
    const where = `${obj.one.toLowerCase()} n°${c.id}`;
    return c.col ? `« ${columnLabel(c.table, c.col)} » de ${where} est ${c.what}` : `${where} : ${c.what}`;
  };

  // --- Pile ----------------------------------------------------------------------------------------------------------------------------------------
  let done = [], undone = [];
  let busy = false, nextId = 1, gesture = 0;
  let api = null;                   // { fetch, apply } : les fonctions d'origine de docApi
  const changeListeners = new Set(), appliedListeners = new Set();
  const emit = () => { changeListeners.forEach(fn => { try { fn(); } catch (err) { /* sans objet */ } }); refreshUi(); };

  function ctxFor(settled) {
    return {
      settled,
      raw: table => { const e = cache.get(table); return e && (settled || Date.now() - e.at < CACHE_TTL_MS) ? e.raw : null; },
      isFormula: (t, c) => !!(global.CoreGrist && global.CoreGrist.isFormulaColumn && global.CoreGrist.isFormulaColumn(t, c)),
      refColumns: target => {
        const out = [], grist = global.CoreGrist;
        if (!grist || !grist.knownTableIds || !grist.columnTypes) return out;
        grist.knownTableIds().forEach(t => {
          if (!trackedTable(t) || out.length >= MAX_REF_TABLES * 4) return;
          const types = grist.columnTypes(t) || {};
          Object.keys(types).forEach(c => { const m = /^Ref(?:List)?:(.+)$/.exec(types[c]); if (m && m[1] === target) out.push({ table: t, col: c }); });
        });
        return out;
      }
    };
  }
  async function refresh(table) {
    const start = versionOf(table);
    const raw = await api.raw(table);
    remember(table, raw, start);
    return !!(raw && Array.isArray(raw.id));
  }

  function pushEntry(plan, label, at) {
    const now = Date.now();
    const top = done[done.length - 1];
    if (top && !top.barrier && now - top.last < MERGE_MS && top.gesture === at) {
      top.ops = top.ops.concat(plan.ops); top.last = now;
      if (label) top.label = label; else if (!top.explicit) top.label = describeOps(top.ops);
      if (label) top.explicit = true;
      top.tables = unique(top.tables.concat(Array.from(plan.tables)));
    } else {
      // Même cellule réécrite tout de suite (saisie au fil de l'eau) : un seul pas, de la toute première valeur à la dernière.
      const sig = ops => ops.every(o => o.k === 'set') ? ops.map(o => `${o.table}|${o.id}|${Object.keys(o.after).sort().join(',')}`).sort().join(';') : '';
      if (top && !top.barrier && now - top.last < COALESCE_MS && sig(plan.ops) && sig(plan.ops) === sig(top.ops)) {
        top.ops.forEach(old => { const next = plan.ops.find(o => o.table === old.table && o.id === old.id); if (next) old.after = next.after; });
        top.last = now; top.gesture = at;
        if (top.ops.every(o => Object.keys(o.after).every(col => eq(o.before[col], o.after[col])))) done.pop(); // revenu au point de départ : plus rien à défaire
      } else {
        done.push({ id: nextId++, label: label || describeOps(plan.ops), explicit: !!label, ops: plan.ops.slice(), tables: Array.from(plan.tables), gesture: at, at: now, last: now });
      }
    }
    undone = [];
    if (done.length > MAX_ENTRIES) done.splice(0, done.length - MAX_ENTRIES);
    emit();
  }
  function pushBarrier(label, why, at) {
    done.push({ id: nextId++, barrier: true, label, why, ops: [], tables: [], gesture: at, at: Date.now(), last: Date.now() });
    undone = [];
    if (done.length > MAX_ENTRIES) done.splice(0, done.length - MAX_ENTRIES);
    emit();
  }

  // Remplit les numéros des lignes créées d'après la réponse de Grist ; faux si l'un manque (le pas ne pourrait pas être défait).
  function settle(plan, result) {
    const ret = (result && result.retValues) || [];
    for (const op of plan.ops) {
      if (op.k !== 'add' || op.id) continue;
      const value = ret[op.slot.action];
      const id = Number(Array.isArray(value) ? value[op.slot.at] : value);
      if (!id) return false;
      op.id = id;
    }
    plan.ops.forEach(op => { delete op.slot; });
    return true;
  }

  // --- Branchement sur docApi ----------------------------------------------------------------------------------------------------------------------
  // Interrupteur : `CoreUndo.config.enabled = false` (avant l'ouverture du document) laisse docApi intact, sans aucune enveloppe.
  const config = { enabled: true };
  function install(docApi) {
    if (!config.enabled || !docApi || typeof docApi !== 'object' || docApi.__undoInstalled) return false;
    const origFetch = docApi.fetchTable, origApply = docApi.applyUserActions;
    if (typeof origFetch !== 'function' || typeof origApply !== 'function') return false;
    // `doc` : l'objet docApi tel que le voit le reste du widget (couches d'annotation d'accès comprises) ; les relectures et les écritures d'annulation passent par lui.
    api = { doc: docApi, raw: name => origFetch.call(docApi, name) };
    let gate = null; // lecture préalable en cours : les écritures suivantes attendent derrière, pour garder leur ordre

    const patchedFetch = function (name, ...rest) {
      const start = versionOf(name);
      const result = origFetch.call(this, name, ...rest);
      if (result && typeof result.then === 'function') result.then(raw => { try { remember(name, raw, start); } catch (err) { /* sans objet */ } }, () => {});
      return result;
    };

    const patchedApply = function (actions, options) {
      let sent = options, meta = null;
      if (options && typeof options === 'object' && hasOwn(options, 'undo')) {
        meta = options.undo;
        const rest = Object.assign({}, options); delete rest.undo;
        sent = Object.keys(rest).length ? rest : undefined;
      }
      const tracked = meta !== false && Array.isArray(actions);
      const send = () => (sent === undefined ? origApply.call(docApi, actions) : origApply.call(docApi, actions, sent));
      const label = meta && typeof meta === 'object' && meta.label ? String(meta.label) : '';
      const myGesture = gesture;

      // Écriture exclue de la pile (ou hors données) : elle part telle quelle ; la copie suit seulement ce qu'elle change.
      if (!tracked) {
        const result = gate ? gate.then(send, send) : send();
        if (result && typeof result.then === 'function') result.then(res => { try { applyToCache(actions, res && res.retValues); } catch (err) { /* sans objet */ } }, () => {});
        return result;
      }

      let plan = null;
      try { plan = buildPlan(actions, ctxFor(false)); } catch (err) { plan = { ok: false, reason: String(err && err.message || err), missing: new Set(), ops: [], tables: new Set() }; }
      const proceed = (finalPlan) => {
        const result = send();
        if (result && typeof result.then === 'function') {
          result.then(res => {
            try {
              applyToCache(actions, res && res.retValues);
              if (finalPlan.noop || (!finalPlan.tables.size && !finalPlan.reason)) return; // rien de suivi (structure, préférences) ou rien ne change
              if (!finalPlan.ok || !settle(finalPlan, res)) { pushBarrier(label || (finalPlan.ops.length ? describeOps(finalPlan.ops) : 'Modification'), finalPlan.reason || (finalPlan.missing && finalPlan.missing.size ? 'valeur d\'avant illisible' : 'numéro de ligne inconnu'), myGesture); return; }
              if (finalPlan.ops.length) pushEntry(finalPlan, label, myGesture);
            } catch (err) { console.warn('Annulation : pas non enregistré :', err && err.message); }
          }, () => {});
        }
        return result;
      };
      if (!plan.missing.size && !gate) return proceed(plan);
      // Une table à relire d'abord (jamais lue, ou copie de plus de 5 minutes) : les écritures qui suivent attendent derrière.
      const previous = gate;
      const pending = (async () => {
        if (previous) await previous.catch(() => {});
        let again = buildPlan(actions, ctxFor(false));
        if (again.missing.size) {
          const results = await Promise.all(Array.from(again.missing).map(t => refresh(t).catch(() => false)));
          again = buildPlan(actions, ctxFor(true));
          if (results.some(ok => !ok)) again.ok = false, again.reason = again.reason || 'table illisible';
        }
        return again;
      })();
      const run = pending.then(finalPlan => proceed(finalPlan));
      const mine = run.catch(() => {}).then(() => { if (gate === mine) gate = null; });
      gate = mine;
      return run;
    };
    // Un docApi non modifiable : rien ne peut être intercepté, l'annulation reste inactive (les écritures, elles, ne sont pas touchées).
    try { docApi.fetchTable = patchedFetch; docApi.applyUserActions = patchedApply; } catch (err) { return false; }
    if (docApi.fetchTable !== patchedFetch || docApi.applyUserActions !== patchedApply) return false;
    try { docApi.__undoInstalled = true; } catch (err) { /* sans objet */ }
    return true;
  }

  // --- Annuler / rétablir --------------------------------------------------------------------------------------------------------------------------
  function toast(text, isError, options) { if (global.CoreUtils && global.CoreUtils.showToast) global.CoreUtils.showToast(text, !!isError, options || null); }
  const labelOf = entry => (entry.label || 'Modification');

  async function step(direction) {
    if (busy) return { ok: false, busy: true };
    const from = direction === 'undo' ? done : undone;
    if (!from.length) { toast(direction === 'undo' ? 'Rien à annuler.' : 'Rien à rétablir.'); return { ok: false, empty: true }; }
    const entry = from[from.length - 1];
    if (entry.barrier) {
      from.pop(); emit();
      toast(`Non annulable : ${entry.label}. Ce changement reste ; Ctrl+Z remonte maintenant à l'action d'avant.`, true);
      return { ok: false, barrier: true };
    }
    if (!api) { toast('Annulation impossible : Grist n\'est pas prêt.', true); return { ok: false }; }
    busy = true; refreshUi();
    try {
      const names = unique(entry.ops.flatMap(op => [op.table].concat((op.refs || []).map(ref => ref.table))));
      const raws = {};
      await Promise.all(names.map(async t => { raws[t] = await api.doc.fetchTable(t); }));
      const built = stepActions(entry.ops, direction, raws);
      if (!built.ok) {
        // Un conflit : la liste est périmée pour ce pas, on le retire (relancer ne changerait rien) et on dit pourquoi.
        from.pop(); emit();
        toast(`Non ${NAMES[direction]} : ${conflictText(built.conflict)}.`, true);
        return { ok: false, conflict: built.conflict };
      }
      await api.doc.applyUserActions(built.actions, { undo: false }); // par la couche commune : annotation des refus d'accès, copie tenue à jour
      from.pop();
      (direction === 'undo' ? undone : done).push(entry);
      emit();
      await Promise.all(Array.from(appliedListeners).map(fn => { try { return Promise.resolve(fn({ direction, entry, tables: entry.tables.slice() })); } catch (err) { return null; } })).catch(() => {});
      if (direction === 'undo') toast(`Annulé : ${labelOf(entry)} · cliquez ici pour rétablir (Ctrl+Y)`, false, { duration: 7000, title: 'Rétablir (Ctrl+Y)', onClick: () => { redo(); } });
      else toast(`Rétabli : ${labelOf(entry)} · cliquez ici pour annuler (Ctrl+Z)`, false, { duration: 7000, title: 'Annuler (Ctrl+Z)', onClick: () => { undo(); } });
      return { ok: true, entry };
    } catch (err) {
      if (global.CoreUtils && global.CoreUtils.toastFailure) global.CoreUtils.toastFailure(err, direction === 'undo' ? 'Annulation impossible' : 'Rétablissement impossible', { what: `${direction === 'undo' ? 'annulation' : 'rétablissement'} : ${labelOf(entry)}`, table: entry.tables[0] });
      else toast(`${direction === 'undo' ? 'Annulation' : 'Rétablissement'} impossible : ${(err && err.message) || err}`, true);
      return { ok: false, error: err };
    } finally { busy = false; refreshUi(); }
  }
  const undo = () => step('undo');
  const redo = () => step('redo');

  // Un message d'action qui propose d'annuler : « … — cliquez ici pour annuler (Ctrl+Z) ». À appeler une fois l'écriture terminée (le pas est alors le dernier).
  function offer(message, options) {
    const top = done[done.length - 1];
    if (!top || top.barrier) { toast(message, false, options); return; }
    toast(`${message} · cliquez ici pour annuler (Ctrl+Z)`, false, { duration: (options && options.duration) || 9000, title: 'Annuler ce changement (Ctrl+Z)', onClick: () => { if (done[done.length - 1] === top) undo(); else toast('D\'autres changements ont suivi : Ctrl+Z les annule d\'abord.'); } });
  }

  // --- Clavier et boutons --------------------------------------------------------------------------------------------------------------------------
  const typing = el => !!el && (el.isContentEditable || (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(el.type || '')));
  const modalOpen = () => Array.from(global.document.querySelectorAll('.cp-modal:not(.cp-hidden), [aria-modal="true"]')).some(el => !el.hidden && !el.classList.contains('cp-hidden') && el.getClientRects().length > 0);
  function onKeydown(event) {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    const k = String(event.key || '').toLowerCase();
    const direction = k === 'z' ? (event.shiftKey ? 'redo' : 'undo') : (k === 'y' && !event.shiftKey ? 'redo' : null);
    if (!direction) return;
    if (typing(event.target) || typing(global.document.activeElement) || modalOpen()) return; // la touche part du champ qui a le curseur : un événement envoyé au document (tests, scripts) est jugé de même
    event.preventDefault();
    step(direction);
  }
  let wired = false;
  function wire() {
    if (wired || !global.document) return;
    wired = true;
    // Un « geste » = un clic, une touche, un changement de champ, un dépôt : tout ce qui est écrit entre deux gestes est UN pas.
    ['pointerdown', 'click', 'change', 'keydown', 'drop'].forEach(type => global.document.addEventListener(type, () => { gesture += 1; }, true));
    // Phase de remontée, sur window : les gestionnaires propres à une page (document) passent avant et peuvent garder la touche (defaultPrevented).
    global.addEventListener('keydown', onKeydown);
    mountUi();
  }
  function mountUi() {
    const doc = global.document;
    if (!doc) return;
    const undoBtn = doc.getElementById('btn-undo'), redoBtn = doc.getElementById('btn-redo');
    [[undoBtn, undo], [redoBtn, redo]].forEach(([button, fn]) => { if (button && !button.__undoWired) { button.__undoWired = true; button.addEventListener('click', () => { fn(); }); } });
    refreshUi();
  }
  function refreshUi() {
    const doc = global.document;
    if (!doc) return;
    const apply = (id, stack, verb, key, empty) => {
      const button = doc.getElementById(id);
      if (!button) return;
      const top = stack[stack.length - 1];
      const text = top ? `${verb} : ${top.barrier ? top.label + ' (non annulable)' : top.label} (${key})` : `${empty} (${key})`;
      button.title = text; button.setAttribute('aria-label', text);
      button.disabled = !top || busy;
    };
    apply('btn-undo', done, 'Annuler', 'Ctrl+Z', 'Rien à annuler');
    apply('btn-redo', undone, 'Rétablir', 'Ctrl+Y', 'Rien à rétablir');
  }

  const CoreUndo = {
    install, wire, mountUi, undo, redo, offer, config,
    canUndo: () => done.length > 0, canRedo: () => undone.length > 0,
    onChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); },
    onApplied(fn) { appliedListeners.add(fn); return () => appliedListeners.delete(fn); },
    state: () => ({ undo: done.map(e => ({ id: e.id, label: e.label, barrier: !!e.barrier, ops: e.ops.length, tables: e.tables.slice() })), redo: undone.map(e => ({ id: e.id, label: e.label, barrier: !!e.barrier, ops: e.ops.length, tables: e.tables.slice() })), busy }),
    top: () => (done.length ? done[done.length - 1] : null),
    eq, buildPlan, stepActions, describe: describeOps, columnLabel, applyToCache,
    // Pour les tests : repart d'une pile et d'une copie vides (les écouteurs des pages restent) ; `_gesture()` : un geste de plus.
    _reset() { done = []; undone = []; busy = false; cache.clear(); versions.clear(); gesture = 0; emit(); },
    _gesture() { gesture += 1; },
    _barrier(label, why) { pushBarrier(label, why || 'test', gesture); },
    _cache: () => cache,
    _expire(table) { const e = cache.get(table); if (e) e.at = 0; }
  };
  global.CoreUndo = CoreUndo;
})(window);
