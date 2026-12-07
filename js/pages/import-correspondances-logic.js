/**
 * Correspondances retenues par l'import (04/12/2026) — règles pures (aucun accès au DOM ni à Grist).
 *
 * Antoine (04/12/2026) : « est-ce que l'outil d'import peut retenir les choix de mapping ? Par exemple au dernier import j'avais défini que SPARK se mappe sur le programme SPARK-Bordeaux, et là
 * un nouveau projet était sur UB Invest et ça m'a redemandé. Quand c'est juste des enjeux de mapping, l'outil peut retenir ? »
 *
 * Avant : un choix « SPARK = SPARK-Bordeaux » était une correction de CELLULE (clé `<projet>|prog` du brouillon) : elle ne valait que pour ce projet, et les autres projets « SPARK » de la même
 * séance ne la recevaient que par « Appliquer aussi ». Un nouveau projet, ou un nouvel import, reposait la question.
 *
 * Maintenant, une correspondance est une propriété de l'élément de Grist qu'elle désigne : une colonne `Noms_UB_Invest` (texte, noms séparés par « ; ») que l'outil crée lui-même sur
 *  - Programmes (le nom du programme dans l'export), Structures (le nom de la structure dans l'export), Instances (le nom de l'instance dans l'export), Grands programmes (le financeur) et Projets
 *    (le nom que l'export donne à un projet dont l'acronyme est volontairement différent : « Garder » dans le contrôle de gestion).
 * Pas de table de plus, rien à ranger : la correspondance suit son élément (renommé, il garde ses noms) et se lit, se corrige ou s'efface dans Grist comme n'importe quelle cellule.
 *
 * D'où viennent les correspondances appliquées au tableau (`resolve`) :
 *  1. « grist »  : déjà dans la colonne (retenues à un import d'avant) ;
 *  2. « deduit » : un programme de l'export que Grist ne connaît pas, porté par AU MOINS DEUX projets que l'import relie SANS DOUTE (N° OPE, N° de décision) à des projets de Grist qui ont tous le
 *                  MÊME programme : c'est ce que Grist dit déjà (le choix fait à l'import d'avant, jamais retenu). Rien n'est écrit pour une correspondance déduite ;
 *  3. « choix »  : l'utilisateur a corrigé la cellule de TOUS les projets (ou lignes OPE) qui portent ce nom d'export, vers le même élément de Grist : c'est une correspondance, pas une exception.
 *                  Une cellule laissée de côté (« Appliquer aussi » décoché) = exception : rien n'est retenu. Écrit à « Écrire » (annulable avec le lot), comme tout le reste ;
 *  4. « modifie » / « oublie » : la personne l'a changée ou oubliée depuis la fenêtre « Correspondances » (clé `alias|<nature>|<nom normalisé>` du brouillon).
 * Une correspondance déjà dans Grist n'est jamais remplacée par une simple correction de cellule (une exception) : seule la fenêtre « Correspondances » (ou Grist) la change.
 */
