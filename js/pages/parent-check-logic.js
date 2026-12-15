/* Prolongation, réattribution ou arrêt sans projet parent (14/12/2026, « Arrêt » ajouté le 15/12) — les règles, sans aucun accès à Grist.
 *
 * Antoine (14/12) : « la gestion des prolongations n'est pas encore au point : j'ai un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé. Ça devrait être une anomalie. »
 *
 * Une ligne de Projets de Type « Prolongation », « Réattribution » ou « Arrêt » (15/12 : Antoine a ajouté cette valeur au Choice, « forcément un projet fils dans le cas de l'arrêt d'un projet ») est,
 * par définition, une ligne de plus d'un projet qui existe déjà : sa ligne initiale. Le modèle validé le 04/12 la relie à elle par
 * `Projet_Parent_le_cas_echeant_` (« rattaché à »). Une telle ligne SANS parent est une anomalie, jamais devinée ni corrigée en silence :
 *  - « aucun parent » : la colonne est vide ; « parent à elle-même » ou « parent disparu » (la ligne visée n'existe plus dans Projets) comptent pareil : le lien ne mène nulle part.
 *  - Une ligne « Ingénierie renouvellement » n'en fait PAS partie : les postes d'ingénierie sont saisis seuls, sans parent (Antoine, 04/12), ce n'est pas une anomalie.
 * Les lignes de même nom (acronyme ou titre complet) qui n'ont pas de parent forment UN groupe : c'est un seul projet, il se règle d'un geste (« deux prolongations » = un projet initial pour les deux).
 *
 * Deux gestes, tous deux écrits tout de suite par la page d'import (lot du journal, annulable) :
 *  - « Rattacher à … » : une ligne existante devient le parent de chaque ligne du groupe (la ligne initiale de même nom si elle existe, sinon un projet cherché dans la liste) ;
 *  - « Créer le projet initial » : une ligne `Type_projet = Projet` est créée avec le titre complet, l'acronyme et le programme des prolongations, puis devient leur parent. Le reste de sa fiche (porteur, budget…) se
 *    complète ensuite ; rien d'autre n'est inventé.
 * Le type (réattribution ou prolongation) n'est jamais modifié ici. Une boucle (un parent qui descend de la ligne) est refusée.
 */
