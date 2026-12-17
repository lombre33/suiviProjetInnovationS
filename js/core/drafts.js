/**
 * Brouillons de projet (demande d'Antoine du 15/12/2026 : « enregistrer en brouillon dans une table que le widget crée en tampon, les retrouver par user, et que ça se sauve en temps
 * réel dès qu'un élément est saisi »).
 *
 * Une saisie de projet est longue (sept onglets, budget, OPE) ; un refus de Grist à l'enregistrement (« création de ligne refusée par une règle d'accès sur la table Projets »)
 * la faisait perdre. Désormais chaque saisie est gardée AU FIL DE L'EAU, sans qu'aucune action soit demandée :
 *
 *  1. le NAVIGATEUR d'abord (localStorage), de façon synchrone : cela marche toujours, même sans aucun droit dans Grist (le brouillon d'un compte qui ne peut ni créer de ligne dans
 *     Projets ni créer de table ne doit jamais dépendre de Grist) ;
 *  2. puis GRIST (table `Brouillons_Projets`, créée par le widget au premier brouillon : une ligne par brouillon, l'auteur est inscrit par Grist lui-même, formule `user.Email`), à
 *     peine la frappe arrêtée, pour le retrouver depuis un autre ordinateur. Un refus de Grist (pas le droit de créer la table ou d'y écrire) ne perd rien : le brouillon reste dans
 *     le navigateur, le dit (« cet ordinateur seulement » + la raison) et n'est jamais retenté en boucle (un seul essai par session, « Réessayer » à la demande).
 *
 * Écrit seul par le widget : toujours `{ undo: false }` (jamais sur la pile Ctrl+Z), jamais dans une autre table, jamais le moindre refus compté dans la pastille d'accès
 * (js/core/access-diagnostic.js : table silencieuse). Un brouillon est CELUI D'UNE PERSONNE : ses lignes de Grist (colonne Auteur) et celles créées dans ce navigateur.
 *
 * API : save, flush, remove, restore, list, count, get, status, retryRemote, onChange, currentEmail, newKey, TABLE, SPEC, config, _reset.
 */