(function (global) {
  'use strict';

  const L = () => global.ImportHistoriqueLogic;
  const norm = value => L().normalize(value);
  const text = value => (value == null ? '' : String(value).trim());
  const unique = list => Array.from(new Set(list));

  const COLUMN = 'Noms_UB_Invest';
  const DEDUCE_MIN = 2; // projets reliés sans doute qui disent la même chose avant de déduire une correspondance
  const PREFIX = 'alias|';
  const FORGET = '__forget';
  const overrideKey = (kind, n) => `${PREFIX}${kind}|${n}`;
  const parse = value => text(value).split(/[;\n]+/).map(item => item.trim()).filter(Boolean);
  const join = list => list.join(' ; ');
  const columnDef = () => ({
    id: COLUMN, label: 'Noms UB Invest', type: 'Text', isFormula: false,
    description: 'Les noms que l\'export UB Invest donne à cet élément, séparés par « ; » (par exemple « SPARK » pour le programme « SPARK-Bordeaux »). Retenus par l\'import financier pour ne plus poser la question ; modifiables ici.'
  });

  // Les trois natures de correspondance : la liste de Grist, ses noms propres (sans les correspondances) et le libellé montré.
  const KINDS = [
    { kind: 'prog', table: 'Programmes', label: 'Programme', plural: 'Programmes', list: ctx => ctx.programmeList || [], own: item => [item.n], shown: item => item.label },
    { kind: 's', table: 'Structures', label: 'Structure', plural: 'Structures', list: ctx => ctx.structureList || [], own: item => item.own || item.names || [], shown: item => item.label },
    { kind: 'inst', table: 'Instances', label: 'Instance', plural: 'Instances', list: ctx => (ctx.instance && ctx.instance.typeList) || [], own: item => [item.n], shown: item => item.name },
    // 07/12/2026 (Antoine : « c'est qui le truc de MESRI non noté ? ») : le financeur de l'export rattaché à un grand programme de Grist (« MESRI » = « PUI »), retenu dans Grands_Programmes.Noms_UB_Invest.
    { kind: 'bail', table: 'Grands_Programmes', label: 'Financeur', plural: 'Financeurs', list: ctx => (ctx.grands && ctx.grands.list) || [], own: item => item.own || [item.n], shown: item => item.name },
    // 07/12/2026 (Antoine : « on garde, la ligne prend le nom Grist et le nom UB Invest associé s'affiche en dessous ») : l'acronyme d'un projet de Grist volontairement différent du nom que l'export lui
    // donne. Retenu dans Projets.Noms_UB_Invest ; jamais appris d'une correction de cellule (aucune cellule du tableau d'import n'y correspond), seulement par « Garder » dans le contrôle de gestion.
    { kind: 'proj', table: 'Projets', label: 'Projet', plural: 'Projets', list: ctx => ctx.projects || [], own: item => [item.nAcr].filter(Boolean), shown: item => item.label } // seul l'acronyme est « propre » : UB Invest nomme les projets par leur titre complet, un acronyme volontairement court en est le cas type
  ];
  const kindOf = kind => KINDS.find(K => K.kind === kind) || null;
  const refId = value => (Array.isArray(value) ? 0 : Number(value) || 0);

  // Ce que l'export dit, nature par nature : [{ n, raw }] (une entrée par occurrence : projet, ligne OPE ou instance), avec la clé de correction de la cellule quand il y en a une.
  function occurrences(kind, entries) {
    const out = [];
    entries.forEach(entry => {
      if (kind === 'prog') { const raw = text(entry.programme); if (raw) out.push({ n: norm(raw), raw, entry, cell: `${entry.key}|prog` }); }
      else if (kind === 's') (entry.opes || []).forEach(ope => { const raw = text(ope.structure); if (raw) out.push({ n: norm(raw), raw, entry, cell: `${entry.key}|s|${ope.key}` }); });
      else if (kind === 'proj') { const raw = text(entry.name); if (raw) out.push({ n: norm(raw), raw, entry, cell: null }); }
      else if (kind === 'bail') {
        const seen = new Set();
        (entry.opes || []).forEach(ope => (ope.bailleurs || []).forEach(name => { const raw = text(name), n = norm(raw); if (raw && !seen.has(n)) { seen.add(n); out.push({ n, raw, entry, cell: null }); } }));
      }
      else if (L().instancePairs) {
        const seen = new Set();
        L().instancePairs(entry.lines).forEach(pair => { const raw = text(pair.name), n = norm(raw); if (raw && !seen.has(n)) { seen.add(n); out.push({ n, raw, entry, cell: null }); } });
      }
    });
    return out;
  }

  // Applique les correspondances (`maps` : nature -> Map(nom normalisé -> correspondance)) aux listes du contexte : chaque élément reçoit les noms qui le désignent.
  function withAliases(ctx, maps) {
    const out = Object.assign({}, ctx);
    KINDS.forEach(K => {
      const items = K.list(ctx).map(item => {
        const aliasN = unique(Array.from(maps[K.kind].values()).filter(m => m.targetId === item.id).map(m => m.n));
        return K.kind === 's' ? Object.assign({}, item, { aliasN, names: unique(K.own(item).concat(aliasN)) }) : Object.assign({}, item, { aliasN });
      });
      if (K.kind === 'prog') { out.programmeList = items; out.programmeById = new Map(items.map(item => [item.id, item])); }
      else if (K.kind === 's') { out.structureList = items; out.structureById = new Map(items.map(item => [item.id, item])); }
      else if (K.kind === 'proj') { out.projects = items; }
      else if (K.kind === 'bail') {
        if (!ctx.grands) return;
        const byId = new Map(items.map(item => [item.id, item])), byN = new Map();
        Array.from(ctx.grands.byN).forEach(([n, item]) => byN.set(n, byId.get(item.id) || item));
        items.forEach(item => (item.aliasN || []).forEach(n => { if (!byN.has(n)) byN.set(n, item); }));
        out.grands = Object.assign({}, ctx.grands, { list: items, byId, byN });
      }
      else out.instance = Object.assign({}, ctx.instance, { typeList: items, typeById: new Map(items.map(item => [item.id, item])) });
    });
    return out;
  }

  // Calcule les correspondances à appliquer et celles à écrire. Rend { ctx, info } ; `ctx` est le contexte avec les correspondances posées sur ses listes.
  //  info : { list: [{ kind, n, raw, targetId, targetLabel, source, used, from, kindLabel }], ops: [op de mise à jour], tables: [tables dont la colonne est à créer], pending, count }
  function resolve(ctx, entries, matches, decisions, edits) {
    const empty = { ctx, info: { list: [], ops: [], tables: [], pending: 0, count: 0 } };
    if (!ctx || !entries) return empty;
    const maps = {}, list = [], overrides = new Map(); // overrides : `${nature}|${n}` -> id | FORGET
    edits.forEach((value, key) => {
      if (!key.startsWith(PREFIX)) return;
      const [kind, ...rest] = key.slice(PREFIX.length).split('|'), n = rest.join('|');
      if (kindOf(kind) && n) overrides.set(`${kind}|${n}`, value);
    });
    const occ = {};
    KINDS.forEach(K => {
      occ[K.kind] = occurrences(K.kind, entries);
      const map = new Map();
      K.list(ctx).forEach(item => (item.aliases || []).forEach(raw => {
        const n = norm(raw);
        if (n && !map.has(n) && !K.own(item).includes(n)) map.set(n, { kind: K.kind, n, raw, targetId: item.id, source: 'grist' });
      }));
      maps[K.kind] = map;
    });
    const isOwn = (K, n) => K.list(ctx).some(item => K.own(item).includes(n));
    const itemById = (K, id) => K.list(ctx).find(item => item.id === id) || null;
    const rawOf = (K, n) => { const hit = occ[K.kind].find(o => o.n === n); return hit ? hit.raw : n; };

    // 4. changées ou oubliées par la personne (appliquées d'abord : une correspondance retouchée n'est ni déduite ni apprise une seconde fois).
    const decided = new Set();
    overrides.forEach((value, id) => {
      const [kind, ...rest] = id.split('|'), n = rest.join('|'), K = kindOf(kind), map = maps[kind];
      decided.add(id);
      const was = map.get(n);
      if (value === FORGET || value == null || value === '') { map.delete(n); if (was) list.push(Object.assign({}, was, { source: 'oublie' })); return; }
      const target = itemById(K, Number(value));
      if (!target || K.own(target).includes(n)) return;
      map.set(n, { kind, n, raw: was ? was.raw : rawOf(K, n), targetId: target.id, source: was && was.targetId === target.id ? 'grist' : 'modifie' });
    });

    // 2. déduites : un programme d'export inconnu dont les projets, reliés sans doute à Grist, ont tous le même programme dans Grist.
    const progK = kindOf('prog');
    {
      const tally = new Map(); // n -> { raw, ids: Map(id -> projets) }
      occ.prog.forEach(o => {
        if (isOwn(progK, o.n) || maps.prog.has(o.n) || decided.has(`prog|${o.n}`)) return;
        const match = matches && matches.get(o.entry.key), decision = L().effectiveDecision(match || { status: 'new' }, decisions && decisions.get(o.entry.key));
        if (!match || decision.action !== 'link' || !decision.confirmed || match.status !== 'sure') return;
        const project = ctx.projectById.get(Number(decision.projectId)), programmeId = project ? refId(project.Programme) : 0;
        if (!programmeId || !itemById(progK, programmeId)) return;
        if (!tally.has(o.n)) tally.set(o.n, { raw: o.raw, ids: new Map() });
        const ids = tally.get(o.n).ids;
        ids.set(programmeId, (ids.get(programmeId) || 0) + 1);
      });
      // Au moins DEUX projets d'accord : un seul peut être un cas à part (« Programme inconnu » sur un projet relié par son N° OPE n'est pas une correspondance).
      tally.forEach((value, n) => { if (value.ids.size === 1) { const [id, count] = Array.from(value.ids)[0]; if (count >= DEDUCE_MIN) maps.prog.set(n, { kind: 'prog', n, raw: value.raw, targetId: id, source: 'deduit', from: count }); } });
    }

    // 3. apprises : toutes les cellules qui portent ce nom d'export ont été corrigées vers le même élément de Grist.
    KINDS.forEach(K => {
      const learned = new Map(); // n -> { raw, total, ids: Map(id -> corrections) }
      if (K.kind === 'inst') {
        occ.inst.forEach(o => {
          if (isOwn(K, o.n) || maps.inst.has(o.n) || decided.has(`inst|${o.n}`)) return;
          const value = edits.get(L().INSTANCE_TYPE_PREFIX + o.n), id = Number(value);
          if (!id || value === 'new' || !itemById(K, id)) return;
          if (!learned.has(o.n)) learned.set(o.n, { raw: o.raw, total: 0, ids: new Map() });
          const slot = learned.get(o.n); slot.total++; slot.ids.set(id, (slot.ids.get(id) || 0) + 1);
        });
      } else {
        occ[K.kind].forEach(o => {
          if (isOwn(K, o.n) || maps[K.kind].has(o.n) || decided.has(`${K.kind}|${o.n}`)) return;
          if (!learned.has(o.n)) learned.set(o.n, { raw: o.raw, total: 0, ids: new Map() });
          const slot = learned.get(o.n); slot.total++;
          const value = edits.get(o.cell), item = typeof value === 'string' ? K.list(ctx).find(candidate => K.shown(candidate) === value) : null;
          if (item && !K.own(item).includes(o.n)) slot.ids.set(item.id, (slot.ids.get(item.id) || 0) + 1);
        });
      }
      learned.forEach((slot, n) => {
        if (slot.ids.size !== 1) return;
        const [id, count] = Array.from(slot.ids)[0];
        if (count !== slot.total) return; // une cellule du même nom est restée de côté : c'est une exception, pas une correspondance
        maps[K.kind].set(n, { kind: K.kind, n, raw: slot.raw, targetId: id, source: 'choix' });
      });
    });

    // Ce qui est écrit : une mise à jour de la colonne par élément dont les noms changent (retenus ou oubliés), valeur d'avant gardée pour l'annulation du lot.
    const ops = [], tables = [];
    KINDS.forEach(K => {
      K.list(ctx).forEach(item => {
        const persisted = item.aliases || [];
        const removed = persisted.filter(raw => { const key = `${K.kind}|${norm(raw)}`; if (!overrides.has(key)) return false; const m = maps[K.kind].get(norm(raw)); return !m || m.targetId !== item.id; });
        const persistedN = new Set(persisted.map(norm));
        const added = Array.from(maps[K.kind].values()).filter(m => m.targetId === item.id && (m.source === 'choix' || m.source === 'modifie') && !persistedN.has(m.n));
        if (!removed.length && !added.length) return;
        const removedN = new Set(removed.map(norm));
        const final = persisted.filter(raw => !removedN.has(norm(raw))).concat(added.map(m => m.raw));
        const parts = added.map(m => `« ${m.raw} » = « ${K.shown(item)} »`).concat(removed.map(raw => `« ${raw} » oubliée`));
        ops.push({ table: K.table, kind: 'update', id: item.id, fields: { [COLUMN]: join(final) }, before: { [COLUMN]: item.aliasText || '' }, label: `Correspondance ${K.label.toLowerCase()} : ${parts.join(', ')}`, correspondance: true });
        if (!tables.includes(K.table)) tables.push(K.table);
      });
    });

    // La liste montrée dans la fenêtre « Correspondances » : ce qui s'applique (avec combien de fois ce nom revient dans l'export) puis ce qui est oublié.
    KINDS.forEach(K => {
      maps[K.kind].forEach(m => {
        const target = itemById(K, m.targetId);
        list.push(Object.assign({}, m, { targetLabel: target ? K.shown(target) : '#' + m.targetId, kindLabel: K.label, used: occ[K.kind].filter(o => o.n === m.n).length, pendingWrite: m.source === 'choix' || m.source === 'modifie' }));
      });
    });
    list.filter(m => m.source === 'oublie').forEach(m => { const K = kindOf(m.kind), target = itemById(K, m.targetId); m.targetLabel = target ? K.shown(target) : '#' + m.targetId; m.kindLabel = K.label; m.used = occ[m.kind].filter(o => o.n === m.n).length; });
    const order = { prog: 0, s: 1, inst: 2, bail: 3, proj: 4 };
    list.sort((a, b) => order[a.kind] - order[b.kind] || a.raw.localeCompare(b.raw, 'fr'));
    const applied = list.filter(m => m.source !== 'oublie');
    return {
      ctx: withAliases(ctx, maps), // toujours : un nom oublié doit aussi disparaître des listes (la colonne de Grist le porte encore)
      info: { list, ops, tables, pending: ops.length, count: applied.length }
    };
  }

  // La clé de brouillon d'un changement fait depuis la fenêtre.
  global.ImportCorrespondances = { COLUMN, PREFIX, FORGET, KINDS, overrideKey, parse, join, columnDef, resolve, withAliases, kindOf };
})(window);
