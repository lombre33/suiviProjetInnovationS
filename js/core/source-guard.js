/**
 * Garde-fou de la table Import_Financements — 10/12/2026.
 *
 * Antoine : « UB Invest c'est le référentiel, tu ne le ré-écris JAMAIS JAMAIS JAMAIS ». Import_Financements est la copie d'UB Invest : chaque envoi du script y ajoute ses lignes. Le widget n'en modifie
 * jamais une valeur. Ce module refuse, EN UN SEUL POINT (installé sur docApi.applyUserActions au démarrage, donc pour toutes les pages, l'annulation Ctrl+Z et les widgets imbriqués), toute action qui
 * toucherait aux données d'UB Invest. Permis, et seulement cela :
 *   - ajouter des lignes (chargement d'un fichier d'export tel quel : AddRecord / BulkAddRecord) ;
 *   - poser les deux colonnes de SUIVI du widget : `Lot` (rattacher d'anciennes lignes à leur lot) et `Retire_de_la_file` (un projet à la fois dans la file d'attente) ;
 *   - retirer des lignes SEULEMENT en annulant un chargement de fichier, par `SourceGuard.allowRemoval(ids, tâche)` : le permis vaut pour CES lignes, pas pour la table (17/12/2026, audit F1 :
 *     un permis de table laissait n'importe quelle suppression passer pendant qu'une annulation tournait) ;
 *   - créer la table et ses colonnes (AddTable, AddColumn) ; ModifyColumn seulement pour la PRÉSENTATION d'une colonne (description, options d'affichage) : changer son type ou en faire une
 *     colonne formule réécrit ses données (17/12/2026, audit F1 : une colonne d'UB Invest pouvait devenir une formule).
 * Tout le reste (changer un nom de projet, un montant, une ligne budgétaire, supprimer, renommer, remplacer les données…) est refusé avec la raison.
 */
(function (global) {
  'use strict';

  const TABLE = 'Import_Financements';
  const FOLLOW_UP_COLUMNS = ['Lot', 'Retire_de_la_file'];
  const ALWAYS_OK = new Set(['AddRecord', 'BulkAddRecord', 'AddTable', 'AddColumn']);
  const UPDATES = new Set(['UpdateRecord', 'BulkUpdateRecord']);
  const REMOVALS = new Set(['RemoveRecord', 'BulkRemoveRecord']);
  // Ce qu'un ModifyColumn peut changer sur Import_Financements : l'affichage seulement. Tout le reste (type, formule, isFormula, recalcul, colonne affichée…) transforme ou recalcule les données.
  const PRESENTATION_KEYS = new Set(['description', 'widgetOptions']);
  // Lignes dont la suppression est permise le temps d'un bloc allowRemoval (une pile : deux annulations peuvent se chevaucher).
  const removalPermits = [];

  const WHY = 'Import_Financements est la copie d\'UB Invest : le widget n\'en modifie jamais une ligne (seuls l\'ajout des envois du script et le suivi des lots sont permis).';

  // Colonnes écrites par une mise à jour : UpdateRecord → l'objet de champs ; BulkUpdateRecord → ses colonnes.
  const columnsOf = action => Object.keys(action[3] || {});

  // Rend la raison du refus (une phrase) ou '' quand toutes les actions sont permises.
  function refusal(actions) {
    const list = Array.isArray(actions) ? actions : [];
    for (const action of list) {
      if (!Array.isArray(action) || action[1] !== TABLE) {
        if (Array.isArray(action) && action[0] === 'RenameTable' && action[1] === TABLE) return 'Renommer ' + TABLE + ' est refusé. ' + WHY;
        continue;
      }
      const kind = action[0];
      if (ALWAYS_OK.has(kind)) continue;
      if (UPDATES.has(kind)) {
        const touched = columnsOf(action).filter(column => !FOLLOW_UP_COLUMNS.includes(column));
        if (touched.length) return `Écriture refusée dans ${TABLE} (${touched.join(', ')}). ${WHY}`;
        continue;
      }
      if (kind === 'ModifyColumn') {
        const changed = Object.keys(action[3] || {}).filter(key => !PRESENTATION_KEYS.has(key));
        if (changed.length) return `Modification refusée de la colonne ${action[2]} de ${TABLE} (${changed.join(', ')}) : changer son type ou en faire une formule réécrit les données d'UB Invest. ${WHY}`;
        continue;
      }
      if (REMOVALS.has(kind)) {
        const wanted = removedIds(action);
        if (wanted.length && wanted.every(id => removalPermits.some(permit => permit.has(id)))) continue;
        return `Suppression refusée dans ${TABLE}${wanted.length ? ` (ligne${wanted.length > 1 ? 's' : ''} ${wanted.slice(0, 5).join(', ')}${wanted.length > 5 ? '…' : ''})` : ''}. ${WHY}`;
      }
      return `Action « ${kind} » refusée sur ${TABLE}. ${WHY}`;
    }
    return '';
  }

  // Numéros des lignes qu'une action de suppression vise : RemoveRecord → [id] ; BulkRemoveRecord → ses ids.
  function removedIds(action) {
    const raw = action[0] === 'RemoveRecord' ? [action[2]] : (Array.isArray(action[2]) ? action[2] : []);
    return raw.map(Number).filter(id => Number.isFinite(id));
  }

  // Numéros des lignes d'Import_Financements que ces actions retirent (pour dire au garde-fou lesquelles l'annulation d'un chargement a le droit de supprimer).
  function removalsIn(actions) {
    const ids = [];
    (Array.isArray(actions) ? actions : []).forEach(action => { if (Array.isArray(action) && action[1] === TABLE && REMOVALS.has(action[0])) ids.push(...removedIds(action)); });
    return ids;
  }

  // Retirer des lignes : seulement CES lignes (`ids`) et seulement dans ce bloc (annulation d'un chargement de fichier du widget). Une liste vide ne permet rien ;
  // sans liste (ancienne forme allowRemoval(tâche)) la demande est refusée tout de suite : un permis de table n'existe plus.
  async function allowRemoval(ids, task) {
    if (typeof ids === 'function' || !Array.isArray(ids) || typeof task !== 'function') throw new Error('SourceGuard.allowRemoval : la liste des lignes à retirer est obligatoire (allowRemoval(ids, tâche)).');
    const permit = new Set(ids.map(Number).filter(id => Number.isFinite(id)));
    removalPermits.push(permit);
    try { return await task(); } finally { removalPermits.splice(removalPermits.indexOf(permit), 1); }
  }

  // Enveloppe docApi.applyUserActions une seule fois ; le refus est une erreur (le message dit pourquoi), rien n'est envoyé à Grist.
  // Aucun tour de promesse de plus : le contrôle est synchrone, l'envoi à Grist rend la promesse d'origine telle quelle (les couches d'annulation et d'accès, et l'ordre des écritures, ne changent pas).
  function install(docApi) {
    if (!docApi || typeof docApi.applyUserActions !== 'function' || docApi.__sourceGuardInstalled) return docApi;
    const original = docApi.applyUserActions;
    const guarded = function (actions, options) {
      const why = refusal(actions);
      if (why) return Promise.reject(new Error(why));
      return original.apply(this, arguments);
    };
    guarded.__sourceGuard = true;
    docApi.applyUserActions = guarded;
    docApi.__sourceGuardInstalled = true;
    return docApi;
  }

  global.SourceGuard = { TABLE, FOLLOW_UP_COLUMNS, refusal, allowRemoval, removalsIn, install };
})(typeof window !== 'undefined' ? window : globalThis);
