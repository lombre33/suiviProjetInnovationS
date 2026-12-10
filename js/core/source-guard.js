/**
 * Garde-fou de la table Import_Financements — 10/12/2026.
 *
 * Antoine : « UB Invest c'est le référentiel, tu ne le ré-écris JAMAIS JAMAIS JAMAIS ». Import_Financements est la copie d'UB Invest : chaque envoi du script y ajoute ses lignes. Le widget n'en modifie
 * jamais une valeur. Ce module refuse, EN UN SEUL POINT (installé sur docApi.applyUserActions au démarrage, donc pour toutes les pages, l'annulation Ctrl+Z et les widgets imbriqués), toute action qui
 * toucherait aux données d'UB Invest. Permis, et seulement cela :
 *   - ajouter des lignes (chargement d'un fichier d'export tel quel : AddRecord / BulkAddRecord) ;
 *   - poser les deux colonnes de SUIVI du widget : `Lot` (rattacher d'anciennes lignes à leur lot) et `Retire_de_la_file` (un projet à la fois dans la file d'attente) ;
 *   - retirer des lignes SEULEMENT en annulant un chargement de fichier, par `SourceGuard.allowRemoval(...)` ;
 *   - créer la table et ses colonnes (AddTable, AddColumn, ModifyColumn).
 * Tout le reste (changer un nom de projet, un montant, une ligne budgétaire, supprimer, renommer, remplacer les données…) est refusé avec la raison.
 */
(function (global) {
  'use strict';

  const TABLE = 'Import_Financements';
  const FOLLOW_UP_COLUMNS = ['Lot', 'Retire_de_la_file'];
  const ALWAYS_OK = new Set(['AddRecord', 'BulkAddRecord', 'AddTable', 'AddColumn', 'ModifyColumn']);
  const UPDATES = new Set(['UpdateRecord', 'BulkUpdateRecord']);
  const REMOVALS = new Set(['RemoveRecord', 'BulkRemoveRecord']);
  let removalAllowed = 0;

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
      if (REMOVALS.has(kind)) {
        if (removalAllowed > 0) continue;
        return `Suppression refusée dans ${TABLE}. ${WHY}`;
      }
      return `Action « ${kind} » refusée sur ${TABLE}. ${WHY}`;
    }
    return '';
  }

  // Retirer des lignes : seulement dans ce bloc (annulation d'un chargement de fichier du widget).
  async function allowRemoval(task) {
    removalAllowed++;
    try { return await task(); } finally { removalAllowed--; }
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

  global.SourceGuard = { TABLE, FOLLOW_UP_COLUMNS, refusal, allowRemoval, install };
})(typeof window !== 'undefined' ? window : globalThis);
