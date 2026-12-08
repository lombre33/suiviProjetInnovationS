/* Rangs OPE des projets : détecter et remettre en ordre (08/12/2026).
 *
 * Antoine (08/12) : « l'import des OPE UB Invest a créé des OPE 2 sur des projets au lieu de prendre leur OPE 1, ça met le bazar partout ».
 * Un projet range ses lignes OPE dans quatre rangs (Ligne_OPE, Ligne_OPE_2…, voir CoreOpes). Deux états sont anormaux, et se réparent sans rien deviner :
 *  - « doublon » : le même N° OPE est rangé plus d'une fois sur le projet (deux rangs, ou deux lignes de Lignes_OPE qui portent ce N°) ;
 *  - « trou » : un rang est vide alors qu'un rang plus haut est rempli (OPE 1 vide, OPE 2 remplie).
 *  - « sans N° » (cas d'Antoine, 08/12) : le rang le plus bas ne porte qu'une ligne SANS N° OPE (OPE 1 créée à la main) alors que l'import a créé une ligne NUMÉROTÉE dans un rang plus haut (le journal
 *    d'import le dit : `options.created`, ids de Lignes_OPE créées par un lot). La ligne créée prend la place de la ligne sans numéro, qui reprend ce que la ligne créée n'a pas (jamais l'inverse) et
 *    quitte le projet (elle reste dans Lignes_OPE). Sans le journal, rien n'est supposé : une OPE 2 posée à la main n'est jamais fusionnée.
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
  function analyseProject(ctx, entry, options) {
    const o = O(), project = ctx.projectById.get(entry.id);
    if (!project) return null;
    const ranks = o.ranks(), slots = ctx.slotsByProject.get(entry.id) || [];
    const idsOf = rank => (slots.find(slot => slot.rank === rank) || { ids: [] }).ids;
    const ligneLabel = id => { const ligne = ctx.ligneById.get(id); return ligne && !L().noOpeNumber(ligne.N_OPE) ? text(ligne.N_OPE) : ''; };
    // La structure où la ligne sera installée (id de Structures) et le libellé que le widget donne à une ligne sans numéro : « N° à venir · structure ».
    const structureOf = id => { const ligne = ctx.ligneById.get(id), ref = ligne && ligne.installe_chez, sid = ref && typeof ref === 'object' ? ref.id : ref, found = sid ? ctx.structureById.get(Number(sid)) : null; return found ? found.label : ''; };
    const opeLabel = id => ligneLabel(id) || ('N° à venir' + (structureOf(id) ? ' · ' + structureOf(id) : ''));
    const opeOf = id => ({ label: opeLabel(id), id });
    // 0. Ligne sans N° OPE + ligne numérotée créée par l'import dans un rang plus haut : la seconde prend la place de la première (une paire par ligne sans numéro).
    const created = (options && options.created) || new Set(), lists = ranks.map(rank => idsOf(rank).slice()), pairs = [], lineOps = [];
    const soleHolder = id => (ctx.projectsByLigne.get(id) || []).every(pid => pid === entry.id);
    const numbered = id => { const ligne = ctx.ligneById.get(id); return !!ligne && !L().noOpeNumber(ligne.N_OPE); };
    const taken = new Set();
    lists.forEach((list, i) => list.slice().forEach(id => {
      const blankLine = ctx.ligneById.get(id);
      if (!blankLine || numbered(id) || !soleHolder(id) || taken.has(id)) return;
      for (let j = i + 1; j < lists.length; j++) {
        const found = lists[j].find(other => created.has(other) && !taken.has(other) && numbered(other) && soleHolder(other));
        if (found === undefined) continue;
        taken.add(id); taken.add(found);
        lists[i] = lists[i].map(item => (item === id ? found : item)); lists[j] = lists[j].filter(item => item !== found);
        pairs.push({ rank: ranks[i], from: ranks[j], blank: id, ope: found, was: structureOf(id), now: structureOf(found) });
        // La ligne créée reprend ce que la ligne sans numéro portait et qu'elle n'a pas (type, structure, dates…), sans rien remplacer.
        const kept = ctx.ligneById.get(found), fields = {}, before = {};
        Object.keys(blankLine).forEach(col => {
          if (col === 'id' || col === 'N_OPE' || /^(manualSort|gristHelper_)/.test(col) || ctx.isFormula('Lignes_OPE', col)) return;
          if (blank(kept[col]) && !blank(blankLine[col])) { fields[col] = blankLine[col]; before[col] = kept[col] === undefined ? null : kept[col]; }
        });
        if (Object.keys(fields).length) lineOps.push({ table: 'Lignes_OPE', kind: 'update', id: found, fields, before, label: `OPE ${text(kept.N_OPE)}`, entry: null, ranged: true });
        return;
      }
    }));
    // 1. Doublons : un id déjà rangé, ou un N° OPE déjà rangé (par une autre ligne), est retiré du rang le plus haut.
    const seenIds = new Map(), seenKeys = new Map(), removed = []; // id / N° OPE (clé) -> premier rang où il est rangé
    const state = ranks.map(rank => ({
      src: rank,
      ids: lists[ranks.indexOf(rank)].filter(id => {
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
    if (!Object.keys(fields).length) return Object.assign({ fields, before, kinds: [], notes: [], moves: [], removed: [], pairs: [], lineOps: [] }, entry);
    const kinds = [];
    if (pairs.length) kinds.push('blank');
    if (removed.length) kinds.push('dup');
    if (moves.length) kinds.push('hole');
    const notes = [];
    // « Installée chez » : la ligne créée garde la structure de l'export ; quand elle diffère de celle que l'OPE temporaire annonçait, le changement est dit (bleu dans le volet).
    pairs.forEach(pair => notes.push({ kind: 'blank', opes: [opeOf(pair.ope)], text: `en OPE ${pair.from}, l'OPE ${pair.rank} n'a pas de N° OPE (${opeLabel(pair.blank)})`, action: `passe en OPE ${pair.rank}`,
      change: pair.was && pair.now && pair.was !== pair.now ? { label: 'Installée chez', before: pair.was, after: pair.now } : null }));
    removed.forEach(item => notes.push({ kind: 'dup', opes: [item.ope], text: item.first === item.rank ? `deux fois en OPE ${item.rank}` : `en OPE ${item.first} et OPE ${item.rank}`, action: `retirée de l'OPE ${item.rank}` }));
    moves.forEach(move => notes.push({ kind: 'hole', opes: move.opes, text: `en OPE ${move.from}, OPE ${move.to} vide`, action: `passe en OPE ${move.to}` }));
    const seen = new Set(); // la même ligne rangée trois fois dans une liste ne se dit qu'une fois
    const unique = notes.filter(note => { const k = note.kind + note.text + note.action + note.opes.map(ope => ope.id).join(',') + (note.change ? note.change.before + note.change.after : ''); if (seen.has(k)) return false; seen.add(k); return true; });
    const targets = moves.map(move => move.to).concat(pairs.map(pair => pair.rank)), fillRank = targets.length ? Math.min(...targets) : 0;
    return Object.assign({ fields, before, kinds, notes: unique, moves, removed, pairs, lineOps, fillRank }, entry);
  }

  // Tous les projets dont les rangs sont à remettre en ordre : [{ id, label, name, kinds, notes, … }]. Les projets en ordre n'y sont pas.
  function analyse(ctx, options) {
    const projects = (ctx && ctx.projects ? ctx.projects : []).map(project => analyseProject(ctx, { id: project.id, label: project.label, name: project.name }, options)).filter(item => item && Object.keys(item.fields).length);
    return { projects, count: projects.length };
  }

  // Le plan d'écriture (même forme que celui de l'import : L.execute le journalise en un lot annulable). `ids` : les projets choisis ; sans liste, tous.
  function plan(ctx, ids, options) {
    const wanted = ids ? new Set(ids.map(Number)) : null;
    const items = analyse(ctx, options).projects.filter(item => !wanted || wanted.has(item.id));
    const phase1 = items.flatMap(item => item.lineOps);   // les lignes OPE complétées passent avant le projet qui les range
    const phase2 = items.map(item => ({ table: 'Projets', kind: 'update', id: item.id, fields: item.fields, before: item.before, label: item.label, entry: null, ranged: true }));
    return { phase0: [], phase1, phase2, skipped: [], notReady: [], counts: { projetsRanges: phase2.length }, actionCount: phase1.length + phase2.length, neededRank: 1 };
  }

  global.ImportRangs = { analyse, analyseProject, plan, hasContent };
})(window);
