/* Rangs OPE des projets : détecter et remettre en ordre (08/12/2026).
 *
 * Antoine (08/12) : « l'import des OPE UB Invest a créé des OPE 2 sur des projets au lieu de prendre leur OPE 1, ça met le bazar partout ».
 * Un projet range ses lignes OPE dans quatre rangs (Ligne_OPE, Ligne_OPE_2…, voir CoreOpes). Deux états sont anormaux, et se réparent sans rien deviner :
 *  - « doublon » : le même N° OPE est rangé plus d'une fois sur le projet (deux rangs, ou deux lignes de Lignes_OPE qui portent ce N°) ;
 *  - « trou » : un rang est vide alors qu'un rang plus haut est rempli (OPE 1 vide, OPE 2 remplie). Vide = sans ligne ni contenu : l'OPE 2 revient en OPE 1 avec tout ce qu'elle porte.
 *    Un rang SANS LIGNE mais qui porte du contenu (le budget saisi sur l'OPE 1 de la fiche) sous une ligne rangée plus haut est un trou aussi (Antoine, 10/12/2026, « 24h de l'innovation mars 2027 » :
 *    budget en OPE 1, ligne OPE-2026-0673 en OPE 2 ; « un projet qui a une OPE 2 sans OPE 1, c'est un bug qui aurait dû être identifié ») : la ligne monte dans le rang sans ligne, et ce que l'OPE 2 portait
 *    et que l'OPE 1 n'a pas (action, bailleur, commentaire, montants) la suit ; ce que l'OPE 1 a saisi reste à elle. Deux valeurs saisies qui diffèrent sur la même colonne ne se fusionnent pas
 *    toutes seules : le projet est listé avec la raison (`blocked`), sans bouton qui écrive.
 *  - « sans N° » (cas d'Antoine, 08/12) : une ligne SANS N° OPE (OPE 1 temporaire « N° à venir · structure », créée pour saisir le budget) alors qu'une ligne NUMÉROTÉE est rangée dans un rang plus haut du
 *    même projet. Repéré SANS le journal d'import (Antoine, 12:29 : la pastille ne voyait rien) ; le journal (`options.created`, ids de Lignes_OPE créées par un lot) ne sert qu'à choisir, s'il y en a
 *    plusieurs, la ligne que l'import a créée. La ligne numérotée prend la place de la ligne sans numéro, qui quitte le projet (elle reste dans Lignes_OPE) ; quand les deux lignes sont à ce seul
 *    projet, la numérotée reprend aussi ce que la ligne sans numéro portait et qu'elle n'a pas (jamais l'inverse). Un clic par projet, lot annulable : une OPE 2 voulue telle quelle se laisse de côté.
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
    const soleHolder = id => (ctx.projectsByLigne.get(id) || []).every(pid => pid === entry.id);   // une ligne que d'autres projets rangent aussi n'est jamais modifiée (seul le rang de CE projet change)
    const numbered = id => { const ligne = ctx.ligneById.get(id); return !!ligne && !L().noOpeNumber(ligne.N_OPE); };
    const taken = new Set();
    lists.forEach((list, i) => list.slice().forEach(id => {
      const blankLine = ctx.ligneById.get(id);
      if (!blankLine || numbered(id) || taken.has(id)) return;
      // Les lignes numérotées des rangs plus hauts, dans l'ordre des rangs : celle que l'import a créée d'abord (journal), sinon la plus proche.
      const candidates = [];
      for (let j = i + 1; j < lists.length; j++) lists[j].forEach(other => { if (!taken.has(other) && numbered(other)) candidates.push({ j, id: other }); });
      const pick = candidates.find(item => created.has(item.id)) || candidates[0];
      if (!pick) return;
      const found = pick.id, j = pick.j;
      taken.add(id); taken.add(found);
      lists[i] = lists[i].map(item => (item === id ? found : item)); lists[j] = lists[j].filter(item => item !== found);
      pairs.push({ rank: ranks[i], from: ranks[j], blank: id, ope: found, was: structureOf(id), now: structureOf(found), journal: created.has(found) });
      // Les deux lignes sont à ce seul projet : la numérotée reprend ce que la ligne sans numéro portait et qu'elle n'a pas (type, structure, dates…), sans rien remplacer.
      if (!soleHolder(id) || !soleHolder(found)) return;
      const kept = ctx.ligneById.get(found), fields = {}, before = {};
      Object.keys(blankLine).forEach(col => {
        if (col === 'id' || col === 'N_OPE' || /^(manualSort|gristHelper_)/.test(col) || ctx.isFormula('Lignes_OPE', col)) return;
        if (blank(kept[col]) && !blank(blankLine[col])) { fields[col] = blankLine[col]; before[col] = kept[col] === undefined ? null : kept[col]; }
      });
      if (Object.keys(fields).length) lineOps.push({ table: 'Lignes_OPE', kind: 'update', id: found, fields, before, label: `OPE ${text(kept.N_OPE)}`, entry: null, ranged: true });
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
    const moves = [], blocked = [];
    const empty = item => !item.ids.length && !hasContent(project, item.src);
    // Une valeur « par défaut » (action « à determiner », bailleur InnovationS) ne compte pas comme saisie : elle cède la place à la valeur de l'autre rang.
    const isDefault = (col, rank, value) => blank(value) || (col === o.actionColumn(rank) && text(value) === o.DEFAULT_ACTION) || (col === o.bailleurColumn(rank) && text(value) === o.DEFAULT_BAILLEUR);
    for (let i = 0; i < state.length; i++) {
      if (state[i].ids.length) continue;
      const j = state.findIndex((item, at) => at > i && item.ids.length > 0);
      if (j < 0) break;
      const moved = state[j];
      if (empty(state[i])) { // rang sans ligne ni contenu : le rang plus haut descend avec tout ce qu'il porte (les deux rangs échangent toutes leurs colonnes)
        moves.push({ from: ranks[j], to: ranks[i], opes: moved.ids.map(opeOf) });
        [state[i], state[j]] = [state[j], state[i]];
        continue;
      }
      // Rang sans ligne MAIS avec du contenu (le budget saisi) sous une ligne : la ligne monte, et chaque colonne que ce rang n'a pas saisie prend la valeur du rang d'où vient la ligne (qui reçoit en échange la valeur vide).
      const colsI = o.columnsOf(ranks[i]), colsJ = o.columnsOf(ranks[j]), takeI = {}, takeJ = {};
      let conflict = '';
      colsI.forEach((col, k) => {
        if (col === o.ligneColumn(ranks[i]) || !(col in project) || !(colsJ[k] in project) || ctx.isFormula('Projets', col) || ctx.isFormula('Projets', colsJ[k])) return;
        const vi = project[col], vj = project[colsJ[k]], blankI = isDefault(col, ranks[i], vi), blankJ = isDefault(colsJ[k], ranks[j], vj);
        if (blankI && !blankJ) { takeI[k] = vj; takeJ[k] = vi; }
        else if (!blankI && !blankJ && !same(vi, vj)) conflict = conflict || `l'OPE ${ranks[i]} et l'OPE ${ranks[j]} ont chacune saisi une valeur différente (${col.replace(/_/g, ' ')})`;
      });
      if (conflict) { blocked.push({ from: ranks[j], to: ranks[i], opes: moved.ids.map(opeOf), reason: conflict }); continue; }
      moves.push({ from: ranks[j], to: ranks[i], opes: moved.ids.map(opeOf), merged: true });
      const ids = moved.ids;
      state[i] = { src: state[i].src, ids, take: takeI }; state[j] = { src: state[j].src, ids: [], take: takeJ };
    }
    // 3. Les colonnes de chaque rang : celles du rang d'où vient son contenu. Seules les colonnes qui changent sont écrites ; une colonne absente du document n'est pas inventée.
    const fields = {}, before = {};
    ranks.forEach((rank, i) => {
      const item = state[i], now = o.columnsOf(rank), then = o.columnsOf(item.src);
      now.forEach((col, k) => {
        if (!(col in project) || ctx.isFormula('Projets', col)) return;
        const isLine = col === o.ligneColumn(rank), value = isLine ? ['L', ...item.ids] : (item.take && k in item.take ? item.take[k] : project[then[k]]);
        if (!isLine && !(then[k] in project)) return;
        if (isLine ? JSON.stringify(idsOf(rank)) === JSON.stringify(item.ids) : same(project[col], value)) return;
        fields[col] = isLine ? value : (value === undefined ? null : value);
        before[col] = isLine ? ['L', ...idsOf(rank)] : (project[col] === undefined ? null : project[col]);
      });
    });
    if (!Object.keys(fields).length && !blocked.length) return Object.assign({ fields, before, kinds: [], notes: [], moves: [], removed: [], pairs: [], lineOps: [] }, entry);
    const kinds = [];
    if (pairs.length) kinds.push('blank');
    if (removed.length) kinds.push('dup');
    if (moves.length || blocked.length) kinds.push('hole');
    const notes = [];
    // « Installée chez » : la ligne créée garde la structure de l'export ; quand elle diffère de celle que l'OPE temporaire annonçait, le changement est dit (bleu dans le volet).
    pairs.forEach(pair => notes.push({ kind: 'blank', opes: [opeOf(pair.ope)], text: `en OPE ${pair.from}, l'OPE ${pair.rank} n'a pas de N° OPE`, action: `passe en OPE ${pair.rank}`,
      change: pair.was && pair.now && pair.was !== pair.now ? { label: 'Installée chez', before: pair.was, after: pair.now } : null }));
    removed.forEach(item => notes.push({ kind: 'dup', opes: [item.ope], text: item.first === item.rank ? `deux fois en OPE ${item.rank}` : `en OPE ${item.first} et OPE ${item.rank}`, action: `retirée de l'OPE ${item.rank}` }));
    moves.forEach(move => notes.push({ kind: 'hole', opes: move.opes, text: move.merged ? `en OPE ${move.from}, l'OPE ${move.to} n'a pas de ligne (son budget y est saisi)` : `en OPE ${move.from}, OPE ${move.to} vide`, action: `passe en OPE ${move.to}` }));
    blocked.forEach(item => notes.push({ kind: 'hole', opes: item.opes, text: `en OPE ${item.from}, l'OPE ${item.to} n'a pas de ligne`, action: `le widget ne choisit pas : ${item.reason}` }));
    const seen = new Set(); // la même ligne rangée trois fois dans une liste ne se dit qu'une fois
    const unique = notes.filter(note => { const k = note.kind + note.text + note.action + note.opes.map(ope => ope.id).join(',') + (note.change ? note.change.before + note.change.after : ''); if (seen.has(k)) return false; seen.add(k); return true; });
    const targets = moves.map(move => move.to).concat(pairs.map(pair => pair.rank)), fillRank = targets.length ? Math.min(...targets) : 0;
    return Object.assign({ fields, before, kinds, notes: unique, moves, removed, pairs, lineOps, fillRank, blocked: blocked.map(item => item.reason).join(' · ') }, entry);
  }

  // Les contrôles passés sur chaque projet (le volet les liste TOUS, avec leur résultat : un contrôle qui ne trouve rien se voit aussi).
  const CONTROLS = Object.freeze([
    Object.freeze({ kind: 'dup', label: 'Même OPE rangée deux fois sur un projet' }),
    Object.freeze({ kind: 'hole', label: 'Rang sans OPE sous un rang rempli (OPE 1 vide, OPE 2 remplie)' }),
    Object.freeze({ kind: 'blank', label: 'OPE sans N° OPE (« N° à venir ») avec une OPE réelle rangée plus haut' })
  ]);

  // Tous les projets dont les rangs sont à remettre en ordre : [{ id, label, name, kinds, notes, … }]. Les projets en ordre n'y sont pas.
  function analyse(ctx, options) {
    const projects = (ctx && ctx.projects ? ctx.projects : []).map(project => analyseProject(ctx, { id: project.id, label: project.label, name: project.name }, options)).filter(item => item && (Object.keys(item.fields).length || item.blocked));
    const counts = {};
    CONTROLS.forEach(control => { counts[control.kind] = projects.filter(item => item.kinds.includes(control.kind)).length; });
    return { projects, count: projects.length, counts };
  }

  // Le plan d'écriture (même forme que celui de l'import : L.execute le journalise en un lot annulable). `ids` : les projets choisis ; sans liste, tous.
  function plan(ctx, ids, options) {
    const wanted = ids ? new Set(ids.map(Number)) : null;
    const items = analyse(ctx, options).projects.filter(item => (!wanted || wanted.has(item.id)) && Object.keys(item.fields).length);   // un projet « à ranger à la main » (`blocked`) n'écrit rien
    const phase1 = items.flatMap(item => item.lineOps);   // les lignes OPE complétées passent avant le projet qui les range
    const phase2 = items.map(item => ({ table: 'Projets', kind: 'update', id: item.id, fields: item.fields, before: item.before, label: item.label, entry: null, ranged: true }));
    return { phase0: [], phase1, phase2, skipped: [], notReady: [], counts: { projetsRanges: phase2.length }, actionCount: phase1.length + phase2.length, neededRank: 1 };
  }

  // Les lignes de Lignes_OPE que l'import a créées (journal : ajouts non annulés) : un seul calcul pour la page d'import et le contrôle de gestion.
  const createdBy = journal => new Set((journal || []).filter(row => row.Operation === 'ajout' && row.Table_modifiee === 'Lignes_OPE' && !row.Annule).map(row => Number(row.Ligne)));
  global.ImportRangs = { analyse, analyseProject, plan, hasContent, createdBy, CONTROLS };
})(window);