(function (global) {
  'use strict';

  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const NOTE = 'Projet initial créé depuis le contrôle de gestion (prolongation, réattribution ou arrêt sans parent) : à compléter (porteur, instance, budget…).';
  const PT = () => global.CoreProjectType;
  const text = value => (value == null ? '' : String(value));
  const idOf = value => {
    const n = Array.isArray(value) ? Number(value[value.length - 1]) : (value && typeof value === 'object' ? Number(value.id) : Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const nameOf = row => (global.CoreUtils && global.CoreUtils.projectName ? global.CoreUtils.projectName(row) : '') || text(row && row.Acronyme) || text(row && row.Projet) || `Projet #${row && row.id}`;
  const typeKey = row => text(row && row.Type_projet).trim().toLowerCase();
  const needsParent = row => !!row && !!PT() && PT().needsParent(row.Type_projet); // prolongation, réattribution, arrêt : CoreProjectType.NEEDS_PARENT
  const rowsOf = pool => (Array.isArray(pool) ? pool : []).filter(row => row && Number(row.id) > 0);

  // Le parent d'une ligne : 'ok' (une autre ligne qui existe), 'none' (vide), 'self' (elle-même), 'missing' (la ligne visée n'existe plus).
  function parentState(row, byId) {
    const pid = idOf(row[PARENT]);
    if (!pid) return 'none';
    if (pid === Number(row.id)) return 'self';
    return byId.has(pid) ? 'ok' : 'missing';
  }
  const byIdOf = rows => new Map(rows.map(row => [Number(row.id), row]));

  // Les lignes qui descendent de `id` (ses filles, leurs filles…) : jamais un parent possible pour elle (boucle). Les chaînes qui bouclent s'arrêtent d'elles-mêmes.
  function descendantsOf(id, rows) {
    const kids = new Map();
    rows.forEach(row => { const pid = idOf(row[PARENT]); if (pid && pid !== Number(row.id)) { if (!kids.has(pid)) kids.set(pid, []); kids.get(pid).push(Number(row.id)); } });
    const seen = new Set(), queue = (kids.get(Number(id)) || []).slice();
    while (queue.length) { const next = queue.shift(); if (seen.has(next)) continue; seen.add(next); (kids.get(next) || []).forEach(kid => queue.push(kid)); }
    return seen;
  }

  // Toutes les anomalies : une entrée par ligne sans parent.
  // { id, name, title, typeKey, typeLabel, state, group (ids des lignes sans parent de ce nom, la sienne comprise), initials ([{ id, name, tag }] : lignes de même nom qui ne sont ni prolongation, ni
  //   réattribution, ni arrêt, donc la ligne initiale probable), programmeId }
  function orphans(pool) {
    const rows = rowsOf(pool), byId = byIdOf(rows);
    const flagged = rows.filter(row => needsParent(row) && parentState(row, byId) !== 'ok');
    if (!flagged.length) return [];
    const flaggedIds = new Set(flagged.map(row => Number(row.id)));
    return flagged.map(row => {
      const id = Number(row.id), same = PT().homonyms(row, rows);
      const down = descendantsOf(id, rows);
      const group = [id].concat(same.filter(other => flaggedIds.has(Number(other.id))).map(other => Number(other.id))).sort((a, b) => a - b);
      const initials = same.filter(other => !PT().needsParent(other.Type_projet) && !down.has(Number(other.id)) && Number(other.id) !== id)
        .map(other => ({ id: Number(other.id), name: nameOf(other), tag: PT().tagOf(other, rows) })).sort((a, b) => a.id - b.id);
      return { id, name: nameOf(row), title: text(row.Projet), typeKey: typeKey(row), typeLabel: PT().label(row.Type_projet) || 'Prolongation', state: parentState(row, byId), group, initials, programmeId: idOf(row.Programme) };
    });
  }
  const orphanIds = pool => new Set(orphans(pool).map(item => item.id));

  // Les projets auxquels on peut rattacher ces lignes : tous, sauf elles-mêmes et leurs descendantes (boucle). Les lignes de même nom d'abord (la ligne initiale), puis l'ordre alphabétique des acronymes.
  // { id, name, tag, programme, same }
  function candidates(pool, ids, options) {
    const rows = rowsOf(pool), targets = new Set((ids || []).map(Number));
    const banned = new Set(targets);
    targets.forEach(id => descendantsOf(id, rows).forEach(down => banned.add(down)));
    const first = rows.find(row => targets.has(Number(row.id)));
    const same = new Set(first ? PT().homonyms(first, rows).map(other => Number(other.id)) : []);
    const label = options && typeof options.programmeLabel === 'function' ? options.programmeLabel : () => '';
    return rows.filter(row => !banned.has(Number(row.id)))
      .map(row => ({ id: Number(row.id), name: nameOf(row), tag: PT().tagOf(row, rows), programme: label(row), same: same.has(Number(row.id)), row }))
      .sort((a, b) => (a.same === b.same ? 0 : (a.same ? -1 : 1)) || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }) || a.id - b.id);
  }

  // Le plan d'écriture. `spec` : { ids, parentId } pour rattacher, { ids, create: true } pour créer le projet initial. `writable(table, fields)` rend les colonnes que le widget peut écrire
  // (jamais une formule ni une colonne absente). Rend { phase1, phase2, count, label, parentName, created } ou { error, cannotWrite?, nothing? } avec la raison exacte.
  function plan(pool, spec, writable) {
    const rows = rowsOf(pool), byId = byIdOf(rows), keep = fields => (typeof writable === 'function' ? writable('Projets', fields) : fields);
    const targets = Array.from(new Set(((spec && spec.ids) || []).map(Number))).map(id => byId.get(id)).filter(row => row && needsParent(row) && parentState(row, byId) !== 'ok');
    if (!targets.length) return { error: 'Ces lignes ont déjà un projet parent : rien à rattacher.', nothing: true };
    targets.sort((a, b) => Number(a.id) - Number(b.id));
    if (!(PARENT in keep({ [PARENT]: 1 }))) return { error: 'la colonne « Projet parent » de Projets n\'est pas modifiable par le widget (formule ou absente)', cannotWrite: true };
    const names = targets.map(nameOf), shown = names[0];
    const update = (row, value, parentName) => ({ table: 'Projets', kind: 'update', id: Number(row.id), fields: { [PARENT]: value }, before: { [PARENT]: idOf(row[PARENT]) }, label: `Projet parent de « ${nameOf(row)} » : « ${parentName} »` });
    if (spec && spec.create) {
      const model = targets[0], title = text(model.Projet).trim() || text(model.Acronyme).trim();
      if (!title) return { error: 'Ces lignes n\'ont ni titre complet ni acronyme : le projet initial ne peut pas être nommé.' };
      const acronyme = text(model.Acronyme).trim() || title, programme = idOf(model.Programme);
      const raw = { Projet: title, Acronyme: acronyme, Type_projet: 'Projet', Ligne_OPE: ['L'], comentaire_general_Suivi_projet: NOTE, remplissage_automatique_Notifications: 0 };
      if (programme) raw.Programme = programme;
      const fields = keep(raw);
      if (!('Projet' in fields)) return { error: 'la colonne « Titre complet » de Projets n\'est pas modifiable par le widget (formule ou absente)', cannotWrite: true };
      const tmp = `projet:initial:${targets.map(row => row.id).join('-')}`;
      return {
        phase1: [{ table: 'Projets', kind: 'add', tmp, fields, label: `Projet initial « ${acronyme} » créé (prolongation sans parent)` }],
        phase2: targets.map(row => update(row, { tmp }, acronyme)), count: targets.length, label: shown, parentName: acronyme, created: true
      };
    }
    const parent = byId.get(Number(spec && spec.parentId));
    if (!parent) return { error: 'Le projet choisi n\'existe plus dans Grist : relance la comparaison.' };
    const banned = new Set(targets.map(row => Number(row.id)));
    targets.forEach(row => descendantsOf(row.id, rows).forEach(down => banned.add(down)));
    if (banned.has(Number(parent.id))) return { error: `« ${nameOf(parent)} » ne peut pas être le parent : elle descend de ${targets.length > 1 ? 'ces lignes' : `« ${shown} »`} (le lien ferait une boucle).` };
    return { phase1: [], phase2: targets.map(row => update(row, Number(parent.id), nameOf(parent))), count: targets.length, label: shown, parentName: nameOf(parent), created: false };
  }

  // Les phrases dites à l'écran : le constat, une seule fois.
  // « bare » : la page qui a déjà écrit « Sans projet parent » devant (ligne de détail du Montants) ne le redit pas, seul le type reste en gras.
  function note(item, bare) {
    const many = item.group.length > 1, kind = item.typeLabel;
    const lead = bare ? `<b>${esc(kind)}</b>` : `<b>${esc(kind)} sans projet parent</b>`;
    if (item.initials.length) return `${lead} : « ${esc(item.initials[0].name)} » existe dans Grist, mais ${many ? 'ces lignes n\'y sont' : 'cette ligne n\'y est'} pas rattachée${many ? 's' : ''}.`;
    return `${lead} : ${many ? `${item.group.length} lignes portent ce nom, aucune ligne initiale n'existe` : 'aucun projet parent n\'est renseigné, ni créé'}.`;
  }
  const esc = value => (global.CoreUtils && global.CoreUtils.escapeHtml ? global.CoreUtils.escapeHtml(value) : text(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));

  global.ParentCheck = { PARENT, NOTE, orphans, orphanIds, candidates, plan, descendantsOf, parentState, needsParent, note };
})(window);
