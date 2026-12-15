/**
 * Rattachements dans l'outil de review (04/12/2026) — règles pures (aucun accès au DOM ni à Grist).
 *
 * Antoine (04/12/2026) : « fiabiliser la structure des projets et financements » ; un projet d'UB Invest (le « dossier ») peut avoir plusieurs lignes dans Projets (les deux postes de technicien de Fab Lab
 * Coh@bit, une réattribution, une prolongation…). Modèle validé : la colonne existante `Projet parent` dit « rattaché à » ; le dossier est le haut de la chaîne ; le Type dit la nature de la ligne ; un même
 * projet n'a qu'un dossier. Maquette validée : « un outil unifié », les rattachements se règlent DANS l'outil de review, sous le projet de l'export concerné.
 *
 *  - `familyChief` : plusieurs lignes de Grist portent le N° OPE d'un projet de l'export (aujourd'hui « à trancher ») ; si elles forment une famille (parents écrits) ou si l'une porte le nom de l'export, c'est
 *    elle, le chef de file ; les autres lui seront rattachées ;
 *  - `analyse` : pour un projet de l'export relié à un projet de Grist, ses lignes de Grist (chef de file, déjà rattachée, à rattacher, à qualifier, rattachée ailleurs) et ce qui sera écrit ;
 *  - `planOps` : les écritures (Projets.Projet_Parent_le_cas_echeant_, Projets.Type_projet), annulables avec le lot comme toute autre écriture de l'import.
 * Une ligne de Grist que l'export ne cite pas n'est jamais touchée ici (l'outil part de l'export) : le bloc « Sans dossier » (`orphanLines`) les propose à part.
 * Rien n'est écrit sans un clic : les propositions sont des cases cochées dans le brouillon (`edits`), décochables.
 */
