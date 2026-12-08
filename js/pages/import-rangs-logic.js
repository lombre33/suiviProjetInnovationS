/* Rangs OPE des projets : détecter et remettre en ordre (08/12/2026).
 *
 * Antoine (08/12) : « l'import des OPE UB Invest a créé des OPE 2 sur des projets au lieu de prendre leur OPE 1, ça met le bazar partout ».
 * Un projet range ses lignes OPE dans quatre rangs (Ligne_OPE, Ligne_OPE_2…, voir CoreOpes). Deux états sont anormaux, et se réparent sans rien deviner :
 *  - « doublon » : le même N° OPE est rangé plus d'une fois sur le projet (deux rangs, ou deux lignes de Lignes_OPE qui portent ce N°) ;
 *  - « trou » : un rang est vide alors qu'un rang plus haut est rempli (OPE 1 vide, OPE 2 remplie).
 * La remise en ordre RETIRE le doublon du rang le plus haut (la ligne de Lignes_OPE n'est jamais supprimée) puis FAIT DESCENDRE chaque rang rempli dans le premier rang
 * vide, avec tout ce que le rang porte (action, bailleur, commentaire, montants). Rien d'autre n'est touché : un rang sans ligne qui porte un commentaire reste où il est.
 * Chaque projet = UNE modification de Projets, valeurs d'avant gardées (annulable avec le lot du journal). Pur : aucun accès à Grist.
 */
