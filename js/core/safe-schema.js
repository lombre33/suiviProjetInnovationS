/**
 * Création SÛRE de structure Grist (07/12/2026).
 *
 * Contexte : le matin du 07/12, Grist a affiché « Error accessing document … [MetaTableModel: tableData not yet loaded] » à l'ouverture d'Instances,
 * juste après que le widget a créé une colonne tout seul pendant le chargement du document (cause non confirmée, voir la mémoire du projet). Depuis,
 * AUCUNE page ne crée de structure à son ouverture. Ce module est le chemin unique pour les pages qui ont quand même besoin d'une table ou d'une colonne
 * (Plan d'engagement et RH, onglets Finance) : la structure ne se crée que sur un GESTE de la personne (le premier « Enregistrer »), jamais au chargement.
 *
 * Les garde-fous, dans cet ordre, avant la moindre écriture :
 *  1. l'interrupteur `config.enabled` (faux = rien ne se crée, les pages affichent seulement la puce « Table à créer » avec le schéma exact) ;
 *  2. le geste : l'appelant passe `{ fromUser: true }` depuis un clic ou une touche, jamais depuis un chargement ;
 *  3. le document est chargé : `SuiviApp.isDataComplete()` (le widget lit encore ses tables au démarrage : on attend) ;
 *  4. une seule création à la fois dans tout le widget (file d'attente) ;
 *  5. la structure est RELUE en direct juste avant (listTables / fetchTable, jamais le cache) : si elle existe déjà, rien n'est écrit ;
 *  6. UNE seule action groupée (`AddTable` avec toutes ses colonnes, ou les `AddColumn` manquants dans un seul `applyUserActions`) ;
 *     jamais de colonne référence, jamais de description écrite dans `_grist_Tables_column` (c'est ce second écrit qui était suspect) ;
 *  7. un échec n'est jamais retenté dans une boucle : le résultat dit `failed` avec la raison, la page garde sa puce et l'utilisateur décide.
 *
 * Une spécification : `{ table, columns: [{ id, type }], existingOnly? }`. `existingOnly` : la table appartient à une autre page (Preferences_Widget) ;
 * on n'y ajoute que des colonnes, on ne la crée jamais.
 *
 * API : config, describe(spec), inspect(spec, { live }), ensure(spec, { fromUser }).
 */
(function (global) {
  'use strict';

  const config = { enabled: true };
  const TYPE_WORDS = { Text: 'Texte', Int: 'Entier', Numeric: 'Nombre', Date: 'Date', DateTime: 'Date et heure', Bool: 'Oui/Non' };
  let queue = Promise.resolve();

  const grist = () => (global.CoreGrist && global.CoreGrist.gristInstance) || null;
  const idsOf = spec => spec.columns.map(col => col.id);
  const typeWord = type => TYPE_WORDS[String(type).split(':')[0]] || type;   // « DateTime:Europe/Paris » se dit « Date et heure »
  // Le widget a fini de lire ses tables de démarrage (app.js : lockUntilDataComplete / unlockDataComplete). Sans app (tests d'un module seul) : chargé.
  function documentLoaded() {
    return !(global.SuiviApp && typeof global.SuiviApp.isDataComplete === 'function') || !!global.SuiviApp.isDataComplete();
  }

  // Le schéma exact, en une phrase : ce que l'utilisateur crée à la main si le widget ne le fait pas.
  function describe(spec) {
    const columns = spec.columns.map(col => `${col.id} (${typeWord(col.type)})`).join(', ');
    return spec.existingOnly ? `Colonne ${columns} dans la table ${spec.table}` : `Table ${spec.table} : colonnes ${columns}`;
  }

  // Ce que le document contient, en LECTURE seule : 'ready' | 'missing-table' | 'missing-columns' | 'unreadable' (+ `missing` : les colonnes absentes).
  // Le schéma déjà connu du widget suffit quand il montre tout ; sinon (ou `live: true`) on relit Grist, sans rien écrire.
  async function inspect(spec, options) {
    const api = grist();
    const all = idsOf(spec);
    if (!api) return { state: 'unreadable', missing: all, error: 'Grist n\'est pas prêt' };
    try {
      const known = !(options && options.live) && global.CoreGrist.knownColumns ? global.CoreGrist.knownColumns(spec.table) : null;
      if (known && all.every(id => known.has(id))) return { state: 'ready', missing: [] };
      const tables = await api.docApi.listTables();
      if (!tables.includes(spec.table)) return { state: 'missing-table', missing: all };
      const data = await api.docApi.fetchTable(spec.table);
      const have = new Set(Object.keys(data || {}));
      const missing = all.filter(id => !have.has(id));
      return { state: missing.length ? 'missing-columns' : 'ready', missing };
    } catch (err) {
      return { state: 'unreadable', missing: all, error: (err && err.message) || String(err) };
    }
  }

  const refused = (reason) => ({ status: 'refused', reason });

  async function run(spec, options) {
    if (!config.enabled) return refused('La création automatique est désactivée : créez la structure à la main dans Grist.');
    if (!options || options.fromUser !== true) return refused('La structure ne se crée que sur un geste de la personne, jamais au chargement.');
    const api = grist();
    if (!api) return refused('Grist n\'est pas prêt.');
    if (!documentLoaded()) return refused('Le document est encore en chargement : réessayez dans un instant.');
    const live = await inspect(spec, { live: true });
    if (live.state === 'ready') return { status: 'already' };
    if (live.state === 'unreadable') return { status: 'failed', error: new Error(live.error || 'structure illisible'), reason: `Impossible de lire la structure : ${live.error || 'inconnue'}.` };
    if (live.state === 'missing-table' && spec.existingOnly) return refused(`La table ${spec.table} est absente : elle appartient à une autre page.`);
    try {
      if (live.state === 'missing-table') await global.CoreGrist.ensureTable(spec.table, spec.columns);
      else await global.CoreGrist.ensureColumns(spec.table, spec.columns.filter(col => live.missing.includes(col.id)));
      return { status: 'created', what: live.state };
    } catch (err) {
      return { status: 'failed', error: err, reason: (err && err.message) || String(err) };
    }
  }

  // Crée la structure manquante ; rend { status: 'created' | 'already' | 'refused' | 'failed', reason?, error? }. Ne lève jamais.
  function ensure(spec, options) {
    const safe = () => run(spec, options).catch(err => ({ status: 'failed', error: err, reason: (err && err.message) || String(err) }));
    const next = queue.then(safe, safe);
    queue = next.catch(() => null);
    return next;
  }

  global.CoreSafeSchema = { config, describe, inspect, ensure, documentLoaded };
})(window);
