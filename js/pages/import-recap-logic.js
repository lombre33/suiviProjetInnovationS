/**
 * Récap de ce qui sera écrit (07/12/2026) — règles pures (aucun accès au DOM ni à Grist).
 *
 * Antoine (07/12/2026), devant la fenêtre « Écrire dans Grist » : « j'aime bien les cartes pour le récap, mais au clic sur une carte ou sur les détails il faut que ce soit plus clair, en mode tableau
 * récap : quels projets (parents ?), OPE, programme, etc. Un petit récap clair de ce qui est ajouté / modifié. »
 *
 * Le récap se déduit du PLAN d'écriture (`table.plan` : les opérations exactement telles qu'elles partiront) et du tableau de contrôle (noms des projets, parents, programmes) : ce qu'il montre
 * est donc ce qui sera écrit, rien d'autre. Deux vues :
 *  - `overview` : un tableau PAR PROJET (projet, parent, programme, ce qui change sur le projet, ses OPE, instance et autres écritures) ;
 *  - `sections` : un tableau par tuile de la fenêtre (projets créés, projets complétés, lignes OPE créées / complétées, montants, bailleurs, instances…), avec l'avant et l'après de chaque valeur.
 * Une cellule est une chaîne, ou `{ t, sub, tone, title }` (`tone` : add = créé, mod = modifié, del = retiré).
 */
