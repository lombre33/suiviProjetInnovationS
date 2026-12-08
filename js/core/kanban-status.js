/**
 * Classement des projets dans les colonnes du Kanban (08/12/2026, Antoine : « j'ai plein de projets qui n'apparaissent pas, je pense que c'est dû à la suppression de la
 * table Notifications »).
 *
 * Cause : la colonne `Statut_Macro` de Projets est une FORMULE Grist qui lit la table Notifications (`Notifications.lookupRecords(Projet=rec.id)`). La table supprimée,
 * la formule est en erreur pour tout projet « En attente des dispo des fonds » ; Grist rend alors la cellule sous la forme ['E', 'NameError', …], que l'ancien
 * classement ne reconnaissait pas : le projet n'allait dans aucune colonne, sans un mot.
 *
 * RÈGLE : un projet est toujours dans une colonne. Une colonne « À classer » reçoit tout ce que les cinq autres ne savent pas accueillir, avec sa RAISON (formule en
 * erreur, statut masqué, vide, inconnu…). Rien ne disparaît en silence ; et le classement ne lit jamais la table Notifications.
 *
 * Priorité (identique à l'ancienne, rien ne bouge pour un statut lisible) :
 *   1) Conventions — convention cochée et non signée de toutes les parties (évaluée en premier) ;
 *   2) Statut_Macro lisible et reconnu : Instruction / Notifications / Installation des fonds (« Finance… ») / Projet en cours ;
 *   3) Statut_Macro illisible (erreur de formule, masqué, vide, colonne absente) : on relit le statut d'origine que la formule transmettait, Statut_operationnel_projet
 *      (« En cours » → Projet en cours) ; seul « En attente des dispo des fonds » dépendait de Notifications : il reste à classer, étape inconnue ;
 *   4) tout le reste : À classer.
 *
 * API : classify(project, ctx), UNCLASSIFIED, COLUMNS, CAUSES, summary(items), fixesFormula(cause), MACRO_FORMULA, readCell(value).
 */