(function (global) {
  'use strict';

  const PARENT_COLUMN = 'Projet_Parent_le_cas_echeant_';
  const TYPE_COLUMN = 'Type_projet';
  // Clés du brouillon (Map `edits` de la page : annuler / rétablir et brouillon enregistré les prennent déjà en charge).
  const offKey = (rowKey, id) => `${rowKey}|rat|${id}`;   // 'off' : case décochée (cochée par défaut)
  const natKey = (rowKey, id) => `${rowKey}|nat|${id}`;   // nature choisie pour une ligne à qualifier : 'reattribution' | 'prolongation'
  const NATURES = { reattribution: 'Réattribution', prolongation: 'Prolongation' };
  const orphanKey = id => `rat-sans-dossier|${id}`;       // « Sans dossier » : id du chef de file choisi pour cette ligne
  const MAX_DEPTH = 12;

  const typeKeyOf = value => String(value == null ? '' : value).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const isInitialType = value => ['', 'projet'].includes(typeKeyOf(value));

  // Chaîne des parents d'un projet (sans lui), arrêtée à la première boucle.
  function ancestorsOf(id, byId) {
    const out = [], seen = new Set([id]);
    let current = byId.get(id);
    while (current && current.parentId && out.length < MAX_DEPTH) {
      if (seen.has(current.parentId)) break;
      seen.add(current.parentId); out.push(current.parentId);
      current = byId.get(current.parentId);
    }
    return out;
  }
  // Le projet et tous ses descendants (parent = lui, puis leurs lignes rattachées…), dans l'ordre de la liste de Grist.
  function familyOf(id, ctx) {
    const kids = new Map();
    ctx.projects.forEach(project => { if (project.parentId) { if (!kids.has(project.parentId)) kids.set(project.parentId, []); kids.get(project.parentId).push(project.id); } });
    const out = [], seen = new Set();
    const walk = (current, depth) => { if (seen.has(current) || depth > MAX_DEPTH) return; seen.add(current); out.push(current); (kids.get(current) || []).forEach(kid => walk(kid, depth + 1)); };
    walk(id, 0);
    return out;
  }
  const idMap = ctx => ctx.itemById || (ctx.itemById = new Map(ctx.projects.map(project => [project.id, project])));

  // Chef de file parmi les lignes de Grist qui portent le N° OPE de l'export : `candidateIds` (ids de ctx.projects).
  // Les « têtes » sont celles qui n'ont aucun parent parmi les candidates : une seule tête = la famille est déjà écrite ; plusieurs = le nom de l'export départage
  // (nom égal, la ligne initiale avant une réattribution ou une prolongation ; sinon nom très proche, seul de son genre : proposé « à confirmer »).
  // Renvoie { id, exact, family } ou null (rien de sûr : reste « à trancher »).
  function familyChief(candidateIds, entry, ctx, H) {
    const byId = idMap(ctx), ids = new Set(candidateIds);
    const heads = candidateIds.filter(id => !ancestorsOf(id, byId).some(parent => ids.has(parent)));
    if (heads.length === 1) return { id: heads[0], exact: true, family: true };
    if (!heads.length) return null;
    const name = H.normalize(entry.name), items = heads.map(id => byId.get(id)).filter(Boolean);
    let same = items.filter(project => project.nName && project.nName === name);
    if (same.length > 1) { const initial = same.filter(project => !project.derived); if (initial.length === 1) same = initial; }
    if (same.length === 1) return { id: same[0].id, exact: true, family: false };
    if (same.length > 1) return null;
    const scored = items.map(project => ({ project, score: H.nameScore(name, project).score })).sort((a, b) => b.score - a.score);
    if (scored.length && scored[0].score >= H.MIN_SIMILARITY && (scored.length === 1 || scored[0].score - scored[1].score >= 0.15)) return { id: scored[0].project.id, exact: false, family: false, score: scored[0].score };
    return null;
  }

  const monthYear = iso => { const m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? `${m[2]}/${m[1]}` : ''; };
  const canWriteColumn = (ctx, column) => ctx.hasColumn('Projets', column) && !ctx.isFormula('Projets', column);
  const natureValue = (ctx, nature) => (ctx.typeChoices || []).find(choice => typeKeyOf(choice) === nature) || nature;

  // Les lignes de Grist du projet de l'export `row` (déjà relié à `row.target`, confirmé), et ce qui sera écrit.
  // Rôles : chief (porte l'export) · attached (déjà rattachée) · toAttach (porte une OPE du projet, sans parent : proposée au rattachement) · qualify (même nom que le chef de file, Type « Projet » :
  // réattribution ou prolongation, au choix, jamais deviné) · elsewhere (déjà rattachée à un autre projet : rien n'est proposé) · above (parent du chef de file).
  function analyse(row, ctx, edits, H) {
    const byId = idMap(ctx), chief = byId.get(row.target.id);
    if (!chief) return null;
    const entry = row.entry, rowKey = row.key;
    const carriers = new Set();
    entry.opes.filter(ope => !H.isSharedOpe(ope, ctx)).forEach(ope => (ctx.ligneIdsByKey.get(ope.key) || []).forEach(lineId => (ctx.projectsByLigne.get(lineId) || []).forEach(projectId => carriers.add(projectId))));
    const family = familyOf(chief.id, ctx), inFamily = new Set(family), above = new Set(ancestorsOf(chief.id, byId));
    // Les lignes à rattacher sont celles qui portent l'OPE du chef de file : si le chef de file choisi ne la porte pas (le projet de l'export a été relié à la main à un autre projet), l'OPE reste « prise par un autre
    // projet » comme avant, sans proposer de rattacher un projet sans rapport.
    const ordered = family.concat(carriers.has(chief.id) ? Array.from(carriers).filter(id => !inFamily.has(id)).sort((a, b) => a - b) : []);
    if (ordered.length < 2) return null;
    const parentWritable = canWriteColumn(ctx, PARENT_COLUMN), typeWritable = canWriteColumn(ctx, TYPE_COLUMN);
    const lines = ordered.map(id => {
      const item = byId.get(id), raw = ctx.projectById.get(id) || {};
      const line = {
        id, name: item.name || item.label, label: item.label, acronyme: item.acronyme, type: item.type, typeTag: item.typeTag, derived: item.derived,
        programme: raw.Programme ? H.programmeLabelOf(ctx, raw.Programme) || '' : '', date: monthYear(H.seanceDateOf(ctx, raw[H.SEANCE_COLUMN])),
        opes: Array.from(new Set((ctx.slotsByProject.get(id) || []).flatMap(slot => slot.ids).map(ligneId => ctx.ligneById.get(ligneId)).filter(Boolean).map(ligne => String(ligne.N_OPE || '').trim()).filter(Boolean))),
        parentId: item.parentId, parentName: item.parentId && byId.get(item.parentId) ? byId.get(item.parentId).name : '', role: '', checked: false, choice: '', blocked: '', write: null
      };
      if (id === chief.id) line.role = 'chief';
      else if (inFamily.has(id)) {
        line.role = item.nName && item.nName === chief.nName && isInitialType(item.type) ? 'qualify' : 'attached';
      } else if (above.has(id)) line.role = 'above';
      else if (item.parentId) line.role = 'elsewhere';
      else line.role = 'toAttach';
      if (line.role === 'toAttach') {
        line.checked = edits.get(offKey(rowKey, id)) !== 'off';
        if (!parentWritable) line.blocked = 'La colonne « Projet parent » est absente de Projets ou calculée par une formule : le widget ne l\'écrit pas.';
        else if (line.checked) line.write = { parent: true, type: null };
      }
      if (line.role === 'qualify') {
        const picked = edits.get(natKey(rowKey, id));
        line.choice = picked in NATURES ? picked : '';
        if (!typeWritable) line.blocked = 'La colonne « Type » est absente de Projets ou calculée par une formule : le widget ne l\'écrit pas.';
        else if (line.choice) line.write = { parent: false, type: natureValue(ctx, line.choice) };
      }
      return line;
    });
    const pending = lines.filter(line => line.write).length;
    const todo = lines.filter(line => line.role === 'qualify' && !line.choice && !line.blocked).length;
    const toAttach = lines.filter(line => line.role === 'toAttach' && !line.blocked).length;
    return { chiefId: chief.id, chiefName: chief.name || chief.label, lines, pending, todo, toAttach, blocked: lines.some(line => line.blocked) };
  }

  // Les écritures du plan pour ce projet de l'export : une mise à jour de Projets par ligne rattachée ou qualifiée, avec la valeur d'avant (annulation du lot).
  function planOps(row, ctx, writable, H) {
    const info = row.rattach, ops = [];
    if (!info) return ops;
    info.lines.forEach(line => {
      if (!line.write) return;
      const raw = ctx.projectById.get(line.id) || {}, fields = {}, before = {};
      if (line.write.parent) { fields[PARENT_COLUMN] = info.chiefId; before[PARENT_COLUMN] = H.isEmptyRef(raw[PARENT_COLUMN]) ? 0 : raw[PARENT_COLUMN]; }
      if (line.write.type) { fields[TYPE_COLUMN] = line.write.type; before[TYPE_COLUMN] = raw[TYPE_COLUMN] == null ? '' : raw[TYPE_COLUMN]; }
      const safe = writable(ctx, 'Projets', fields);
      Object.keys(before).forEach(col => { if (!(col in safe)) delete before[col]; });
      if (Object.keys(safe).length) ops.push({ table: 'Projets', kind: 'update', id: line.id, fields: safe, before, label: line.label, entry: row.entry.key });
    });
    return ops;
  }

  // « Sans dossier » (04/12/2026) : les lignes de Grist que l'export ne cite jamais et que rien ne rattache (ni OPE, ni parent). Le dashboard les affiche à 0 € sans dire à quoi elles se rattachent.
  // Deux groupes (Antoine, même jour : « ça ne ratisse pas assez large » — les postes de technicien des tiers lieux n'y étaient pas) : les `primary` (poste d'ingénierie, réattribution, prolongation : presque sûrement un
  // morceau d'un dossier) et toutes les autres lignes sans OPE ni parent, quel que soit leur Type (`primary: false`, liste repliée : projets hors UB Invest ou postes oubliés). On choisit le dossier (projet sans parent
  // qui porte une OPE) ; un même nom que l'unique dossier de ce nom est proposé d'avance pour les `primary` seulement, jamais écrit sans « Écrire ». Choix du brouillon : edits `rat-sans-dossier|<id>` (id du dossier, ou « none »).
  const ORPHAN_TYPES = ['reattribution', 'prolongation', 'ingenierie_creation', 'ingenierie_renouvellement', 'arret']; // « Arret » : un projet fils, donc jamais sans dossier (15/12/2026)
  function orphanLines(ctx, edits, H) {
    const carries = id => (ctx.slotsByProject.get(id) || []).some(slot => slot.ids && slot.ids.length);
    const describe = item => {
      const raw = ctx.projectById.get(item.id) || {};
      return { id: item.id, name: item.name || item.label, label: item.label, acronyme: item.acronyme, nName: item.nName, type: item.type, typeTag: item.typeTag,
        programme: raw.Programme ? H.programmeLabelOf(ctx, raw.Programme) || '' : '', date: monthYear(H.seanceDateOf(ctx, raw[H.SEANCE_COLUMN])) };
    };
    const byLabel = (a, b) => String(a.name).localeCompare(String(b.name), 'fr', { sensitivity: 'base' });
    const dossiers = ctx.projects.filter(item => !item.parentId && carries(item.id)).map(describe).sort(byLabel);
    const dossierIds = new Set(dossiers.map(item => item.id)), byName = new Map();
    dossiers.forEach(item => { if (item.nName) { if (!byName.has(item.nName)) byName.set(item.nName, []); byName.get(item.nName).push(item); } });
    const blocked = canWriteColumn(ctx, PARENT_COLUMN) ? '' : 'La colonne « Projet parent » est absente de Projets ou calculée par une formule : le widget ne l\'écrit pas.';
    const one = item => {
      const primary = ORPHAN_TYPES.includes(typeKeyOf(item.type));
      const raw = edits.get(orphanKey(item.id)), same = item.nName ? byName.get(item.nName) || [] : [], suggestion = primary && same.length === 1 ? same[0] : null;
      let pick = null, suggested = false;
      if (raw !== 'none') {
        const chosen = Number(raw);
        if (chosen && dossierIds.has(chosen) && chosen !== item.id) pick = dossiers.find(d => d.id === chosen);
        else if (suggestion) { pick = suggestion; suggested = true; }
      }
      return Object.assign(describe(item), { primary, pickId: pick ? pick.id : 0, pickName: pick ? pick.name : '', suggested, declined: raw === 'none', blocked, write: !!pick && !blocked });
    };
    const all = ctx.projects.filter(item => !item.parentId && !carries(item.id)).map(one);
    const main = all.filter(line => line.primary), more = all.filter(line => !line.primary).sort((a, b) => String(a.programme).localeCompare(String(b.programme), 'fr', { sensitivity: 'base' }) || byLabel(a, b));
    const lines = main.concat(more);
    return { lines, main, more, dossiers, pending: lines.filter(line => line.write).length, todo: main.filter(line => !line.pickId && !line.blocked).length, blocked };
  }
  // Une mise à jour de Projets par ligne « sans dossier » rattachée, avec sa valeur d'avant (annulation du lot) ; hors de tout projet de l'export, donc sans `entry`.
  function orphanOps(info, ctx, writable, H) {
    const ops = [];
    if (!info) return ops;
    info.lines.forEach(line => {
      if (!line.write) return;
      const raw = ctx.projectById.get(line.id) || {};
      const safe = writable(ctx, 'Projets', { [PARENT_COLUMN]: line.pickId });
      if (!(PARENT_COLUMN in safe)) return;
      ops.push({ table: 'Projets', kind: 'update', id: line.id, fields: safe, before: { [PARENT_COLUMN]: H.isEmptyRef(raw[PARENT_COLUMN]) ? 0 : raw[PARENT_COLUMN] }, label: line.label });
    });
    return ops;
  }

  global.ImportRattachements = { orphanLines, orphanOps, ORPHAN_TYPES, PARENT_COLUMN, TYPE_COLUMN, NATURES, offKey, natKey, orphanKey, typeKeyOf, familyChief, familyOf, ancestorsOf, analyse, planOps, idMap };
})(window);