(function (global) {
  'use strict';

  const L = () => global.ImportHistoriqueLogic;
  const O = () => global.CoreOpes;
  const text = value => (value == null ? '' : String(value));
  const blank = value => value == null || value === '' || value === 0 || value === false || (Array.isArray(value) && value.length <= 1);
  const same = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);

  // Un rang porte du contenu hors lignes OPE : commentaire, montant, action ou bailleur autres que la valeur par défaut.
  function hasContent(project, rank) {
    const o = O();
    return o.columnsOf(rank).some(col => {
      if (col === o.ligneColumn(rank)) return false;
      const value = project[col];
      if (blank(value)) return false;
      if (col === o.actionColumn(rank)) return text(value) !== o.DEFAULT_ACTION;
      if (col === o.bailleurColumn(rank)) return text(value) !== o.DEFAULT_BAILLEUR;
      return true;
    });
  }

  // Ce qu'il faut changer sur un projet : { id, label, name, kinds, notes, moves, removed, fields, before, fillRank, state } ; `fields` est vide quand le projet est en ordre.
  function analyseProject(ctx, entry) {
    const o = O(), project = ctx.projectById.get(entry.id);
    if (!project) return null;
    const ranks = o.ranks(), slots = ctx.slotsByProject.get(entry.id) || [];
    const idsOf = rank => (slots.find(slot => slot.rank === rank) || { ids: [] }).ids;
    const ligneLabel = id => { const ligne = ctx.ligneById.get(id); return ligne ? text(ligne.N_OPE) : ''; };
    const opeLabel = id => ligneLabel(id) || `ligne #${id} sans N° OPE`;
    const opeOf = id => ({ label: opeLabel(id), id });
    // 1. Doublons : un id déjà rangé, ou un N° OPE déjà rangé (par une autre ligne), est retiré du rang le plus haut.
    const seenIds = new Map(), seenKeys = new Map(), removed = []; // id / N° OPE (clé) -> premier rang où il est rangé
    const state = ranks.map(rank => ({
      src: rank,
      ids: idsOf(rank).filter(id => {
        const key = L().opeKey(ligneLabel(id));
        if (seenIds.has(id) || (key && seenKeys.has(key))) { removed.push({ rank, id, ope: opeOf(id), first: seenIds.has(id) ? seenIds.get(id) : seenKeys.get(key) }); return false; }
        seenIds.set(id, rank); if (key) seenKeys.set(key, rank);
        return true;
      })
    }));
    // 2. Trous : un rang sans ligne ni contenu reçoit le premier rang plus haut qui a des lignes (les deux rangs échangent toutes leurs colonnes).
    const moves = [];
    const empty = item => !item.ids.length && !hasContent(project, item.src);
    for (let i = 0; i < state.length; i++) {
      if (!empty(state[i])) continue;
      const j = state.findIndex((item, at) => at > i && item.ids.length > 0);
      if (j < 0) break;
      const moved = state[j];
      moves.push({ from: ranks[j], to: ranks[i], opes: moved.ids.map(opeOf) });
      [state[i], state[j]] = [state[j], state[i]];
    }
    // 3. Les colonnes de chaque rang : celles du rang d'où vient son contenu. Seules les colonnes qui changent sont écrites ; une colonne absente du document n'est pas inventée.
    const fields = {}, before = {};
    ranks.forEach((rank, i) => {
      const item = state[i], now = o.columnsOf(rank), then = o.columnsOf(item.src);
      now.forEach((col, k) => {
        if (!(col in project) || ctx.isFormula('Projets', col)) return;
        const isLine = col === o.ligneColumn(rank), value = isLine ? ['L', ...item.ids] : project[then[k]];
        if (!isLine && !(then[k] in project)) return;
        if (isLine ? JSON.stringify(idsOf(rank)) === JSON.stringify(item.ids) : same(project[col], value)) return;
        fields[col] = isLine ? value : (value === undefined ? null : value);
        before[col] = isLine ? ['L', ...idsOf(rank)] : (project[col] === undefined ? null : project[col]);
      });
    });
    if (!Object.keys(fields).length) return Object.assign({ fields, before, kinds: [], notes: [], moves: [], removed: [] }, entry);
    const kinds = [];
    if (removed.length) kinds.push('dup');
    if (moves.length) kinds.push('hole');
    const notes = [];
    removed.forEach(item => notes.push({ kind: 'dup', opes: [item.ope], text: item.first === item.rank ? `deux fois en OPE ${item.rank}` : `en OPE ${item.first} et OPE ${item.rank}`, action: `retirée de l'OPE ${item.rank}` }));
    moves.forEach(move => notes.push({ kind: 'hole', opes: move.opes, text: `en OPE ${move.from}, OPE ${move.to} vide`, action: `passe en OPE ${move.to}` }));
    const seen = new Set(); // la même ligne rangée trois fois dans une liste ne se dit qu'une fois
    const unique = notes.filter(note => { const k = note.kind + note.text + note.action + note.opes.map(ope => ope.id).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
    const fillRank = moves.length ? Math.min(...moves.map(move => move.to)) : 0;
    return Object.assign({ fields, before, kinds, notes: unique, moves, removed, fillRank }, entry);
  }

  // Tous les projets dont les rangs sont à remettre en ordre : [{ id, label, name, kinds, notes, … }]. Les projets en ordre n'y sont pas.
  function analyse(ctx) {
    const projects = (ctx && ctx.projects ? ctx.projects : []).map(project => analyseProject(ctx, { id: project.id, label: project.label, name: project.name })).filter(item => item && Object.keys(item.fields).length);
    return { projects, count: projects.length };
  }

  // Le plan d'écriture (même forme que celui de l'import : L.execute le journalise en un lot annulable). `ids` : les projets choisis ; sans liste, tous.
  function plan(ctx, ids) {
    const wanted = ids ? new Set(ids.map(Number)) : null;
    const ops = analyse(ctx).projects.filter(item => !wanted || wanted.has(item.id))
      .map(item => ({ table: 'Projets', kind: 'update', id: item.id, fields: item.fields, before: item.before, label: item.label, entry: null, ranged: true }));
    return { phase0: [], phase1: [], phase2: ops, skipped: [], notReady: [], counts: { projetsRanges: ops.length }, actionCount: ops.length, neededRank: 1 };
  }

  global.ImportRangs = { analyse, analyseProject, plan, hasContent };
})(window);
