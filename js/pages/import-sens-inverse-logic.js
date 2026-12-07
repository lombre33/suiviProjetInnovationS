/**
 * Review dans les deux sens (04/12/2026) — règles pures (aucun accès au DOM ni à Grist).
 *
 * Antoine (04/12/2026) : « pour l'histoire des OPE en trop, il faut que l'outil de review traite ça. Il doit gérer les deux sens : comparer projet de l'export → projet dans Grist, mais aussi dans l'autre
 * sens, pour vérifier que les éléments dans Grist soient bons. Le projet avec les 4 OPE qui ne doit pas les avoir devrait être dans « À régler ». »
 *
 * Le tableau de la review part de l'export : un projet de Grist que l'export ne cite pas (« Programmation 2027 - formation innovation », qui n'a pas d'export à lui) n'y avait aucune ligne, donc
 * jamais « À régler », même chargé d'OPE que l'export attribue à d'autres projets. `extras` fait le chemin inverse : pour chaque projet de Grist, ses lignes OPE que l'export donne à un autre projet.
 *
 * Une OPE de Grist est « en trop » dans un projet quand l'export la cite et qu'AUCUN des projets d'export qui la citent n'est « le sien » :
 *  - est « le sien » un projet d'export dont le nom ressemble à ce projet de Grist (même seuil que le rapprochement), que l'import relie à lui et dont l'écart de nom est réglé (la personne a dit
 *    « c'est le même projet »), ou qui est de sa famille (projet parent, rattachements) ;
 *  - les OPE partagées (OPE RH, partagées par plusieurs projets de l'export) ne sont jamais « en trop ».
 * Pour ne pas doubler un simple écart de nom (déjà « À régler » sur la ligne de l'export), l'OPE n'est signalée que s'il y a une raison de croire qu'elle est mal rangée :
 *  - ce projet de Grist porte des OPE de DEUX projets d'export ou plus qui ne sont pas les siens (un projet de Grist ne peut être qu'un dossier) ; ou
 *  - le projet d'export qui la cite ressemble à un AUTRE projet de Grist (c'est lui qui devrait la porter).
 * Chaque OPE signalée attend un choix de la personne (« Retirer de ce projet » ou « Elle est bien ici ») : le projet reste « À régler » tant qu'un choix manque ; rien n'est écrit sans « Écrire ».
 * Le retrait s'écrit comme tout déplacement d'OPE (une mise à jour par projet, valeur d'avant gardée, annulable avec le lot) ; une OPE retirée n'est plus un conflit pour le projet d'export qui la cite.
 */