(function (global) {
  'use strict';

  const L = () => global.ImportHistoriqueLogic;
  const text = value => (value == null ? '' : String(value).trim());
  const unique = list => Array.from(new Set(list));
  const MAX_ROWS = 400;
  const DASH = '—';

  const PROJECT_LABELS = {
    Projet: 'Titre complet', Acronyme: 'Acronyme', Programme: 'Programme', Date_debut_Projet: 'Début opérationnel', Date_de_fin_Projet: 'Fin opérationnelle', Statut_operationnel_projet: 'Statut', Type_projet: 'Type',
    comentaire_general_Suivi_projet: 'Commentaire général'
  };
  const HIDDEN_PROJECT = new Set(['remplissage_automatique_Notifications']);
  const OPE_COLUMN = /^Ligne_OPE(?:_(\d+))?$/;
  const OPE_COMMENT = /^Commentaire_ligne_OPE(?:_(\d+))?$/;
  const SHOWN_AMOUNTS = ['Montant_attribue', 'Consomme_AE', 'totalCPConsomme', 'Disponible_AE', 'Disponible_CP'];

  // Valeurs d'une liste de références : [id | { tmp }], sans le « L » du début.
  const refItems = value => (Array.isArray(value) ? value.filter(item => (typeof item === 'number' && item) || (item && typeof item === 'object' && item.tmp) || (typeof item === 'string' && item !== 'L' && item !== '' && !Number.isNaN(Number(item)))).map(item => (typeof item === 'string' ? Number(item) : item)) : (Number(value) ? [Number(value)] : []));
  const refKey = item => (item && typeof item === 'object' ? 'tmp:' + item.tmp : String(item));
  const dateOf = value => { const iso = L().isoOfUnix(value); return iso ? iso.split('-').reverse().join('/') : DASH; };
  const shortText = (value, max = 70) => { const s = text(value).replace(/\s+/g, ' '); return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s; };

  function build(table) {
    const empty = { overview: { columns: [], rows: [] }, sections: {}, order: [], changes: new Map() };
    if (!table || !table.plan || !table.ctx) return empty;
    const ctx = table.ctx, plan = table.plan, rows = table.rows || [];
    const ops = [].concat(plan.phase0 || [], plan.phase1 || [], plan.phaseD || [], plan.phase2 || []);
    const rowByKey = new Map(rows.map(row => [row.key, row]));
    const addByTmp = new Map(ops.filter(op => op.kind === 'add' && op.tmp).map(op => [op.tmp, op]));

    // --- Noms lisibles ----------------------------------------------------------------------------------------------------------------------------------
    const projectName = id => { const p = ctx.projects.find(item => item.id === Number(id)); return p ? (p.name || p.label) : '#' + id; };
    const projectTag = id => { const p = ctx.projects.find(item => item.id === Number(id)); return p ? p.typeTag || '' : ''; };
    // Un projet cité dans un tableau SANS colonne « Programme » : son programme suit son nom (07/12/2026, Antoine : « indiquer en plus des projets leur programme à chaque fois que l'on mentionne un projet »).
    const projectSub = id => { const p = ctx.projects.find(item => item.id === Number(id)); return p ? [p.programme, p.typeTag].filter(Boolean).join(' · ') : ''; };
    const refProject = ref => (ref && typeof ref === 'object' ? (addByTmp.get(ref.tmp) ? text(addByTmp.get(ref.tmp).fields.Projet) : DASH) : (Number(ref) ? projectName(ref) : DASH));
    const programmeName = id => { const p = ctx.programmeById.get(Number(id)); return Number(id) ? (p ? p.label : '#' + id) : DASH; };
    const structureName = id => { const s = ctx.structureById.get(Number(id)); return Number(id) ? (s ? s.label : '#' + id) : DASH; };
    // Type de la ligne OPE (RH / Projet / Reversement) pour l'icône à gauche du N° OPE (js/core/ope-type.js) ; '' quand la ligne n'existe pas encore dans Grist ou n'a pas de type.
    const typeOfLigne = ref => { const ligne = typeof ref === 'number' || typeof ref === 'string' ? ctx.ligneById.get(Number(ref)) : null; return ligne ? text(ligne.Type_ligne_OPE) : ''; };
    const opeName = ref => {
      if (ref && typeof ref === 'object') { const add = addByTmp.get(ref.tmp); return add ? text(add.fields.N_OPE) || DASH : DASH; }
      const ligne = ctx.ligneById.get(Number(ref));
      return ligne ? text(ligne.N_OPE) || '#' + ref : '#' + ref;
    };
    const seanceName = ref => {
      if (ref && typeof ref === 'object') { const add = addByTmp.get(ref.tmp); return add ? add.label : DASH; }
      if (!Number(ref)) return DASH;
      const s = ctx.instance && ctx.instance.seanceById ? ctx.instance.seanceById.get(Number(ref)) : null;
      return s ? s.label : '#' + ref;
    };
    // N° de décision (14/12/2026) : la décision de la table des décisions d'instances (son n° d'UB Invest), existante ou créée par ce plan.
    const decisionName = ref => {
      if (ref && typeof ref === 'object') { const add = addByTmp.get(ref.tmp); return add ? text(add.fields[L().DECISION_NUMBERS]) || DASH : DASH; }
      if (!Number(ref)) return DASH;
      const d = ctx.instance && ctx.instance.decisions && ctx.instance.decisions.byId ? ctx.instance.decisions.byId.get(Number(ref)) : null;
      return d ? d.text || 'décision n° ' + d.id + ' sans numéro' : '#' + ref;
    };
    const bailleurNames = value => refItems(value).map(id => { if (id && typeof id === 'object') { const add = addByTmp.get(id.tmp); return add ? text(add.fields[ctx.grands && ctx.grands.nameColumn ? ctx.grands.nameColumn : 'Nom']) || DASH : DASH; } const gp = ctx.grands && ctx.grands.byId ? ctx.grands.byId.get(Number(id)) : null; return gp ? gp.name : '#' + id; });
    // Les colonnes qui montrent le nom d'un projet disent lequel (point 20, 07/12/2026) : « Titre complet », jamais « Projet » ni « Nom ».
    const NAME = L().NAME_LABEL, PARENT = 'Parent (' + NAME.toLowerCase() + ')';
    const rowName = key => { const row = rowByKey.get(key); return row ? row.entry.name : DASH; };
    // Le projet d'une ligne OPE, avec son programme (celui de Grist, sinon celui de l'export pour un projet à créer).
    const rowCell = key => { const row = rowByKey.get(key), programme = row ? text(row.target ? row.target.programme : row.entry.programme) : ''; return row ? cellOf(row.entry.name, { sub: programme }) : DASH; };
    const typeLabel = value => (L().typeTag(value) || (text(value) ? text(value) : 'Projet'));
    const amountLabel = id => { const col = L().AMOUNT_COLUMNS.find(item => item.id === id); return col ? col.label : id; };
    const TEXT_IDS = new Set(L().TEXT_COLUMNS.map(col => col.id));
    const textLabel = id => { const col = L().TEXT_COLUMNS.find(item => item.id === id); return col ? col.label : id; };

    // Une valeur de colonne de Projets / Lignes_OPE, lisible.
    const show = (tableName, col, value) => {
      if (tableName === 'Projets') {
        if (col === 'Programme') return programmeName(value);
        if (col === 'Date_debut_Projet' || col === 'Date_de_fin_Projet') return dateOf(value);
        if (col === L().PARENT_COLUMN) return Number(value) || (value && value.tmp) ? refProject(value) : DASH;
        if (col === L().SEANCE_COLUMN) return Number(value) || (value && value.tmp) ? seanceName(value) : DASH;
        if (col === L().DECISION_COLUMN) return Number(value) || (value && value.tmp) ? decisionName(value) : DASH;
        if (col === 'Type_projet') return typeLabel(value);
        if (TEXT_IDS.has(col)) return shortText(value) || DASH;
        return text(value) || DASH;
      }
      if (col === 'installe_chez' || col === L().REVERSE_COLUMN) return structureName(value);
      if (col === L().BAILLEUR_COLUMN) return bailleurNames(value).join(', ') || DASH;
      if (col === 'Date_fin_OPE' || col === 'Date_ouverture_OPE') return dateOf(value);
      if (SHOWN_AMOUNTS.includes(col) || /^Attribue_\d{4}$/.test(col)) return value == null || value === '' ? DASH : (Math.round(Number(value) * 100) / 100).toLocaleString('fr-FR') + ' €';
      return text(value) || DASH;
    };
    const fieldLabel = (tableName, col) => {
      if (tableName === 'Projets') {
        const m = OPE_COLUMN.exec(col); if (m) return 'OPE ' + (m[1] || 1);
        const c = OPE_COMMENT.exec(col); if (c) return 'Commentaire OPE ' + (c[1] || 1);
        if (col === L().PARENT_COLUMN) return 'Projet parent';
        if (col === L().SEANCE_COLUMN) return 'Instance rattachée';
        if (col === L().DECISION_COLUMN) return 'N° décision';
        if (TEXT_IDS.has(col)) return textLabel(col);
        return PROJECT_LABELS[col] || col;
      }
      if (col === 'installe_chez') return 'Installé chez';
      if (col === L().REVERSE_COLUMN) return 'Reversé à';
      if (col === L().BAILLEUR_COLUMN) return 'Bailleur';
      if (col === 'Date_fin_OPE') return 'Fin OPE';
      if (col === 'Date_ouverture_OPE') return 'Ouverture OPE';
      return amountLabel(col);
    };
    const sameShown = (a, b) => text(a) === text(b);
    const cellOf = (t, extra) => Object.assign({ t }, extra || {});

    // --- Les opérations, rangées par nature --------------------------------------------------------------------------------------------------------------
    const projectAdds = ops.filter(op => op.table === 'Projets' && op.kind === 'add');
    const projectUpdates = ops.filter(op => op.table === 'Projets' && op.kind === 'update');
    const opeAdds = ops.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add');
    const opeUpdates = ops.filter(op => op.table === 'Lignes_OPE' && op.kind === 'update');
    const targetIdOf = key => { const row = rowByKey.get(key); return row && row.target ? Number(row.target.id) : 0; };
    const projectCell = (name, id, extra) => cellOf(text(name) || DASH, Object.assign({ sub: id ? projectSub(id) : '' }, extra || {}));

    // Les changements champ par champ d'une mise à jour de Projets : { col, before, after, added[], removed[] } (les listes d'OPE sont comparées en ajoutées / retirées).
    function projectChanges(op) {
      const out = [];
      Object.keys(op.fields).forEach(col => {
        if (HIDDEN_PROJECT.has(col)) return;
        const after = op.fields[col], before = op.before ? op.before[col] : undefined;
        if (OPE_COLUMN.test(col)) {
          const was = refItems(before).map(refKey), now = refItems(after);
          const nowKeys = now.map(refKey);
          out.push({ col, ope: true, added: now.filter(item => !was.includes(refKey(item))), removed: refItems(before).filter(item => !nowKeys.includes(refKey(item))) });
        } else out.push({ col, before, after });
      });
      return out;
    }
    const changeSection = op => {
      const mainId = op.entry ? targetIdOf(op.entry) : 0;
      return (col, ch) => {
        if (ch && ch.ope) return 'projetsLies';
        if (col === L().SEANCE_COLUMN) return 'instances';
        if (col === L().DECISION_COLUMN) return 'decisions';
        if (col === L().PARENT_COLUMN) return 'rattaches';
        if (TEXT_IDS.has(col)) return 'textes';
        if (col === 'Type_projet' && (!mainId || Number(op.id) !== mainId)) return 'types';
        return 'projetsLies';
      };
    };

    const sections = {}, order = [];
    const section = (id, title, columns, intro) => { sections[id] = { id, title, columns, rows: [], intro: intro || '', total: 0 }; order.push(id); return sections[id]; };
    const push = (sec, cells) => { sec.total++; if (sec.rows.length < MAX_ROWS) sec.rows.push(cells); };
    // Une ligne par SUJET (point 17, 07/12/2026 : « la tuile annonce 1, le tableau dit 0 ») : un projet complété qui change trois champs reste UNE ligne de « Projets complétés » (le projet une seule fois, ses
    // champs en dessous : `rest`), pour que le nombre de la tuile soit toujours le nombre de lignes du tableau.
    const grouped = sec => {
      const byKey = new Map();
      return {
        add(key, subject, line) { if (!byKey.has(key)) byKey.set(key, { subject, lines: [] }); byKey.get(key).lines.push(line); },
        flush() { byKey.forEach(item => push(sec, { cells: [item.subject].concat(item.lines[0]), rest: item.lines.slice(1) })); }
      };
    };

    // Projets créés ----------------------------------------------------------------------------------------------------------------------------------------
    const secCreated = section('projetsCrees', 'Projets créés', [NAME, PARENT, 'Type', 'Programme', 'OPE', 'Instance'], 'Les nouveaux projets : leur parent, leur programme, les OPE rangées dedans et leur instance (son début).');
    projectAdds.forEach(op => {
      const f = op.fields, opeList = [];
      Object.keys(f).filter(col => OPE_COLUMN.test(col)).sort().forEach(col => refItems(f[col]).forEach(ref => opeList.push(opeName(ref))));
      push(secCreated, [projectCell(f.Projet, 0, { tone: 'add' }), f[L().PARENT_COLUMN] ? refProject(f[L().PARENT_COLUMN]) : DASH, f.Type_projet ? typeLabel(f.Type_projet) : DASH, show('Projets', 'Programme', f.Programme),
        opeList.length ? opeList.join(', ') : DASH, f[L().SEANCE_COLUMN] ? seanceName(f[L().SEANCE_COLUMN]) : DASH]);
    });

    // Projets complétés / OPE retirées / instances / rattachements / types / textes (champ par champ : avant -> après) --------------------------------------------
    const secFilled = section('projetsLies', 'Projets complétés', [NAME, 'Champ', 'Avant', 'Après'], 'Pour chaque projet de Grist modifié : ce qui change, avec la valeur d\'avant.');
    const secInst = section('instances', 'Instances rattachées', [NAME, 'Avant', 'Après'], 'L\'instance (séance) rattachée au projet.');
    const secDecision = section('decisions', 'Décisions rattachées', [NAME, 'Avant', 'Après'], 'Le n° de décision d\'UB Invest : la décision d\'instance de Grist à laquelle le projet est relié.');
    const secAttach = section('rattaches', 'Lignes rattachées à leur projet', [NAME + ' (ligne de Grist)', 'Avant', 'Rattachée à (' + NAME.toLowerCase() + ')'], 'Le « Projet parent » posé sur la ligne de Grist.');
    const secTypes = section('types', 'Types de ligne écrits', [NAME + ' (ligne de Grist)', 'Avant', 'Après'], 'Le type de la ligne (réattribution, prolongation…).');
    const secTexts = section('textes', 'Textes UB Invest', [NAME, 'Champ', 'Avant', 'Après'], 'La description et le commentaire de la partie finance, tels qu\'UB Invest les donne.');
    const secRemoved = section('retirees', 'OPE retirées d\'un projet de Grist', [NAME + ' (Grist)', 'OPE retirée', 'Rang'], 'Les OPE déplacées : retirées du projet de Grist où elles étaient rangées (la ligne OPE n\'est pas supprimée).');
    const filledRows = grouped(secFilled), textRows = grouped(secTexts);
    projectAdds.forEach(op => {
      if (op.fields[L().SEANCE_COLUMN]) push(secInst, [projectCell(op.fields.Projet, 0, { tone: 'add' }), cellOf('nouveau projet'), cellOf(seanceName(op.fields[L().SEANCE_COLUMN]), { tone: 'add' })]);
      if (op.fields[L().DECISION_COLUMN]) push(secDecision, [projectCell(op.fields.Projet, 0, { tone: 'add' }), cellOf('nouveau projet'), cellOf(decisionName(op.fields[L().DECISION_COLUMN]), { tone: 'add' })]);
      Object.keys(op.fields).filter(col => TEXT_IDS.has(col)).forEach(col => textRows.add('add:' + (op.tmp || op.fields.Projet), projectCell(op.fields.Projet, 0, { tone: 'add' }), [textLabel(col), cellOf(DASH), cellOf(shortText(op.fields[col]) || DASH, { tone: 'add', title: text(op.fields[col]) })]));
    });
    projectUpdates.forEach(op => {
      const name = projectName(op.id), tag = projectSub(op.id), pick = changeSection(op);
      const nameCell = (tone) => cellOf(name, { sub: tag, tone });
      projectChanges(op).forEach(ch => {
        const sec = pick(ch.col, ch);
        if (ch.ope) {
          const rank = (OPE_COLUMN.exec(ch.col)[1] || 1);
          ch.removed.forEach(ref => push(secRemoved, [nameCell(''), cellOf(opeName(ref), { tone: 'del', ope: true, type: typeOfLigne(ref) }), 'OPE ' + rank]));
          if (ch.added.length) filledRows.add(op.id, nameCell('mod'), ['OPE ' + rank, DASH, cellOf('+ ' + ch.added.map(opeName).join(', '), { tone: 'add' })]);
          return;
        }
        const was = show('Projets', ch.col, ch.before), now = show('Projets', ch.col, ch.after);
        if (sec === 'instances') push(secInst, [nameCell('mod'), was, cellOf(now, { tone: 'add' })]);
        else if (sec === 'decisions') push(secDecision, [nameCell('mod'), was, cellOf(now, { tone: 'add' })]);
        else if (sec === 'rattaches') push(secAttach, [nameCell('mod'), was, cellOf(now, { tone: 'add' })]);
        else if (sec === 'types') push(secTypes, [nameCell('mod'), cellOf(was), cellOf(now, { tone: 'add' })]);
        else if (sec === 'textes') textRows.add(op.id, nameCell('mod'), [fieldLabel('Projets', ch.col), cellOf(was, { title: text(ch.before) }), cellOf(now, { tone: 'add', title: text(ch.after) })]);
        else if (!sameShown(was, now)) filledRows.add(op.id, nameCell('mod'), [fieldLabel('Projets', ch.col), was, cellOf(now, { tone: 'add', title: ch.col.startsWith('Commentaire') || ch.col === 'comentaire_general_Suivi_projet' ? text(ch.after) : '' })]);
      });
    });
    filledRows.flush(); textRows.flush();

    // Lignes OPE ---------------------------------------------------------------------------------------------------------------------------------------------
    const secOpeNew = section('opesCreees', 'Lignes OPE créées', ['N° OPE', NAME, 'Structure', 'Bailleur', 'Attribué'], 'Les nouvelles lignes OPE, avec le projet qui les porte.');
    const secOpeFill = section('opesCompletees', 'Lignes OPE complétées', ['N° OPE', NAME, 'Structure (installé chez)'], 'Les lignes OPE qui existaient déjà et reçoivent leur structure ou leur N° OPE (en petit : la valeur d\'avant).');
    const secAmounts = section('montants', 'Lignes OPE avec leurs montants', ['N° OPE', NAME, 'Attribué', 'Consommé AE', 'Total CP consommé', 'Disponible AE', 'Disponible CP', 'Ouverture OPE', 'Fin OPE'], 'Les montants et les dates d\'UB Invest (en petit : la valeur d\'avant, quand la ligne OPE en avait une).');
    const secInfo = section('libelles', 'Lignes OPE avec libellé et ligne budgétaire', ['N° OPE', NAME, 'Libellé de l\'opération', 'Ligne budgétaire'], 'Le libellé et la ligne budgétaire de l\'OPE, tels qu\'UB Invest les donne (en petit : le texte d\'avant, quand la ligne OPE en avait un).');
    const hasInfo = fields => Object.keys(fields).some(col => L().INFO_IDS.has(col));
    const infoCells = (op, was) => L().INFO_COLUMNS.map(col => {
      if (!(col.id in op.fields)) return DASH;
      const before = was && col.id in (op.before || {}) ? text(op.before[col.id]) : '';
      return cellOf(text(op.fields[col.id]), { tone: 'add', title: text(op.fields[col.id]), sub: before && before !== text(op.fields[col.id]) ? 'avant ' + shortText(before, 40) : '' });
    });
    const secBail = section('bailleurs', 'Lignes OPE avec leur bailleur', ['N° OPE', NAME, 'Bailleur après', 'Avant'], 'Les financeurs notés sur la ligne OPE (jamais retirés : ils s\'ajoutent).');
    const secRev = section('reverses', 'Lignes OPE avec « Reversé à »', ['N° OPE', NAME, 'Reversé à', 'Installé chez'], 'Le partenaire de la convention de reversement.');
    const hasAmount = fields => Object.keys(fields).some(col => SHOWN_AMOUNTS.includes(col) || col === 'Date_fin_OPE' || col === 'Date_ouverture_OPE' || /^Attribue_\d{4}$/.test(col));
    const amountCells = (op, was) => ['Montant_attribue', 'Consomme_AE', 'totalCPConsomme', 'Disponible_AE', 'Disponible_CP', 'Date_ouverture_OPE', 'Date_fin_OPE'].map(col => {
      if (!(col in op.fields)) return DASH;
      const now = show('Lignes_OPE', col, op.fields[col]), before = was && col in (op.before || {}) ? show('Lignes_OPE', col, op.before[col]) : '';
      return cellOf(now, { tone: 'add', sub: before && before !== DASH && before !== now ? 'avant ' + before : '' });
    });
    opeAdds.forEach(op => {
      const f = op.fields, key = op.entry;
      push(secOpeNew, [cellOf(text(f.N_OPE) || DASH, { tone: 'add', ope: true }), rowCell(key), f.installe_chez ? structureName(f.installe_chez) : DASH, f[L().BAILLEUR_COLUMN] ? bailleurNames(f[L().BAILLEUR_COLUMN]).join(', ') : DASH, f.Montant_attribue != null ? show('Lignes_OPE', 'Montant_attribue', f.Montant_attribue) : DASH]);
      if (hasAmount(f)) push(secAmounts, [cellOf(text(f.N_OPE) || DASH, { tone: 'add', ope: true }), rowCell(key)].concat(amountCells(op, false)));
      if (hasInfo(f)) push(secInfo, [cellOf(text(f.N_OPE) || DASH, { tone: 'add', ope: true }), rowCell(key)].concat(infoCells(op, false)));
      if (f[L().BAILLEUR_COLUMN]) push(secBail, [cellOf(text(f.N_OPE) || DASH, { tone: 'add', ope: true }), rowCell(key), cellOf(bailleurNames(f[L().BAILLEUR_COLUMN]).join(', ') || DASH, { tone: 'add' }), DASH]);
    });
    opeUpdates.forEach(op => {
      // Le N° OPE qui sera posé sur une ligne sans numéro (15/12/2026 : « on met le bon numéro d'OPE ») : c'est lui qu'on montre, jamais « #id » ; « avant » dit que la ligne n'en avait pas.
      const ligne = ctx.ligneById.get(Number(op.id)), f = op.fields, b = op.before || {}, takesNumber = 'N_OPE' in f && !text(b.N_OPE);
      const n = takesNumber ? text(f.N_OPE) : (ligne ? text(ligne.N_OPE) || '#' + op.id : '#' + op.id), project = rowCell(op.entry);
      if ('installe_chez' in f || takesNumber) {
        const structureCell = 'installe_chez' in f ? cellOf(structureName(f.installe_chez), { tone: 'add', sub: Number(b.installe_chez) ? 'avant ' + structureName(b.installe_chez) : '' }) : (ligne ? structureName(ligne.installe_chez) : DASH);
        push(secOpeFill, [cellOf(n, { tone: takesNumber ? 'add' : 'mod', ope: true, type: typeOfLigne(op.id), sub: takesNumber ? 'avant : sans numéro' : '' }), project, structureCell]);
      }
      if (hasAmount(f)) push(secAmounts, [cellOf(n, { tone: 'mod', ope: true, type: typeOfLigne(op.id) }), project].concat(amountCells(op, true)));
      if (hasInfo(f)) push(secInfo, [cellOf(n, { tone: 'mod', ope: true, type: typeOfLigne(op.id) }), project].concat(infoCells(op, true)));
      if (L().BAILLEUR_COLUMN in f) push(secBail, [cellOf(n, { tone: 'mod', ope: true, type: typeOfLigne(op.id) }), project, cellOf(bailleurNames(f[L().BAILLEUR_COLUMN]).join(', ') || DASH, { tone: 'add' }), bailleurNames(b[L().BAILLEUR_COLUMN]).join(', ') || DASH]);
      if (L().REVERSE_COLUMN in f) push(secRev, [cellOf(n, { tone: 'mod', ope: true, type: typeOfLigne(op.id) }), project, cellOf(structureName(f[L().REVERSE_COLUMN]), { tone: 'add' }), ligne ? structureName(ligne.installe_chez) : DASH]);
    });

    // Séances et instances créées, correspondances retenues, programmes renommés --------------------------------------------------------------------------
    // Une ligne par SÉANCE créée (point 17 : la tuile compte des séances) ; l'instance créée avec elle est dite dans la même ligne (colonne « Création »), jamais sur une ligne à part.
    const secSeances = section('seances', 'Séances d\'instance créées', ['Instance', 'Date', 'Création'], 'Les séances d\'instance qui n\'existaient pas encore dans Grist (et l\'instance, quand elle est créée avec).');
    const usedInstances = new Set();
    ops.filter(op => op.kind === 'add' && op.table === 'Suivi_Instance').forEach(op => {
      const isNew = !!(op.fields.Instance && typeof op.fields.Instance === 'object');
      if (isNew) usedInstances.add(op.fields.Instance.tmp);
      const inst = isNew ? (addByTmp.get(op.fields.Instance.tmp) ? text(addByTmp.get(op.fields.Instance.tmp).fields.Instances) : DASH)
        : (ctx.instance && ctx.instance.typeById && ctx.instance.typeById.get(Number(op.fields.Instance)) ? ctx.instance.typeById.get(Number(op.fields.Instance)).name : DASH);
      push(secSeances, [inst || DASH, dateOf(op.fields.date), cellOf(isNew ? 'Séance et instance' : 'Séance', { tone: 'add' })]);
    });
    // Décisions d'instance créées (14/12/2026) : une ligne par n° d'UB Invest absent de la table, rangé sous la séance du même jour (une seule ligne même si plusieurs projets la citent).
    const secDecisionNew = section('decisionsCreees', 'Décisions d\'instance créées', ['N° décision', 'Séance', 'Projets reliés'], 'Les n° de décision d\'UB Invest que la table des décisions d\'instances ne connaissait pas : créés sous la séance du même jour.');
    ops.filter(op => op.kind === 'add' && op.table === L().DECISION_TABLE).forEach(op => {
      const cites = ops.filter(o => o.table === 'Projets' && o.fields[L().DECISION_COLUMN] && typeof o.fields[L().DECISION_COLUMN] === 'object' && o.fields[L().DECISION_COLUMN].tmp === op.tmp).length;
      push(secDecisionNew, [cellOf(text(op.fields[L().DECISION_NUMBERS]) || DASH, { tone: 'add' }), seanceName(op.fields[L().DECISION_SEANCE]), cites ? String(cites) : DASH]);
    });
    // Une instance créée sans séance n'arrive pas (la séance qui la cite la crée) ; si c'était le cas elle aurait quand même sa ligne : le tableau montre tout ce qui est écrit.
    ops.filter(op => op.kind === 'add' && op.table === 'Instances' && !usedInstances.has(op.tmp)).forEach(op => push(secSeances, [text(op.fields.Instances) || DASH, DASH, cellOf('Instance', { tone: 'add' })]));
    // Grands programmes ajoutés (07/12/2026, « Ajouter MESRI aux Grands programmes ») : le nom, et les lignes OPE écrites qui le citent comme bailleur.
    const secGrands = section('grandsCrees', 'Grands programmes ajoutés', ['Création', 'Grand programme', 'Lignes OPE'], 'Les financeurs d\'UB Invest que la table Grands programmes ne connaissait pas : ajoutés pour noter le bailleur des lignes OPE écrites.');
    ops.filter(op => op.kind === 'add' && op.table === L().BAILLEUR_TABLE).forEach(op => {
      const cites = ops.filter(o => o.table === 'Lignes_OPE' && Array.isArray(o.fields[L().BAILLEUR_COLUMN]) && o.fields[L().BAILLEUR_COLUMN].some(ref => ref && typeof ref === 'object' && ref.tmp === op.tmp)).length;
      push(secGrands, [cellOf('Grand programme', { tone: 'add' }), text(op.fields[ctx.grands && ctx.grands.nameColumn ? ctx.grands.nameColumn : 'Nom']) || DASH, cites ? String(cites) : DASH]);
    });
    const secCo = section('correspondances', 'Correspondances retenues', ['Nature', 'Nom dans UB Invest', 'Élément de Grist', 'Écrit dans Grist'], 'Les noms qu\'UB Invest donne à un programme, une structure, une instance ou un financeur : retenus pour les imports suivants.');
    const co = table.correspondances;
    (co ? co.list : []).filter(m => m.source === 'choix' || m.source === 'modifie' || m.source === 'oublie').forEach(m => {
      push(secCo, [m.kindLabel, cellOf('« ' + m.raw + ' »'), cellOf(m.targetLabel, { tone: m.source === 'oublie' ? 'del' : 'add' }), m.source === 'oublie' ? 'nom retiré de la colonne « Noms UB Invest »' : 'nom ajouté à la colonne « Noms UB Invest »']);
    });
    const secRen = section('renommes', 'Programmes renommés', ['Avant', 'Après'], 'Le programme de Grist prend le nom que lui donne UB Invest.');
    (table.renames || []).forEach(r => push(secRen, [r.from, cellOf(r.to, { tone: 'add' })]));

    // --- Vue par projet ------------------------------------------------------------------------------------------------------------------------------------
    const byEntry = new Map();
    const bucket = key => { if (!byEntry.has(key)) byEntry.set(key, { key, adds: [], updates: [], opeAdds: [], opeUpdates: [], extra: [] }); return byEntry.get(key); };
    projectAdds.forEach(op => op.entry && bucket(op.entry).adds.push(op));
    projectUpdates.forEach(op => { if (op.entry) { const own = targetIdOf(op.entry) === Number(op.id); (own ? bucket(op.entry).updates : bucket(op.entry).extra).push(op); } });
    opeAdds.forEach(op => op.entry && bucket(op.entry).opeAdds.push(op));
    opeUpdates.forEach(op => op.entry && bucket(op.entry).opeUpdates.push(op));
    const overview = { columns: [NAME, PARENT, 'Programme', 'Sur le projet', 'OPE', 'Autres écritures'], rows: [], total: 0 };
    rows.forEach(row => {
      const info = byEntry.get(row.key);
      if (!info) return;
      const created = info.adds[0], update = info.updates[0], id = row.target ? Number(row.target.id) : 0;
      const name = created ? text(created.fields.Projet) : projectName(id);
      const tag = created ? (created.fields.Type_projet ? typeLabel(created.fields.Type_projet) : '') : projectTag(id);
      // Projet parent : celui du projet créé, ou celui de Grist (une ligne rattachée par cette import le change).
      let parent = DASH;
      if (created) parent = created.fields[L().PARENT_COLUMN] ? refProject(created.fields[L().PARENT_COLUMN]) : DASH;
      else if (id) { const raw = ctx.projectById.get(id) || {}; parent = Number(raw[L().PARENT_COLUMN]) ? projectName(raw[L().PARENT_COLUMN]) : DASH; }
      const progCell = row.cells && row.cells.prog ? row.cells.prog : null;
      const programme = created ? show('Projets', 'Programme', created.fields.Programme) : (progCell && progCell.v ? progCell.v : DASH);
      const progChanged = !!(progCell && (progCell.state === 'fill' || progCell.state === 'add'));
      // Ce qui change sur le projet lui-même.
      const lines = [];
      if (created) lines.push({ t: 'Créé', tone: 'add' });
      if (update) {
        const labels = projectChanges(update).filter(ch => !(ch.ope && !ch.added.length) && !TEXT_IDS.has(ch.col) && ch.col !== L().SEANCE_COLUMN && ch.col !== L().DECISION_COLUMN).map(ch => (ch.ope ? 'OPE ' + (OPE_COLUMN.exec(ch.col)[1] || 1) : fieldLabel('Projets', ch.col)));
        if (labels.length) lines.push({ t: 'Complété', sub: unique(labels).join(', '), tone: 'mod' });
      }
      // OPE : celles créées ou complétées pour ce projet, et celles rangées dedans.
      const opeLines = [];
      info.opeAdds.forEach(op => opeLines.push({ n: text(op.fields.N_OPE) || DASH, tags: ['créée'].concat(hasAmount(op.fields) ? ['montants'] : [], op.fields[L().BAILLEUR_COLUMN] ? ['bailleur'] : [], hasInfo(op.fields) ? ['libellé'] : []), tone: 'add' }));
      info.opeUpdates.forEach(op => {
        const ligne = ctx.ligneById.get(Number(op.id)), f = op.fields, tags = [], takesNumber = 'N_OPE' in f && !text((op.before || {}).N_OPE);
        if (takesNumber) tags.push('N° OPE'); // la ligne sans numéro reçoit celui d'UB Invest
        if ('installe_chez' in f) tags.push('structure'); if (L().REVERSE_COLUMN in f) tags.push('reversé à'); if (L().BAILLEUR_COLUMN in f) tags.push('bailleur'); if (hasAmount(f)) tags.push('montants'); if (hasInfo(f)) tags.push('libellé');
        opeLines.push({ n: takesNumber ? text(f.N_OPE) : ligne ? text(ligne.N_OPE) || '#' + op.id : '#' + op.id, type: typeOfLigne(op.id), tags, tone: 'mod' });
      });
      const known = new Set(opeLines.map(item => item.n));
      const linked = [];
      (created ? Object.keys(created.fields).filter(col => OPE_COLUMN.test(col)).flatMap(col => refItems(created.fields[col])) : (update ? projectChanges(update).filter(ch => ch.ope).flatMap(ch => ch.added) : [])).forEach(ref => linked.push(opeName(ref)));
      linked.filter(n => !known.has(n)).forEach(n => opeLines.push({ n, tags: [created ? 'rangée dans le projet' : 'rattachée au projet'], tone: 'mod' }));
      if (update) projectChanges(update).filter(ch => ch.ope).forEach(ch => ch.removed.forEach(ref => opeLines.push({ n: opeName(ref), type: typeOfLigne(ref), tags: ['retirée du projet'], tone: 'del' })));
      // Autres écritures : instance, textes, lignes de Grist rattachées ou qualifiées.
      const others = [];
      const seanceRef = created ? created.fields[L().SEANCE_COLUMN] : (update && update.fields[L().SEANCE_COLUMN]);
      if (seanceRef) others.push({ t: 'Instance : ' + seanceName(seanceRef), tone: created ? 'add' : 'mod' });
      const decisionRef = created ? created.fields[L().DECISION_COLUMN] : (update && update.fields[L().DECISION_COLUMN]);
      if (decisionRef) others.push({ t: 'N° décision : ' + decisionName(decisionRef), tone: created ? 'add' : 'mod' });
      const textCols = (created ? Object.keys(created.fields) : (update ? Object.keys(update.fields) : [])).filter(col => TEXT_IDS.has(col));
      if (textCols.length) others.push({ t: 'Textes UB Invest', sub: textCols.map(textLabel).join(', '), tone: created ? 'add' : 'mod' });
      info.extra.forEach(op => {
        const nm = projectName(op.id);
        Object.keys(op.fields).forEach(col => {
          if (col === L().PARENT_COLUMN) others.push({ t: '↳ ' + nm + ' rattaché à ' + show('Projets', col, op.fields[col]), tone: 'mod' });
          else if (col === 'Type_projet') others.push({ t: '↳ ' + nm + ' : type « ' + typeLabel(op.fields[col]) + ' »', tone: 'mod' });
        });
      });
      overview.total++;
      if (overview.rows.length < MAX_ROWS) overview.rows.push({ key: row.key, cells: [{ t: name || DASH, sub: tag, tone: created ? 'add' : 'mod' }, parent, { t: programme, tone: progChanged ? 'add' : '' }, lines.length ? lines : DASH, opeLines.length ? opeLines : DASH, others.length ? others : DASH] });
    });
    // Les projets de Grist qu'aucune ligne de l'export ne cite mais dont une OPE est retirée ou qui sont rattachés depuis « Sans dossier » : une ligne chacun, à la fin.
    const seen = new Set(rows.map(row => row.key));
    const loose = new Map();
    projectUpdates.filter(op => !op.entry || !seen.has(op.entry)).forEach(op => { if (!loose.has(op.id)) loose.set(op.id, []); loose.get(op.id).push(op); });
    loose.forEach((list, id) => {
      const others = [], opeLines = [];
      list.forEach(op => projectChanges(op).forEach(ch => {
        if (ch.ope) ch.removed.forEach(ref => opeLines.push({ n: opeName(ref), type: typeOfLigne(ref), tags: ['retirée du projet'], tone: 'del' }));
        else if (ch.col === L().PARENT_COLUMN) others.push({ t: 'Rattaché à ' + show('Projets', ch.col, ch.after), tone: 'mod' });
        else others.push({ t: fieldLabel('Projets', ch.col) + ' : ' + show('Projets', ch.col, ch.after), tone: 'mod' });
      }));
      const raw = ctx.projectById.get(Number(id)) || {};
      overview.total++;
      if (overview.rows.length < MAX_ROWS) overview.rows.push({ key: 'loose:' + id, cells: [{ t: projectName(id), sub: projectTag(id), tone: 'mod' }, Number(raw[L().PARENT_COLUMN]) ? projectName(raw[L().PARENT_COLUMN]) : DASH, raw.Programme ? programmeName(raw.Programme) : DASH, DASH, opeLines.length ? opeLines : DASH, others.length ? others : DASH] });
    });

    // Le tableau des montants a six colonnes facultatives : celles où aucune ligne n'écrit rien ne sont que du bruit (une rangée de « — »), on les retire. Jamais les deux premières (quelle OPE, quel projet).
    const montants = sections.montants;
    if (montants.rows.length) {
      const keep = montants.columns.map((col, i) => i < 2 || montants.rows.some(cells => cells[i] !== DASH));
      if (!keep.every(Boolean)) {
        montants.hidden = montants.columns.filter((col, i) => !keep[i]);
        montants.columns = montants.columns.filter((col, i) => keep[i]);
        montants.rows = montants.rows.map(cells => cells.filter((cell, i) => keep[i]));
      }
    }

    // --- Dossier par dossier, chaque valeur qui change (23/12/2026, Finance V2 : « Prêts à écrire ») ------------------------------------------------------------
    // Les mêmes opérations et les mêmes mots que les tableaux au-dessus. Map(clé du dossier → [{ field, before, after, tone, amount }]) ; `before` vide = rien dans Grist ; `amount` = N° OPE quand la ligne
    // est un montant ou une date de cette OPE. Clé '' : ce que le plan écrit sans dossier à lui (OPE retirée d'un autre projet, séance ou décision créée).
    const changes = new Map();
    const note = (key, field, before, after, tone, amount) => { const k = key || ''; if (!changes.has(k)) changes.set(k, []); changes.get(k).push({ field, before: before === DASH ? '' : text(before), after: after === DASH ? '' : text(after), tone: tone || 'mod', amount: amount || '' }); };
    const META = new Set(L().AMOUNT_META || []), AMOUNTS = new Set(L().AMOUNT_COLUMNS.map(col => col.id)), YEAR = /^Attribue_(\d{4})$/;
    const noteProject = (key, op, added) => {
      const own = added || !op.entry || targetIdOf(op.entry) === Number(op.id), of = own && op.entry ? '' : ` de ${projectName(op.id)}`;
      if (added) note(key, 'Nouveau projet', '', op.fields.Projet, 'add');
      projectChanges(added ? { fields: op.fields } : op).forEach(ch => {
        if (added && ch.col === 'Projet') return;
        const field = (ch.ope ? 'OPE ' + (OPE_COLUMN.exec(ch.col)[1] || 1) : fieldLabel('Projets', ch.col)) + of;
        if (ch.ope) { if (ch.added.length) note(key, field, '', ch.added.map(opeName).join(', '), 'add'); if (ch.removed.length) note(key, field, ch.removed.map(opeName).join(', '), 'retirée de ce projet', 'del'); return; }
        const was = added ? DASH : show('Projets', ch.col, ch.before), now = show('Projets', ch.col, ch.after);
        if (!sameShown(was, now)) note(key, field, was, now, added ? 'add' : 'mod');
      });
    };
    projectAdds.forEach(op => noteProject(op.entry, op, true));
    projectUpdates.forEach(op => noteProject(op.entry, op, false));
    const severalOpes = key => { const info = byEntry.get(key); return !!info && new Set(info.opeAdds.concat(info.opeUpdates).map(op => op.tmp || op.id)).size > 1; };
    const noteOpe = (op, added) => {
      const f = op.fields, b = op.before || {}, key = op.entry, code = added || (text(f.N_OPE) && !text(b.N_OPE)) ? text(f.N_OPE) : opeName(op.id), of = severalOpes(key) ? `, ${code}` : '', tone = added ? 'add' : 'mod';
      if (added) note(key, 'Nouvelle ligne OPE', '', code, 'add');
      Object.keys(f).filter(col => !META.has(col) && !YEAR.test(col) && !(added && col === 'N_OPE')).forEach(col => {
        const was = added || !(col in b) ? DASH : show('Lignes_OPE', col, b[col]), now = show('Lignes_OPE', col, f[col]);
        if (!sameShown(was, now)) note(key, (col === 'N_OPE' ? 'N° OPE' : col === 'Type_ligne_OPE' ? 'Type d\'OPE' : L().INFO_IDS.has(col) ? L().INFO_COLUMNS.find(item => item.id === col).label : fieldLabel('Lignes_OPE', col)) + of, was, now, tone, AMOUNTS.has(col) ? code : '');
      });
      // L'attribué réparti par exercice : une seule ligne, toutes ses années.
      const years = Object.keys(f).filter(col => YEAR.test(col)).sort(), list = values => years.filter(col => Number(values[col])).map(col => `${YEAR.exec(col)[1]} : ${show('Lignes_OPE', col, values[col])}`).join(', ') || DASH;
      if (years.length && !sameShown(list(added ? {} : b), list(f))) note(key, 'Attribué par exercice' + of, list(added ? {} : b), list(f), tone, code);
    };
    opeAdds.forEach(op => noteOpe(op, true));
    opeUpdates.forEach(op => noteOpe(op, false));
    sections.seances.rows.forEach(cells => note('', `${cells[2].t} à créer`, '', [cells[0], cells[1]].filter(cell => cell !== DASH).join(' du '), 'add'));
    sections.decisionsCreees.rows.forEach(cells => note('', 'Décision à créer', '', cells[0].t, 'add'));
    sections.grandsCrees.rows.forEach(cells => note('', 'Grand programme à créer', '', cells[1], 'add'));

    // Les sections vides ne sont gardées que pour les tuiles qui les ouvrent : on les retire de l'ordre (une tuile à zéro n'existe pas).
    return { overview, sections, order: order.filter(id => sections[id].total > 0), maxRows: MAX_ROWS, changes };
  }

  global.ImportRecap = { build, MAX_ROWS };
})(window);
