/**
 * Droits manquants pour créer un projet (demande d'Antoine du 15/12/2026 : « on s'en rend compte trop tard, après toute la saisie »).
 *
 * Grist ne dit jamais à un widget, à l'avance, si une écriture passera : il n'existe pas d'essai à blanc, la lecture des règles d'accès est réservée aux propriétaires
 * (et impossible en « Voir en tant que »), et une ligne d'essai écrite puis retirée serait une écriture de plus dans un document financier (historique, déclencheurs, webhooks).
 * Ce module ne devine donc rien : il retient ce que le widget a VU, et le dit dès l'ouverture de « Créer un projet », avant toute saisie.
 *
 *  - un refus de Grist (création de ligne dans Projets, ajout de colonnes, modification d'une ligne OPE…) est retenu avec sa date, dans la session ET dans le navigateur
 *    (localStorage) : à la prochaine ouverture il est annoncé d'emblée ;
 *  - une écriture du même droit qui RÉUSSIT l'efface tout de suite (les droits ont été corrigés) ; « Droit obtenu » l'efface à la main ;
 *  - les tables dont la fiche a besoin pour être remplie (Programme, porteurs, instance) et que Grist cache à ce compte sont dites aussi : sans elles un champ obligatoire ne
 *    peut pas être rempli. Seul un REFUS d'accès compte (une table vide ou absente n'est pas un droit manquant) ;
 *  - un brouillon (js/core/drafts.js) garde la saisie : le premier refus ne coûte plus rien, et le suivant est annoncé avant.
 *
 * API : note(info), rows(), count(), forget(id), forgetAll(), requestText(), subscribe(fn), PROJECT_WRITES, PROJECT_READS, _reset().
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'suiviProjetInnovationS:refus';

  // Ce que l'enregistrement d'un nouveau projet écrit (js/components/project-modal.js, saveProject) : le projet, les colonnes que le widget crée au besoin
  // (OPE 2 à 4, bailleur, montants), les lignes OPE (reversement).
  const PROJECT_WRITES = [
    { table: 'Projets', right: 'create', label: 'Créer un projet', request: 'créer des lignes dans la table Projets' },
    { table: 'Projets', right: 'structure', label: 'Ajouter des colonnes', request: 'modifier la structure de la table Projets (ajout de colonnes)' },
    { table: 'Lignes_OPE', right: 'update', label: 'Modifier une ligne OPE', request: 'modifier les lignes de la table Lignes_OPE' },
    { table: 'Lignes_OPE', right: 'structure', label: 'Ajouter des colonnes OPE', request: 'modifier la structure de la table Lignes_OPE (ajout de colonnes)' }
  ];
  // Ce que la fiche lit pour remplir ses champs obligatoires.
  const PROJECT_READS = [
    { table: 'Programmes', label: 'Lire les programmes', request: 'lire la table Programmes (champ Programme)' },
    { table: 'Annuaire', label: 'Lire l\'Annuaire', request: 'lire la table Annuaire (porteurs, VP porteur, accompagnateur)' },
    { table: 'Suivi_Instance', label: 'Lire les instances', request: 'lire la table Suivi_Instance (instance rattachée)' }
  ];

  const listeners = new Set();
  let memory = null;

  const hasStorage = () => { try { return !!global.localStorage; } catch (err) { return false; } };
  function load() {
    if (memory) return memory;
    memory = {};
    if (!hasStorage()) return memory;
    try {
      const raw = JSON.parse(global.CoreUtils.storageGet(STORAGE_KEY) || 'null'); // par document : un refus vu dans un autre document ne s'annonce pas ici
      if (raw && typeof raw === 'object') Object.keys(raw).forEach(id => { const item = raw[id]; if (item && typeof item === 'object' && item.table && item.right) memory[id] = item; });
    } catch (err) { /* illisible : on repart de rien */ }
    return memory;
  }
  function persist() {
    if (!hasStorage()) return;
    try { if (Object.keys(memory).length) global.CoreUtils.storageSet(STORAGE_KEY, JSON.stringify(memory)); else global.CoreUtils.storageRemove(STORAGE_KEY); } catch (err) { /* stockage bloqué : la session le sait quand même */ }
  }
  function emit() { listeners.forEach(fn => { try { fn(); } catch (err) { /* un afficheur défaillant ne bloque rien */ } }); }
  const idOf = (table, right) => `${table}|${right}`;

  // Une écriture observée (CoreAccess.onWrite) : refus retenu, ou réussite qui efface ce même droit.
  function note(info) {
    if (!info || !Array.isArray(info.targets)) return;
    load();
    let changed = false;
    info.targets.forEach(target => {
      const wanted = PROJECT_WRITES.filter(item => item.table === target.table);
      // Un refus nomme le droit refusé quand Grist le dit (« Blocked by table create access rules ») ; sinon (lecture seule, « Seuls les propriétaires… »), tous les droits de l'écriture.
      const rights = info.denied ? (info.right && target.rights.includes(info.right) ? [info.right] : target.rights) : target.rights;
      rights.forEach(right => {
        if (!wanted.some(item => item.right === right)) return;
        const id = idOf(target.table, right);
        if (info.denied) { memory[id] = { table: target.table, right, at: info.at || Date.now(), message: info.message || '', kind: info.kind || '' }; changed = true; }
        else if (info.ok && memory[id]) { delete memory[id]; changed = true; }
      });
    });
    if (changed) { persist(); emit(); }
  }

  function forget(id) { load(); if (!memory[id]) return false; delete memory[id]; persist(); emit(); return true; }
  function forgetAll() { load(); if (!Object.keys(memory).length) return false; memory = {}; persist(); emit(); return true; }

  // Les droits manquants connus pour créer un projet : [{ id, table, label, state: 'refused' | 'unreadable', at, message, request }], dans l'ordre d'écriture.
  function rows() {
    load();
    const out = [];
    PROJECT_WRITES.forEach(item => {
      const seen = memory[idOf(item.table, item.right)];
      if (seen) out.push({ id: idOf(item.table, item.right), table: item.table, label: item.label, state: 'refused', at: seen.at || 0, message: seen.message || '', request: item.request });
    });
    const A = global.CoreAccess;
    PROJECT_READS.forEach(item => {
      const state = A && typeof A.readState === 'function' ? A.readState(item.table) : null;
      if (state && !state.ok && A.isDenial(state.kind)) out.push({ id: idOf(item.table, 'read'), table: item.table, label: item.label, state: 'unreadable', at: Date.parse(state.at) || 0, message: state.error || '', request: item.request });
    });
    return out;
  }
  const count = () => rows().length;

  // Le droit refusé d'après l'erreur elle-même (quand le refus n'est pas encore retenu, ou ne concerne pas la création d'un projet : modification d'un projet, d'une ligne…).
  const RIGHT_VERB = { create: 'créer des lignes dans', update: 'modifier les lignes de', delete: 'supprimer des lignes de', structure: 'modifier la structure de', read: 'lire' };
  function fromError(err) {
    const A = global.CoreAccess;
    if (!A || !err) return [];
    try {
      const cls = A.classify(err);
      if (!A.isDenial(cls.kind)) return [];
      const meta = (err && err.gristAccess) || (err && err.cause && err.cause.gristAccess) || {};
      const target = meta.actions ? A.summarizeTargets(meta.actions)[0] : null;
      const table = (target && target.table) || meta.table || cls.table || '';
      const right = (cls.rule && cls.rule.action) || '';
      return [{ id: `${table}|${right}`, table, label: '', state: 'refused', at: Date.now(), message: cls.msg || '', request: `${RIGHT_VERB[right] || 'écrire dans'} ${table ? `la table ${table}` : 'le document'}` }];
    } catch (e) { return []; }
  }

  // Le message à envoyer à la personne qui gère les droits du document (copié dans le presse-papiers par le bouton « Copier la demande »).
  function requestText(list) {
    const items = list || rows();
    const lines = ['Bonjour,', '', 'Mon compte ne permet pas de créer un projet dans le suivi InnovationS : Grist refuse l\'enregistrement. Pourriez-vous m\'ouvrir ces droits ?'];
    items.forEach(item => lines.push(`- ${item.request}${item.state === 'refused' && item.at ? ` (refusé le ${formatAt(item.at)})` : ''}`));
    const messages = Array.from(new Set(items.map(item => item.message).filter(Boolean)));
    if (messages.length) lines.push('', `Message de Grist : ${messages.map(message => `« ${message} »`).join(' ; ')}`);
    lines.push('', 'Merci.');
    return lines.join('\n');
  }

  // « 15/12 à 10:41 », « 15/12/2025 à 10:41 » hors de l'année en cours.
  function formatAt(at) {
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}${date.getFullYear() === new Date().getFullYear() ? '' : '/' + date.getFullYear()}`;
    return `${day} à ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  // Pour les tests : la page est rechargée (la mémoire de la session est perdue, le navigateur garde les refus).
  function _reload() { memory = null; }
  function _reset() { memory = null; if (hasStorage()) { try { global.CoreUtils.storageRemove(STORAGE_KEY); } catch (err) { /* ignore */ } } }

  // Branché une seule fois sur les écritures vues par CoreAccess (js/core/access-diagnostic.js : ce module est chargé avant, son instrumentation est posée par CoreGrist.ready).
  let wired = false;
  function wire() {
    if (wired || !global.CoreAccess || typeof global.CoreAccess.onWrite !== 'function') return wired;
    wired = true;
    global.CoreAccess.onWrite(note);
    return true;
  }
  wire();

  global.CoreRights = { PROJECT_WRITES, PROJECT_READS, note, rows, count, forget, forgetAll, fromError, requestText, formatAt, subscribe, wire, _reload, _reset };
})(window);