(function (global) {
  'use strict';

  // Clé du brouillon (Map `edits` de la page : annuler / rétablir et brouillon enregistré la prennent déjà en charge) : 'remove' | 'keep'.
  const dropKey = (projectId, ligneId) => `gv|${projectId}|${ligneId}`;
  const text = value => (value == null ? '' : String(value).trim());
  const unique = list => Array.from(new Set(list));

  // projets de Grist -> leurs lignes OPE « en trop ».
  //  ctx, rows (lignes du tableau), edits : comme pour le tableau ; h : { normalize, nameScore, MIN_SIMILARITY, isSharedOpe, opeKey }.
  // Rend { projects: [{ id, label, name, typeTag, lines: [{ ligneId, ope, rank, column, exportNames, exportKeys, nearProject, decision, blocked }], pending, removals }],
  //        pending (projets avec au moins une OPE sans choix), pendingLines, lines, removals }.
  function extras(ctx, rows, edits, h) {
    const empty = { projects: [], pending: 0, pendingLines: 0, lines: 0, removals: 0 };
    if (!ctx || !rows || !rows.length || !ctx.projects || !ctx.slotsByProject) return empty;
    const citedBy = new Map(); // clé du N° OPE -> [{ row, ope }]
    rows.forEach(row => (row.entry.opes || []).forEach(ope => { if (!citedBy.has(ope.key)) citedBy.set(ope.key, []); citedBy.get(ope.key).push({ row, ope }); }));
    const projectById = ctx.projectById;
    const parentOf = id => { const p = ctx.projects.find(item => item.id === id); return p ? p.parentId || 0 : 0; };
    const related = (project, otherId) => project.id === otherId || project.parentId === otherId || parentOf(otherId) === project.id;
    const nameFits = (row, project) => h.nameScore(h.normalize(row.entry.name), project).score >= h.MIN_SIMILARITY;
    // L'export lui donne-t-il ce projet pour sien ?
    const isOwn = (row, project) => {
      if (nameFits(row, project)) return true;
      if (row.target && related(project, row.target.id) && (row.target.id !== project.id || (row.cells.name && row.cells.name.state !== 'conf' && row.cells.name.state !== 'bad'))) return true;
      if (row.rattach && (row.rattach.chiefId === project.id || (row.rattach.lines || []).some(line => line.id === project.id && line.role !== 'elsewhere'))) return true;
      return false;
    };
    // Un AUTRE projet de Grist que l'export désigne par son nom pour cette ligne de l'export (nom proche, ou plus proche que celui-ci).
    const nearOther = (row, project) => {
      let best = null;
      ctx.projects.forEach(other => {
        if (other.id === project.id || related(project, other.id) || related(other, project.id)) return;
        const s = h.nameScore(h.normalize(row.entry.name), other).score;
        if (s >= h.MIN_SIMILARITY && (!best || s > best.score)) best = { id: other.id, label: other.label, score: s };
      });
      return best;
    };
    // Choix posés ailleurs que dans cette section (Contrôle de gestion, 07/12/2026 : « Retirer de ce projet » sur une OPE en trop que la review ne propose pas) : une OPE du projet dont la clé de
    // brouillon porte un choix est suivie comme les autres, même sans indice (OPE citée par aucun dossier de l'export, ou par un seul, sans projet voisin).
    const forced = new Map(); // id du projet → Set des lignes OPE choisies
    edits.forEach((value, key) => {
      const hit = /^gv\|(\d+)\|(\d+)$/.exec(String(key));
      if (!hit || (value !== 'remove' && value !== 'keep')) return;
      if (!forced.has(Number(hit[1]))) forced.set(Number(hit[1]), new Set());
      forced.get(Number(hit[1])).add(Number(hit[2]));
    });
    const projects = [];
    ctx.projects.forEach(project => {
      const slots = ctx.slotsByProject.get(project.id) || [], candidates = [];
      slots.forEach(slot => slot.ids.forEach(ligneId => {
        const ligne = ctx.ligneById.get(ligneId), key = ligne ? h.opeKey(ligne.N_OPE) : '';
        const cited = key ? citedBy.get(key) : null;
        if (!cited || !cited.length || cited.some(({ ope }) => h.isSharedOpe(ope, ctx))) return;
        if (cited.some(({ row }) => isOwn(row, project))) return;
        candidates.push({ ligne, ligneId, key, slot, cited });
      }));
      const foreignEntries = unique(candidates.flatMap(item => item.cited.map(({ row }) => row.key)));
      const mine = forced.get(project.id) || new Set();
      const lineOf = (item, near) => {
        const decision = edits.get(dropKey(project.id, item.ligneId));
        return {
          ligneId: item.ligneId, ope: text(item.ligne.N_OPE), type: text(item.ligne.Type_ligne_OPE), rank: item.slot.rank, column: item.slot.column,
          exportNames: unique((item.cited || []).map(({ row }) => row.entry.name)), exportKeys: unique((item.cited || []).map(({ row }) => row.key)),
          nearProject: near ? near.label : '', decision: decision === 'remove' || decision === 'keep' ? decision : null,
          blocked: ctx.isFormula && ctx.isFormula('Projets', item.slot.column) ? 'colonne en formule' : ''
        };
      };
      const lines = candidates.map(item => {
        const near = item.cited.map(({ row }) => nearOther(row, project)).find(Boolean) || null;
        return { item, near };
      }).filter(({ near, item }) => foreignEntries.length >= 2 || near || mine.has(item.ligneId)).map(({ item, near }) => lineOf(item, near));
      // Les OPE choisies à la main qui n'étaient pas des candidates (jamais citées par l'export, ou citées par un dossier du projet lui-même).
      if (mine.size) slots.forEach(slot => slot.ids.forEach(ligneId => {
        if (!mine.has(ligneId) || lines.some(line => line.ligneId === ligneId)) return;
        const ligne = ctx.ligneById.get(ligneId), key = ligne ? h.opeKey(ligne.N_OPE) : '';
        if (!ligne) return;
        lines.push(lineOf({ ligne, ligneId, key, slot, cited: citedBy.get(key) || [] }, null));
      }));
      if (!lines.length) return;
      const pending = lines.filter(line => !line.decision && !line.blocked).length, removals = lines.filter(line => line.decision === 'remove' && !line.blocked).length;
      const p = projectById.get(project.id) || {};
      projects.push({ id: project.id, label: project.label, name: project.name, typeTag: project.typeTag || '', programme: p.Programme, programmeLabel: project.programme || '', lines, pending, removals });
    });
    projects.sort((a, b) => b.pending - a.pending || a.label.localeCompare(b.label, 'fr'));
    return {
      projects, pending: projects.filter(item => item.pending).length, pendingLines: projects.reduce((sum, item) => sum + item.pending, 0),
      lines: projects.reduce((sum, item) => sum + item.lines.length, 0), removals: projects.reduce((sum, item) => sum + item.removals, 0)
    };
  }

  // Les retraits décidés, prêts pour le plan d'écriture : [{ ownerId, ligneId }].
  function removals(info) {
    return info ? info.projects.flatMap(project => project.lines.filter(line => line.decision === 'remove' && !line.blocked).map(line => ({ ownerId: project.id, ligneId: line.ligneId }))) : [];
  }

  global.ImportSensInverse = { dropKey, extras, removals };
})(window);