(function (global) {
  'use strict';

  const UNCLASSIFIED = 'À classer';
  const COLUMNS = ['Instruction', 'Notifications', 'Conventions', 'Installation des fonds', 'Projet en cours'];
  const WAITING = 'En attente des dispo des fonds';

  const text = value => (value == null ? '' : String(value));
  // Insensible à la casse et aux accents.
  const normalized = value => text(value).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  const SIGNED_CONVENTION = normalized('Convention signée de toutes les parties');
  const INSTRUCTION_STATUSES = ['1) Information projet saisies', '2) Notification_relecture', '3) Prette pour CTO', 'En attente statut Notifications'].map(normalized);
  const NOTIFICATION_STATUSES = ['4) complète', '5) envoyée pour signature VP', '6) Signée'].map(normalized);
  const RUNNING_STATUSES = ['En cours', 'En retard'].map(normalized);
  const WAITING_KEY = normalized(WAITING);

  // Causes d'un classement « À classer » : libellé de puce au singulier et au pluriel (un chiffre + 3 mots au plus), et si la formule corrigée les règle.
  const CAUSES = {
    notifications: { label: ['sans Notifications', 'sans Notifications'], fixedByFormula: true },
    error: { label: ['formule en erreur', 'formules en erreur'], fixedByFormula: true },
    hidden: { label: ['statut masqué', 'statuts masqués'], fixedByFormula: false },
    empty: { label: ['statut vide', 'statuts vides'], fixedByFormula: true },
    absent: { label: ['colonne absente', 'colonne absente'], fixedByFormula: true },
    unknown: { label: ['statut inconnu', 'statuts inconnus'], fixedByFormula: false }
  };
  const CAUSE_ORDER = ['notifications', 'error', 'empty', 'absent', 'hidden', 'unknown'];

  // Ce que la cellule de Grist contient, sans jamais lever : {kind: 'ok' | 'error' | 'hidden' | 'empty' | 'absent', text, error}.
  //  - ['E', 'NameError', …] : formule en erreur ; ['C'] : cellule masquée par une règle d'accès ; undefined : la colonne n'est pas dans la table lue.
  function readCell(value) {
    if (value === undefined) return { kind: 'absent', text: '' };
    if (Array.isArray(value)) {
      if (value[0] === 'E') return { kind: 'error', text: '', error: text(value[1]) || 'erreur', raw: value };
      if (value[0] === 'C') return { kind: 'hidden', text: '' };
      const joined = value.filter(item => item !== 'L' && item != null).map(text).join(', ').trim();
      return joined ? { kind: 'ok', text: joined } : { kind: 'empty', text: '' };
    }
    if (value && typeof value === 'object') return { kind: 'unreadable', text: '' };
    const t = text(value).trim();
    return t ? { kind: 'ok', text: t } : { kind: 'empty', text: '' };
  }

  // Colonne d'un statut lisible ; null s'il n'est pas reconnu.
  function columnOfStatus(status) {
    const s = normalized(status);
    if (!s) return null;
    if (INSTRUCTION_STATUSES.includes(s)) return 'Instruction';
    if (NOTIFICATION_STATUSES.includes(s)) return 'Notifications';
    // « Finance_En Attente Gestionnaire »… : recherche par sous-chaîne.
    if (s.includes('finance')) return 'Installation des fonds';
    if (RUNNING_STATUSES.includes(s)) return 'Projet en cours';
    return null;
  }

  function hasSignedConvention(project) {
    return normalized(text(readCell(project.Conventions_statut).text)).replace(/^\d+\)\s*/, '') === SIGNED_CONVENTION;
  }
  function hasConvention(project) {
    const value = project.Convention_de_reversement;
    const flag = normalized(value);
    return value === true || value === 1 || flag === 'true' || flag === 'oui' || flag === 'cochee';
  }

  // Une erreur de formule qui nomme la table supprimée, ou une table Notifications que le document n'a plus.
  function mentionsNotifications(cell, ctx) {
    if (ctx && ctx.notificationsAbsent) return true;
    try { return /notifications/i.test(JSON.stringify(cell.raw || '')); } catch (err) { return false; }
  }

  const unclassified = (cause, status, extra) => {
    const reason = cause === 'unknown' ? `Statut « ${status} » inconnu`
      : cause === 'notifications' ? 'Table Notifications absente'
      : cause === 'error' ? `Formule en erreur${extra && extra.error ? ' (' + extra.error + ')' : ''}`
      : cause === 'hidden' ? 'Statut masqué (accès)'
      : cause === 'absent' ? 'Colonne absente'
      : 'Statut vide';
    const detail = cause === 'absent' ? 'La colonne Statut_Macro n\'arrive pas au widget (renommée, supprimée ou masquée par une règle d\'accès)'
      : cause === 'notifications' ? 'La formule Statut_Macro lit la table Notifications, qui n\'existe plus dans ce document'
      : cause === 'hidden' ? 'La cellule Statut_Macro est masquée à votre compte par une règle d\'accès' : reason;
    return { column: UNCLASSIFIED, cause, reason, detail, status: status || '' };
  };

  /**
   * {column, cause?, reason?, status?} — `column` vaut toujours l'une des six colonnes ; `cause` et `reason` seulement pour « À classer ».
   * `ctx.notificationsAbsent` : le document n'a plus la table Notifications (la raison le dit alors en clair).
   */
  function classify(project, ctx) {
    // 1) Conventions — règle prioritaire. Comparaison sur le libellé SANS ordinal : la dernière étape est passée de « 5) … » à « 4) … » le 29/09/2026.
    if (hasConvention(project) && !hasSignedConvention(project)) return { column: 'Conventions' };

    const macro = readCell(project.Statut_Macro);
    if (macro.kind === 'ok') {
      const column = columnOfStatus(macro.text);
      if (column) return { column };
      return unclassified('unknown', macro.text);
    }

    // 3) Statut_Macro illisible : la formule transmettait tel quel Statut_operationnel_projet, sauf pour « En attente des dispo des fonds » (là, elle lisait Notifications).
    // (`Statut`, l'alias que CoreGrist ajoute aux projets, vaut Statut_Macro ou, à défaut, Statut_operationnel_projet : il sert de dernier recours.)
    const operational = [project.Statut_operationnel_projet, project.Statut].map(readCell).find(cell => cell.kind === 'ok') || { kind: 'empty', text: '' };
    if (operational.kind === 'ok' && normalized(operational.text) !== WAITING_KEY) {
      const column = columnOfStatus(operational.text);
      return column ? { column, derived: true } : unclassified('unknown', operational.text);
    }
    if (macro.kind === 'error') return unclassified(mentionsNotifications(macro, ctx) ? 'notifications' : 'error', '', { error: macro.error });
    if (macro.kind === 'hidden') return unclassified('hidden');
    if (macro.kind === 'absent') return unclassified('absent');
    return unclassified('empty');
  }

  // Résumé de ce qui est « À classer » : [{cause, label, count}] dans l'ordre des causes, et les statuts inconnus (valeur → nombre).
  function summary(results) {
    const counts = new Map();
    const statuses = new Map();
    (results || []).forEach(result => {
      if (!result || result.column !== UNCLASSIFIED) return;
      counts.set(result.cause, (counts.get(result.cause) || 0) + 1);
      if (result.cause === 'unknown') statuses.set(result.status, (statuses.get(result.status) || 0) + 1);
    });
    const causes = CAUSE_ORDER.filter(cause => counts.has(cause)).map(cause => ({ cause, label: CAUSES[cause].label[counts.get(cause) > 1 ? 1 : 0], count: counts.get(cause), fixedByFormula: CAUSES[cause].fixedByFormula }));
    return { total: causes.reduce((sum, item) => sum + item.count, 0), causes, statuses: Array.from(statuses.entries()).sort((a, b) => b[1] - a[1]) };
  }

  // La formule à coller dans Statut_Macro (Grist, Projets) : la même que celle d'origine, sans la table Notifications, et avec l'étape « 4) » de la convention signée
  // (l'ancienne comparait encore « 5) », étape disparue le 29/09/2026). Les étapes Instruction et Notifications n'ont plus de source : ces colonnes restent vides.
  const MACRO_FORMULA = [
    'if rec.Statut_operationnel_projet != "En attente des dispo des fonds":',
    '  return rec.Statut_operationnel_projet',
    'elif rec.Convention_de_reversement and rec.Conventions_statut != "4) Convention signée de toutes les parties":',
    '  return rec.Conventions_statut',
    'else:',
    '  return rec.Statut_Financier'
  ].join('\n');

  global.CoreKanbanStatus = {
    UNCLASSIFIED, COLUMNS, CAUSES, CAUSE_ORDER, MACRO_FORMULA,
    classify, summary, readCell, columnOfStatus, normalized,
    fixesFormula: cause => !!(CAUSES[cause] && CAUSES[cause].fixedByFormula)
  };
}(typeof window !== 'undefined' ? window : globalThis));