(function (global) {
  'use strict';

  const TABLE = 'Brouillons_Projets';
  const STORAGE_KEY = 'suiviProjetInnovationS:brouillons';
  // `Auteur` : colonne à formule d'évènement (calculée à la création de la ligne seulement, comme `Email_utilisateur` de Preferences_Widget) : Grist y inscrit l'adresse du compte
  // qui crée la ligne ; le widget ne l'écrit jamais.
  const SPEC = {
    table: TABLE,
    columns: [
      { id: 'Cle', type: 'Text' },
      { id: 'Auteur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 },
      { id: 'Titre', type: 'Text' },
      { id: 'Donnees', type: 'Text' },
      { id: 'Modifie', type: 'DateTime:Europe/Paris' },
      { id: 'Refus', type: 'Text' }
    ]
  };
  const config = { enabled: true, debounceMs: 600 };

  const items = new Map();        // cle → { cle, titre, donnees (JSON en texte), modifie (ms), gristId, synced (ms), refus }
  const timers = new Map();       // cle → minuterie de l'envoi à Grist
  const listeners = new Set();
  let remote = { state: 'idle', reason: '' };   // idle | ready | blocked
  let queue = Promise.resolve();
  let inflight = 0;
  let localOk = true;
  let email = '';
  let loaded = false;
  let deleted = {};   // cle → ms : brouillons supprimés ici dont la ligne de Grist reste à retirer (Grist était refusé à ce moment-là)

  const grist = () => (global.CoreGrist && global.CoreGrist.gristInstance) || null;
  const text = value => (value == null ? '' : String(value));
  const validEmail = value => { const s = text(value).trim(); return s.includes('@') ? s.toLowerCase() : ''; };

  // --- Navigateur --------------------------------------------------------------------------------------------------------------------------------
  function readStore() {
    try {
      const raw = JSON.parse(global.CoreUtils.storageGet(STORAGE_KEY) || 'null'); // la clé porte l'identifiant du document : jamais le brouillon d'un autre document (audit M2)
      if (raw && typeof raw === 'object' && raw.items && typeof raw.items === 'object') return { items: raw.items, deleted: raw.deleted && typeof raw.deleted === 'object' ? raw.deleted : {}, author: text(raw.author) };
    } catch (err) { /* illisible ou bloqué : on repart d'un stockage vide */ }
    return { items: {}, deleted: {}, author: '' };
  }
  function writeStore(store) {
    try { localOk = global.CoreUtils.storageSet(STORAGE_KEY, JSON.stringify(store)); return localOk; }
    catch (err) { localOk = false; return false; }
  }
  // Ce qui est en mémoire est ce qui fait foi dans la session ; le navigateur le recopie à chaque changement (et le rend au rechargement).
  function ensureLoaded() {
    if (loaded) return;
    loaded = true;
    const store = readStore();
    Object.keys(store.items).forEach(cle => { const item = store.items[cle]; if (item && typeof item === 'object' && !items.has(cle)) items.set(cle, Object.assign({ cle, titre: '', donnees: '', modifie: 0, gristId: null, synced: 0, refus: '' }, item)); });
    deleted = store.deleted;
    if (!email) email = validEmail(store.author);
  }
  function persist() {
    const store = { items: {}, deleted, author: email };
    items.forEach((item, cle) => { store.items[cle] = item; });
    return writeStore(store);
  }
  function emit(event) { listeners.forEach(fn => { try { fn(event || {}); } catch (err) { /* un afficheur défaillant ne bloque rien */ } }); }

  function newKey() { return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; }

  // --- Grist -------------------------------------------------------------------------------------------------------------------------------------
  function reasonOf(err, what) {
    const A = global.CoreAccess;
    try { if (A && typeof A.explain === 'function') return A.explain(err, { op: 'write', table: TABLE, what: what || 'enregistrement du brouillon' }).headline; } catch (e) { /* message brut ci-dessous */ }
    return text(err && err.message) || text(err) || 'erreur inconnue';
  }
  function block(reason) {
    remote = { state: 'blocked', reason: reason || 'Grist n\'a pas pu enregistrer le brouillon' };
    emit({ type: 'status' });
  }
  async function apply(actions) {
    const api = grist();
    if (!api) throw new Error('Grist n\'est pas prêt');
    return api.docApi.applyUserActions(actions, { undo: false });
  }
  async function findId(cle) {
    const api = grist();
    if (!api) return null;
    const data = await api.docApi.fetchTable(TABLE);
    const at = Array.isArray(data.Cle) ? data.Cle.indexOf(cle) : -1;
    return at >= 0 ? data.id[at] : null;
  }
  // La table existe déjà, ou vient d'être créée : { ok: true } ; sinon la raison. Création sûre (js/core/safe-schema.js) : sur un geste, document chargé, en une action.
  async function ensureTable() {
    if (remote.state === 'ready') return { ok: true };
    if (!global.CoreSafeSchema) return { ok: false, reason: 'La création de la table des brouillons est indisponible', transient: false };
    const res = await global.CoreSafeSchema.ensure(SPEC, { fromUser: true });
    if (res.status === 'created' || res.status === 'already') { remote = { state: 'ready', reason: '' }; return { ok: true }; }
    // « Refusé » par nos propres garde-fous (document encore en chargement) : rien n'est bloqué, le prochain enregistrement retentera.
    if (res.status === 'refused') return { ok: false, reason: res.reason, transient: true };
    return { ok: false, reason: global.CoreAccess && res.error ? reasonOf(res.error, 'création de la table des brouillons') : text(res.reason), transient: false };
  }

  async function push(cle) {
    timers.delete(cle);
    try {
      const item = items.get(cle);
      if (!item || remote.state === 'blocked' || !config.enabled) return;
      const stamp = item.modifie;
      const table = await ensureTable();
      if (!table.ok) { if (!table.transient) block(table.reason); return; }
      const current = items.get(cle);
      if (!current) return;   // supprimé pendant l'attente
      const values = { Cle: current.cle, Titre: current.titre, Donnees: current.donnees, Modifie: current.modifie / 1000, Refus: current.refus || '' };
      let id = current.gristId || await findId(current.cle);
      if (id) await apply([['UpdateRecord', TABLE, id, values]]);
      else {
        const response = await apply([['AddRecord', TABLE, null, values]]);
        id = global.CoreUtils && global.CoreUtils.extractAddedRecordId ? global.CoreUtils.extractAddedRecordId(response) : null;
        if (!id) id = await findId(current.cle);
      }
      const after = items.get(cle);
      if (after) { after.gristId = id || after.gristId; after.synced = Math.max(after.synced || 0, stamp); persist(); }
    } catch (err) {
      block(reasonOf(err));
    } finally {
      inflight = Math.max(0, inflight - 1);
      emit({ type: 'status', cle });
    }
  }
  function enqueue(cle) {
    inflight += 1;
    const run = () => push(cle);
    const next = queue.then(run, run);
    queue = next.catch(() => null);
    return next;
  }
  function schedule(cle) {
    if (timers.has(cle)) clearTimeout(timers.get(cle));
    if (!config.enabled || remote.state === 'blocked') { timers.delete(cle); return; }
    timers.set(cle, setTimeout(() => { timers.delete(cle); enqueue(cle); }, config.debounceMs));
  }

  // --- API ---------------------------------------------------------------------------------------------------------------------------------------
  // Garde la saisie : navigateur tout de suite (synchrone), Grist après `debounceMs` sans nouvelle frappe. `data` : { titre, donnees (JSON en texte), refus? }.
  function save(cle, data) {
    ensureLoaded();
    let item = items.get(cle);
    if (!item) { item = { cle, titre: '', donnees: '', modifie: 0, gristId: null, synced: 0, refus: '' }; items.set(cle, item); }
    if (data.titre !== undefined) item.titre = text(data.titre).slice(0, 200);
    if (data.donnees !== undefined) item.donnees = text(data.donnees);
    if (data.refus !== undefined) item.refus = text(data.refus).slice(0, 500);
    item.modifie = Date.now();
    delete deleted[cle];
    persist();
    schedule(cle);
    emit({ type: 'saved', cle });
    return status(cle);
  }

  // Envoie tout de suite ce qui attend (fermeture de la fiche, changement de brouillon). Rend la promesse de la file.
  function flush() {
    const waiting = Array.from(timers.keys());
    waiting.forEach(cle => { clearTimeout(timers.get(cle)); timers.delete(cle); if (remote.state !== 'blocked' && config.enabled) enqueue(cle); });
    return queue;
  }

  // « grist » : la ligne de Grist est à jour ; « pending » : un envoi attend ou court ; « local » : seulement dans ce navigateur (la raison dit pourquoi) ; « none » : nulle part.
  function status(cle) {
    ensureLoaded();
    const item = items.get(cle);
    if (!item) return { where: 'none', reason: '' };
    if (item.synced && item.synced >= item.modifie) return { where: 'grist', reason: '' };
    if (timers.has(cle) || (inflight > 0 && remote.state !== 'blocked')) return { where: 'pending', reason: '' };
    if (!localOk) return { where: remote.state === 'blocked' ? 'none' : 'pending', reason: remote.state === 'blocked' ? `Le navigateur refuse de garder le brouillon, et ${remote.reason.charAt(0).toLowerCase()}${remote.reason.slice(1)}` : '' };
    if (remote.state === 'blocked') return { where: 'local', reason: remote.reason };
    if (!config.enabled) return { where: 'local', reason: 'L\'enregistrement dans Grist est désactivé' };
    return { where: 'pending', reason: '' };
  }

  function get(cle) { ensureLoaded(); const item = items.get(cle); return item ? Object.assign({}, item) : null; }

  // Supprime le brouillon (navigateur + Grist). Rend ce qui a été retiré (pour « Annuler »). Si Grist refuse la suppression, la ligne est notée « à retirer » et ne réapparaît plus.
  async function remove(cle) {
    ensureLoaded();
    const item = items.get(cle);
    if (timers.has(cle)) { clearTimeout(timers.get(cle)); timers.delete(cle); }
    if (!item) return null;
    items.delete(cle);
    deleted[cle] = Date.now();
    persist();
    emit({ type: 'removed', cle });
    await purgeRemote(item);
    return item;
  }
  async function purgeRemote(item) {
    if (remote.state === 'blocked' || !grist()) return;
    const run = async () => {
      try {
        let id = item.gristId;
        if (!id && (item.synced || remote.state === 'ready')) id = await findId(item.cle).catch(() => null);
        if (id) await apply([['RemoveRecord', TABLE, id]]);
        delete deleted[item.cle]; persist();
      } catch (err) { /* la ligne reste notée « à retirer » : le prochain list() réessaie */ }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => null);
    await next;
  }

  // « Annuler » une suppression : le brouillon revient tel quel (même clé), renvoyé à Grist.
  function restore(item) {
    if (!item) return null;
    ensureLoaded();
    items.set(item.cle, Object.assign({}, item, { gristId: null, synced: 0 }));
    delete deleted[item.cle];
    persist();
    schedule(item.cle);
    emit({ type: 'saved', cle: item.cle });
    return get(item.cle);
  }

  // L'adresse du compte (pour reconnaître SES lignes de Grist) : celle de la page To Do si elle l'a lue, sinon la ligne de préférences de la personne (Email_utilisateur), sinon celle
  // que le navigateur a retenue d'une lecture précédente.
  async function currentEmail() {
    ensureLoaded();
    if (email) return email;
    const A = global.CoreAccess;
    const known = A && typeof A.identity === 'function' ? A.identity() : null;
    if (known && validEmail(known.email)) email = validEmail(known.email);
    if (!email && global.CoreGrist && global.CoreUtils && typeof global.CoreUtils.getCachedPrefsRowId === 'function') {
      try {
        const prefs = global.CoreUtils.getCachedPrefsRowId() ? await global.CoreGrist.getTable('Preferences_Widget', { shared: true }) : [];
        const row = global.CoreUtils.findCachedPrefsRow(prefs);
        email = validEmail(row && (row.Email_utilisateur || row.Todo_email));
      } catch (err) { /* table illisible ou absente : pas d'adresse */ }
    }
    if (email) persist();
    return email;
  }

  // Les brouillons de la personne, du plus récent au plus ancien : ceux de ce navigateur, et ceux de Grist qui portent son adresse (ou une clé déjà connue ici).
  // { cle, titre, donnees, modifie, where: 'grist' | 'local', refus }.
  async function list() {
    ensureLoaded();
    const mine = await currentEmail();
    const byKey = new Map();
    items.forEach((item, cle) => byKey.set(cle, Object.assign({}, item, { where: item.synced && item.synced >= item.modifie ? 'grist' : 'local' })));
    const api = grist();
    let tableThere = false;
    if (api && remote.state !== 'blocked' && global.CoreGrist && typeof global.CoreGrist.tableExists === 'function') {
      try { tableThere = remote.state === 'ready' || await global.CoreGrist.tableExists(TABLE, { trustSchema: true }); } catch (err) { tableThere = false; }
    }
    if (tableThere) {
      try {
        const data = await api.docApi.fetchTable(TABLE);
        const seen = new Set();
        (data.id || []).forEach((id, at) => {
          const cle = text(data.Cle && data.Cle[at]);
          if (!cle) return;
          seen.add(cle);
          const author = validEmail(data.Auteur && data.Auteur[at]);
          const known = items.has(cle);
          if (known && author && !email) email = author;   // une ligne que CE navigateur a créée porte l'adresse du compte : on la retient pour reconnaître les autres
          if (!(known || (mine && author === mine)) || deleted[cle]) return;
          const modifie = Math.round(Number(data.Modifie && data.Modifie[at]) * 1000) || 0;
          const local = items.get(cle);
          if (local) {
            local.gristId = id;
            // La ligne de Grist est plus récente (modifiée depuis un autre ordinateur) : elle remplace la copie d'ici.
            if (modifie > local.modifie) Object.assign(local, { titre: text(data.Titre && data.Titre[at]), donnees: text(data.Donnees && data.Donnees[at]), modifie, synced: modifie, refus: text(data.Refus && data.Refus[at]) });
          } else {
            // Créé depuis un autre ordinateur : gardé aussi dans ce navigateur (la liste reste juste sans Grist).
            items.set(cle, { cle, titre: text(data.Titre && data.Titre[at]), donnees: text(data.Donnees && data.Donnees[at]), modifie, gristId: id, synced: modifie, refus: text(data.Refus && data.Refus[at]) });
          }
        });
        // Une ligne de Grist qui n'existe plus (retirée à la main) : le brouillon n'est plus « dans Grist », il sera renvoyé au prochain enregistrement.
        items.forEach((item, cle) => { if (item.gristId && !seen.has(cle)) { item.gristId = null; item.synced = 0; } });
        persist();
        // Suppressions restées en attente (Grist était refusé) : retentées maintenant que la table se lit.
        Object.keys(deleted).forEach(cle => { const at = (data.Cle || []).indexOf(cle); if (at >= 0) purgeRemote({ cle, gristId: data.id[at], synced: 1 }); });
      } catch (err) { /* table illisible : le navigateur seul fait la liste */ }
    }
    byKey.clear();
    items.forEach((item, cle) => byKey.set(cle, Object.assign({}, item, { where: item.synced && item.synced >= item.modifie ? 'grist' : 'local' })));
    return Array.from(byKey.values()).filter(item => !deleted[item.cle]).sort((a, b) => b.modifie - a.modifie);
  }
  function count() { ensureLoaded(); return items.size; }

  // Grist était refusé : retente une fois pour tous les brouillons qui n'y sont pas (bouton « Réessayer »).
  function retryRemote() {
    ensureLoaded();
    remote = { state: 'idle', reason: '' };
    items.forEach((item, cle) => { if (!(item.synced && item.synced >= item.modifie)) enqueue(cle); });
    emit({ type: 'status' });
    return queue;
  }

  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // Pour les tests : repart d'un état vierge (écouteurs conservés : les afficheurs sont posés une fois).
  function _reset() {
    timers.forEach(timer => clearTimeout(timer)); timers.clear();
    items.clear(); deleted = {}; remote = { state: 'idle', reason: '' }; queue = Promise.resolve(); inflight = 0; localOk = true; email = ''; loaded = false;
    config.enabled = true;
    try { global.CoreUtils.storageRemove(STORAGE_KEY); } catch (err) { /* ignore */ }
  }

  // Pour les tests : la page est rechargée (la mémoire de la session est perdue, le navigateur garde les brouillons de ce document).
  function _reload() {
    timers.forEach(timer => clearTimeout(timer)); timers.clear();
    items.clear(); deleted = {}; remote = { state: 'idle', reason: '' }; queue = Promise.resolve(); inflight = 0; localOk = true; email = ''; loaded = false;
  }

  global.CoreDrafts = { TABLE, SPEC, config, newKey, save, flush, status, get, remove, restore, list, count, currentEmail, retryRemote, onChange, _reset, _reload, _remote: () => Object.assign({}, remote) };
})(window);
