/**
 * Mesure de la structure de Projets — demande d'Antoine du 07/12/2026 (point 13) : « j'ai l'impression que le widget n'a pas trop rempli la colonne
 * projet parent […] j'aimerais que la table Projets soit propre et utilisable : un audit à date de ce qui n'y est pas correctement stocké »,
 * puis, sur la carte de décision, « Mesurer d'abord ».
 *
 * Ce que le code seul ne peut pas savoir (l'audit du 07/12 l'a supposé), le widget le compte dans le vrai document :
 *  - LIEN ENTRE LIGNES : lignes de réattribution ou de prolongation sans « Projet parent », homonymes que rien ne relie, lignes « à qualifier »
 *    (parent de même nom, Type resté « Projet »), parents invalides (sur soi-même, circulaires, absents, d'un autre programme), OPE portée par
 *    plusieurs lignes que rien ne relie ;
 *  - DÉCISION D'ORIGINE : date saisie ≠ date de l'instance du parent, ligne dérivée sans date d'origine, date d'origine sans parent ;
 *  - DATES : début saisi ≠ date de l'instance, ligne sans instance, fin saisie, date limite ≠ fin d'OPE ;
 *  - BAILLEUR : choix saisi dans Projets ≠ bailleur noté sur les lignes OPE ;
 *  - COLONNES : type et colonne affichée de « Projet parent », types des colonnes de co-financement, valeur par défaut de la notification
 *    (le nom du projet comme clé), formules « doublon par nom ».
 *
 * LECTURE SEULE : aucune écriture dans Grist. Les exemples sont des acronymes de projets (jamais de personnes, jamais d'adresses). Chargé à la
 * demande par le panneau Alt+Maj+D (onglet « Structure »), à côté de la mesure des colonnes (column-audit.js).
 *
 * `analyse(input)` est pure (testée sans Grist) ; `measure()` lit le document ; `reportLines()` met le résultat en forme.
 */
(function (global) {
  'use strict';

  const SLOTS = ['', '_2', '_3', '_4']; // rang OPE 1 à 4 : Ligne_OPE, Ligne_OPE_2…
  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const EXAMPLES = 8;
  const LIMIT_GAP_DAYS = 31; // date limite de financement et fin d'OPE : un écart plus court n'en est pas un
  const DAY = 86400;

  const text = value => (value == null || value === 0 || value === false ? '' : String(value)); // un 0 dans une colonne Texte = case vide (valeur par défaut d'une colonne de type différent)
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const unique = list => Array.from(new Set(list));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const isEmptyValue = value => value == null || value === '' || value === false || value === 0 || (Array.isArray(value) && (value.length === 0 || (value.length === 1 && value[0] === 'L')));
  const refId = value => { if (Array.isArray(value) || typeof value === 'string') return 0; const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };
  const listIds = value => (Array.isArray(value) ? value.filter(item => typeof item === 'number' && item > 0) : (typeof value === 'number' && value > 0 ? [value] : []));
  const dateOf = value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
  const typeKey = value => fold(value);
  const isPlain = value => { const key = typeKey(value); return !key || key === 'projet'; };
  const isDerived = value => ['reattribution', 'prolongation'].includes(typeKey(value));
  const typeLabel = value => { const key = typeKey(value); return !key || key === 'projet' ? 'Projet' : (key === 'reattribution' ? 'Réattribution' : key === 'prolongation' ? 'Prolongation' : text(value)); };
  const isGeneric = name => !name || /^\[[^\]]*\]$/.test(name) || name.length < 3;
  // Même règle que le Dashboard (bailleurClass) : vide ou InnovationS = InnovationS, tout le reste compte avec Idex.
  const bailleurClass = value => { const f = fold(value); return !f || f === 'innovations' ? 'inn' : 'idx'; };

  function rowsOf(table) {
    if (!table || !Array.isArray(table.id)) return null;
    const keys = Object.keys(table).filter(key => key !== 'id');
    return table.id.map((id, index) => { const row = { id }; keys.forEach(key => { row[key] = table[key] && table[key][index]; }); return row; });
  }

  // Une mesure : { key, family, label, help, count, of, level, note, examples }.
  // level : 'warn' (à regarder), 'info' (à savoir, rien d'anormal en soi), 'ok' (0 cas), 'na' (colonne absente ou table illisible : rien mesuré).
  const check = (family, key, label, help, count, of, extra) => Object.assign({ key, family, label, help, count, of, level: count > 0 ? 'warn' : 'ok', note: '', examples: [] }, extra || {});
  const unmeasured = (family, key, label, why) => ({ key, family, label, help: '', count: 0, of: 0, level: 'na', note: why, examples: [] });

  /**
   * input : { projets, lignes, programmes, grands, meta: { tables, columns } | null, at } — tables au format fetchTable (colonnes → tableaux) ;
   * lignes, programmes, grands, meta : null quand illisibles (les mesures qui en dépendent sont alors « non mesurables », jamais devinées).
   */
  function analyse(input) {
    const projets = rowsOf(input.projets) || [];
    const total = projets.length;
    const lignes = rowsOf(input.lignes), programmes = rowsOf(input.programmes), grands = rowsOf(input.grands);
    const byId = new Map(projets.map(row => [row.id, row]));
    const hasColumn = name => projets.length > 0 && Object.prototype.hasOwnProperty.call(projets[0], name);
    const programmeName = new Map((programmes || []).map(row => [row.id, text(row.Programme)]));
    const labelOf = row => text(row.Acronyme).trim() || text(row.Projet).trim() || `Projet #${row.id}`;
    const example = (row, note) => ({ id: row.id, label: labelOf(row), type: typeLabel(row.Type_projet), programme: programmeName.get(refId(row.Programme)) || '', note: note || '' });
    const take = (rows, note) => rows.slice(0, EXAMPLES).map(row => example(row, typeof note === 'function' ? note(row) : note));
    const out = [];
    const add = item => { out.push(item); return item; };
    const parentOf = row => refId(row[PARENT]);
    const parentTextual = hasColumn(PARENT) && projets.some(row => typeof row[PARENT] === 'string' && row[PARENT] !== '');

    // Racine de chaque ligne (en suivant « Projet parent »), avec les anomalies rencontrées.
    const rootOf = new Map(), anomaly = new Map();
    projets.forEach(row => {
      const seen = new Set([row.id]);
      let current = row, problem = '';
      for (let hops = 0; hops < 50; hops += 1) {
        const parentId = parentOf(current);
        if (!parentId) break;
        if (parentId === current.id) { problem = problem || 'sur soi-même'; break; }
        const parent = byId.get(parentId);
        if (!parent) { problem = problem || 'absent'; break; }
        if (seen.has(parentId)) { problem = problem || 'boucle'; break; }
        seen.add(parentId); current = parent;
      }
      rootOf.set(row.id, current.id);
      if (problem) anomaly.set(row.id, problem);
    });
    const depthOf = row => { let depth = 0, current = row; const seen = new Set([row.id]); while (parentOf(current) && byId.get(parentOf(current)) && !seen.has(parentOf(current)) && depth < 50) { current = byId.get(parentOf(current)); seen.add(current.id); depth += 1; } return depth; };

    // ---- Lien entre lignes ------------------------------------------------------------------------------------------
    const F1 = 'Lien entre lignes';
    if (!hasColumn(PARENT)) {
      add(unmeasured(F1, 'parent-column', 'Projet parent', `colonne « ${PARENT} » absente de Projets`));
    } else {
      const withParent = projets.filter(row => parentOf(row));
      const levels = [0, 0, 0];
      projets.forEach(row => { levels[Math.min(2, depthOf(row))] += 1; });
      add(check(F1, 'parent-fill', 'Lignes rattachées à un parent', 'Part des lignes de Projets qui ont un « Projet parent » rempli.', withParent.length, total, {
        level: 'info', note: `racines ${levels[0]} · niveau 1 : ${levels[1]} · niveau 2+ : ${levels[2]}`
      }));
      const derived = projets.filter(row => isDerived(row.Type_projet));
      const derivedBare = derived.filter(row => !parentOf(row));
      add(check(F1, 'derived-no-parent', 'Réattribution ou prolongation sans parent', 'Une ligne de type Réattribution ou Prolongation doit dire de quel projet elle est la suite : sans parent, le Dashboard la montre seule.', derivedBare.length, derived.length, { examples: take(derivedBare) }));

      // Homonymes : lignes qui partagent un acronyme ou un titre (comme les étiquettes « Initiale » / « À qualifier » des écrans).
      const parent = new Map(projets.map(row => [row.id, row.id]));
      const find = id => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); } return id; };
      const byName = new Map();
      projets.forEach(row => unique([fold(row.Acronyme), fold(row.Projet)]).filter(name => !isGeneric(name)).forEach(name => {
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name).push(row.id);
      }));
      byName.forEach(ids => { for (let i = 1; i < ids.length; i += 1) parent.set(find(ids[i]), find(ids[0])); });
      const groups = new Map();
      projets.forEach(row => { const key = find(row.id); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(row); });
      const homonyms = Array.from(groups.values()).filter(rows => rows.length > 1);
      const unlinked = homonyms.filter(rows => unique(rows.map(row => rootOf.get(row.id))).length > 1);
      add(check(F1, 'homonyms-unlinked', 'Lignes de même nom que rien ne relie', 'Plusieurs lignes portent le même acronyme ou titre, mais ne remontent pas au même parent : réattribution, prolongation, poste en plus, ou deux projets distincts.', unlinked.length, homonyms.length, {
        note: `${plural(unlinked.reduce((sum, rows) => sum + rows.length, 0), 'ligne', 'lignes')} concernée${unlinked.reduce((sum, rows) => sum + rows.length, 0) > 1 ? 's' : ''}`,
        examples: unlinked.slice(0, EXAMPLES).map(rows => example(rows[0], `${rows.length} lignes, ${unique(rows.map(row => rootOf.get(row.id))).length} racines`))
      }));

      // « À qualifier » : une ligne rattachée à un parent de même nom dont le Type est resté « Projet » (le widget ne devine jamais réattribution ou prolongation).
      const names = row => unique([fold(row.Acronyme), fold(row.Projet)]).filter(name => !isGeneric(name));
      const toQualify = withParent.filter(row => { const up = byId.get(parentOf(row)); return !!up && !anomaly.has(row.id) && isPlain(row.Type_projet) && names(row).some(name => names(up).includes(name)); });
      add(check(F1, 'to-qualify', 'Rattachée au même nom, Type resté « Projet »', 'La ligne a un parent de même nom : c\'est une réattribution ou une prolongation, mais son Type ne le dit pas (le widget ne le devine jamais).', toQualify.length, withParent.length, { examples: take(toQualify, row => `parent : ${labelOf(byId.get(parentOf(row)))}`) }));

      const bad = projets.filter(row => anomaly.has(row.id));
      const badIds = new Set(bad.map(row => row.id));
      const counts = { 'sur soi-même': 0, boucle: 0, absent: 0 };
      bad.forEach(row => { counts[anomaly.get(row.id)] += 1; });
      const otherProgramme = withParent.filter(row => { const up = byId.get(parentOf(row)); const a = refId(row.Programme), b = up ? refId(up.Programme) : 0; return !!up && a && b && a !== b; });
      const wrong = bad.concat(otherProgramme.filter(row => !badIds.has(row.id)));
      add(check(F1, 'parent-invalid', 'Parent invalide', 'Grist accepte un parent sur la ligne elle-même, une boucle, une ligne qui n\'existe plus ou un projet d\'un autre programme ; les écrans coupent les boucles mais le lien est faux.', wrong.length, withParent.length, {
        note: `sur soi-même ${counts['sur soi-même']} · boucle ${counts.boucle} · absent ${counts.absent} · autre programme ${otherProgramme.length}`,
        examples: wrong.slice(0, EXAMPLES).map(row => example(row, anomaly.get(row.id) || 'autre programme'))
      }));
      if (parentTextual) add(check(F1, 'parent-text', 'Parent saisi en texte', 'La colonne contient du texte au lieu d\'une référence.', projets.filter(row => typeof row[PARENT] === 'string' && row[PARENT] !== '').length, withParent.length, {}));
    }

    // OPE portée par plusieurs lignes de Projets que rien ne relie (hors OPE « RH », partagée par construction).
    if (!lignes) {
      add(unmeasured(F1, 'ope-shared', 'OPE portée par des lignes sans lien', 'table Lignes_OPE illisible'));
    } else {
      const ligneById = new Map(lignes.map(row => [row.id, row]));
      const carriers = new Map();
      projets.forEach(row => unique(SLOTS.flatMap(slot => listIds(row[`Ligne_OPE${slot}`]))).forEach(id => { if (!carriers.has(id)) carriers.set(id, []); carriers.get(id).push(row); }));
      const shared = Array.from(carriers).filter(([id, rows]) => rows.length > 1 && text((ligneById.get(id) || {}).Type_ligne_OPE) !== 'RH');
      const loose = shared.filter(([, rows]) => unique(rows.map(row => rootOf.get(row.id))).length > 1);
      add(check(F1, 'ope-shared', 'OPE portée par des lignes sans lien', 'Plusieurs lignes de Projets portent la même ligne OPE (hors type RH) sans remonter au même parent : le Dashboard doit deviner laquelle la porte.', loose.length, shared.length, {
        examples: loose.slice(0, EXAMPLES).map(([id, rows]) => ({ id: 0, label: text((ligneById.get(id) || {}).N_OPE) || `OPE #${id}`, type: '', programme: '', note: rows.map(labelOf).join(' · ') }))
      }));
    }

    // ---- Décision d'origine ------------------------------------------------------------------------------------------
    const F2 = 'Décision d\'origine';
    const hasOriginDate = hasColumn('prolongation_DateCTOInitial'), hasInstanceDate = hasColumn('Instance_ratache_date');
    if (!hasOriginDate) {
      add(unmeasured(F2, 'origin-date', 'Date d\'origine', 'colonne prolongation_DateCTOInitial absente'));
    } else {
      const copies = projets.filter(row => dateOf(row.prolongation_DateCTOInitial));
      const mismatch = hasInstanceDate ? copies.filter(row => { const up = byId.get(parentOf(row)); return !!up && dateOf(up.Instance_ratache_date) && dateOf(up.Instance_ratache_date) !== dateOf(row.prolongation_DateCTOInitial); }) : [];
      add(hasInstanceDate
        ? check(F2, 'origin-date-differs', 'Date d\'origine ≠ instance du parent', 'La date de décision initiale saisie sur la ligne n\'est pas celle de l\'instance rattachée au parent : l\'une des deux est fausse.', mismatch.length, copies.filter(row => parentOf(row)).length, { examples: take(mismatch, row => `parent : ${labelOf(byId.get(parentOf(row)))}`) })
        : unmeasured(F2, 'origin-date-differs', 'Date d\'origine ≠ instance du parent', 'colonne Instance_ratache_date absente'));
      const noOrigin = projets.filter(row => isDerived(row.Type_projet) && !dateOf(row.prolongation_DateCTOInitial));
      add(check(F2, 'derived-no-origin', 'Réattribution ou prolongation sans date d\'origine', 'Sans cette date, le début du financement est celui de la nouvelle décision (formule Periode, alertes), pas celui de la décision initiale.', noOrigin.length, projets.filter(row => isDerived(row.Type_projet)).length, { examples: take(noOrigin) }));
      const orphanCopies = copies.filter(row => !parentOf(row));
      add(check(F2, 'origin-no-parent', 'Date d\'origine sans parent', 'La date d\'origine est saisie mais la ligne ne dit pas de quel projet elle vient.', orphanCopies.length, copies.length, { examples: take(orphanCopies) }));
    }
    const decisionTexts = hasColumn('prolongation_numeroDecisionInitial') ? projets.filter(row => text(row.prolongation_numeroDecisionInitial).trim()) : null;
    add(decisionTexts ? check(F2, 'decision-text', 'N° de décision d\'origine en texte', 'Texte saisi à la main, lu par le rapprochement des décisions à l\'import ; à remplacer par une lecture via le parent.', decisionTexts.length, total, { level: 'info' })
      : unmeasured(F2, 'decision-text', 'N° de décision d\'origine en texte', 'colonne prolongation_numeroDecisionInitial absente'));
    const oldTexts = hasColumn('numero_descisions_OLD') ? projets.filter(row => text(row.numero_descisions_OLD).trim()) : null;
    add(oldTexts ? check(F2, 'decision-old', 'Ancien N° de décision en texte', 'Colonne d\'avant la référence numero_decision, lue seulement par l\'import.', oldTexts.length, total, { level: 'info' })
      : unmeasured(F2, 'decision-old', 'Ancien N° de décision en texte', 'colonne numero_descisions_OLD absente'));

    // ---- Dates -------------------------------------------------------------------------------------------------------
    const F3 = 'Dates';
    if (!hasColumn('Date_debut_Projet')) {
      add(unmeasured(F3, 'start-differs', 'Début saisi ≠ instance', 'colonne Date_debut_Projet absente'));
    } else {
      const started = projets.filter(row => dateOf(row.Date_debut_Projet));
      const differs = hasInstanceDate ? started.filter(row => dateOf(row.Instance_ratache_date) && dateOf(row.Instance_ratache_date) !== dateOf(row.Date_debut_Projet)) : [];
      add(hasInstanceDate
        ? check(F3, 'start-differs', 'Début saisi ≠ instance', 'Date_debut_Projet est encore saisie dans la fiche et lue par les pastilles d\'urgence ; le début de référence est la date de l\'instance rattachée.', differs.length, started.length, { level: differs.length ? 'info' : 'ok', note: `${started.length}/${total} lignes ont un début saisi`, examples: take(differs) })
        : check(F3, 'start-differs', 'Début saisi', 'Date_debut_Projet est encore saisie dans la fiche.', started.length, total, { level: 'info' }));
    }
    if (!hasColumn('Instance_ratachee')) {
      add(unmeasured(F3, 'no-instance', 'Sans instance rattachée', 'colonne Instance_ratachee absente'));
    } else {
      const without = projets.filter(row => !refId(row.Instance_ratachee));
      add(check(F3, 'no-instance', 'Sans instance rattachée', 'Le début du projet est la date de l\'instance : sans instance, il n\'y a pas de début.', without.length, total, { level: without.length ? 'info' : 'ok', examples: take(without) }));
    }
    const endFilled = hasColumn('Date_de_fin_Projet') ? projets.filter(row => dateOf(row.Date_de_fin_Projet)) : null;
    add(endFilled ? check(F3, 'end-project', 'Fin du projet saisie', 'Date_de_fin_Projet est ignorée par l\'import et par les écrans ; seules les variables de Rédaction la lisent.', endFilled.length, total, { level: 'info' })
      : unmeasured(F3, 'end-project', 'Fin du projet saisie', 'colonne Date_de_fin_Projet absente'));
    if (!lignes || !hasColumn('Date_limite_financement') || !lignes.some(row => Object.prototype.hasOwnProperty.call(row, 'Date_fin_OPE'))) {
      add(unmeasured(F3, 'limit-vs-end', 'Date limite ≠ fin d\'OPE', !lignes ? 'table Lignes_OPE illisible' : 'colonne Date_limite_financement ou Date_fin_OPE absente'));
    } else {
      const ligneById = new Map(lignes.map(row => [row.id, row]));
      const both = [], gap = [];
      projets.forEach(row => {
        const limit = dateOf(row.Date_limite_financement);
        const ends = unique(SLOTS.flatMap(slot => listIds(row[`Ligne_OPE${slot}`]))).map(id => dateOf((ligneById.get(id) || {}).Date_fin_OPE)).filter(Boolean);
        if (!limit || !ends.length) return;
        both.push(row);
        if (Math.abs(limit - Math.max(...ends)) > LIMIT_GAP_DAYS * DAY) gap.push(row);
      });
      add(check(F3, 'limit-vs-end', 'Date limite ≠ fin d\'OPE', 'La date limite de financement (saisie) et la fin de l\'OPE (UB Invest) diffèrent de plus d\'un mois : normal en cas de renouvellement, à vérifier sinon.', gap.length, both.length, { level: gap.length ? 'info' : 'ok', note: `${both.length}/${total} lignes ont les deux dates`, examples: take(gap) }));
    }

    // ---- Bailleur ----------------------------------------------------------------------------------------------------
    const F4 = 'Bailleur';
    const bailleurColumns = SLOTS.filter(slot => hasColumn(`Bailleur${slot}`));
    if (!bailleurColumns.length) {
      add(unmeasured(F4, 'bailleur-differs', 'Bailleur de Projets ≠ bailleur de l\'OPE', 'colonne Bailleur absente de Projets'));
    } else if (!lignes || !lignes.some(row => Object.prototype.hasOwnProperty.call(row, 'Bailleur'))) {
      add(unmeasured(F4, 'bailleur-differs', 'Bailleur de Projets ≠ bailleur de l\'OPE', !lignes ? 'table Lignes_OPE illisible' : 'colonne Bailleur absente de Lignes_OPE (créée par la première écriture de l\'import)'));
    } else {
      const ligneById = new Map(lignes.map(row => [row.id, row]));
      const grandName = new Map((grands || []).map(row => [row.id, text(row.Nom) || text(row.Grands_Programmes) || text(row.Acronymes) || text(row.Acronyme)]));
      const namesOf = value => (Array.isArray(value) ? value.filter(item => item !== 'L') : (isEmptyValue(value) ? [] : [value])).map(item => (typeof item === 'number' ? grandName.get(item) || '' : text(item))).filter(Boolean);
      let compared = 0;
      const differs = [];
      projets.forEach(row => bailleurColumns.forEach(slot => {
        const choice = text(row[`Bailleur${slot}`]).trim();
        if (!choice) return;
        const names = unique(listIds(row[`Ligne_OPE${slot}`]).flatMap(id => namesOf((ligneById.get(id) || {}).Bailleur)));
        if (!names.length) return;
        compared += 1;
        if (!names.some(name => bailleurClass(name) === bailleurClass(choice))) differs.push({ row, note: `Projets : ${choice} · OPE : ${names.join(', ')}` });
      }));
      add(check(F4, 'bailleur-differs', 'Bailleur de Projets ≠ bailleur de l\'OPE', 'Le choix InnovationS / Idex saisi dans la fiche contredit la liste de Grands programmes écrite sur la ligne OPE par l\'import.', differs.length, compared, {
        note: `${compared} rangs ont les deux`, examples: differs.slice(0, EXAMPLES).map(item => example(item.row, item.note))
      }));
    }

    // ---- Colonnes (métadonnées du document) --------------------------------------------------------------------------
    const F5 = 'Colonnes';
    const meta = input.meta || null;
    const tables = meta ? rowsOf(meta.tables) : null, columns = meta ? rowsOf(meta.columns) : null;
    const target = tables ? tables.find(table => table.tableId === 'Projets') : null;
    const columnOf = (tableId, colId) => { const t = tables ? tables.find(table => table.tableId === tableId) : null; return t && columns ? columns.find(col => col.parentId === t.id && col.colId === colId) : null; };
    if (!target || !columns) {
      add(unmeasured(F5, 'meta', 'Types et formules des colonnes', 'métadonnées du document illisibles'));
    } else {
      const parentCol = columnOf('Projets', PARENT);
      if (parentCol) {
        const display = parentCol.visibleCol ? columns.find(col => col.id === parentCol.visibleCol) : null;
        const isRef = /^Ref:Projets$/.test(text(parentCol.type));
        add(check(F5, 'parent-type', 'Colonne « Projet parent »', 'Une référence vers Projets, qui affiche l\'acronyme : avec des homonymes, l\'acronyme seul donne deux lignes identiques (ajouter le type dans une colonne d\'affichage).', isRef ? 0 : 1, 1, {
          plain: true, level: isRef ? 'info' : 'warn', note: `type ${text(parentCol.type) || '?'} · affiche ${display ? display.colId : (parentCol.visibleCol ? '#' + parentCol.visibleCol : 'le numéro de ligne')}${parentCol.isFormula ? ' · colonne calculée' : ''}`
        }));
      }
      const typed = ['Type_projet', 'Part_Idex', 'Part_recette_RNA_PREMAT_MAT', 'Bailleur', 'Renouvellement_ou_Creation'].map(id => columnOf('Projets', id)).filter(Boolean);
      add(check(F5, 'types', 'Types des colonnes voisines', 'Co-financement : type non imposé (la fiche s\'adapte). Bailleur, Type et Renouvellement ou Création : des choix saisis, pas des références.', typed.length, typed.length, { plain: true, level: 'info', note: typed.map(col => `${col.colId} : ${text(col.type) || '?'}`).join(' · ') || 'aucune de ces colonnes dans Projets' }));
      const notif = columnOf('Projets', 'remplissage_automatique_Notifications');
      if (notif) {
        const byName = /(\$|rec\.)Projet\b/.test(text(notif.formula)) && !/(\$|rec\.)id\b/.test(text(notif.formula));
        add(check(F5, 'notif-default', 'Notification liée au nom', 'La valeur par défaut de remplissage_automatique_Notifications prend le nom du projet comme clé : deux lignes de même nom peuvent partager ou recréer la notification.', byName ? 1 : 0, 1, { note: `formule : ${text(notif.formula).replace(/\s+/g, ' ').replace(/^return\s+(Notifications\.)?/, '').trim().slice(0, 60) || '(aucune)'}` }));
      }
      const duplicates = [['Projets', 'Duplica_dans_Projet'], ['Notifications', 'Duplica_dans_Projet']].filter(([tableId, colId]) => columnOf(tableId, colId));
      add(check(F5, 'duplica', 'Formules « doublon par nom »', 'Duplica_dans_Projet vaut vrai pour toute ligne qui a un homonyme, donc pour chaque réattribution : un même nom n\'est pas un doublon. Personne ne la lit.', duplicates.length, 2, { note: duplicates.map(([tableId]) => tableId).join(' · ') }));
    }

    const counts = { warn: out.filter(item => item.level === 'warn').length, ok: out.filter(item => item.level === 'ok').length, na: out.filter(item => item.level === 'na').length, info: out.filter(item => item.level === 'info').length };
    return { total, lignes: lignes ? lignes.length : null, checks: out, counts, unavailable: { lignes: !lignes, programmes: !programmes, grands: !grands, meta: !(target && columns) }, at: input.at || null };
  }

  const GLYPH = { warn: '⚠', ok: '✓', info: '·', na: '—' };
  function reportLines(result) {
    if (!result) return ['Structure : rien de mesuré. Clique sur « Mesurer Projets » (lecture seule, quelques lectures Grist).'];
    const out = [];
    const when = result.at ? new Date(result.at).toLocaleString('fr-FR') : '';
    out.push(`Structure de Projets — mesure${when ? ' du ' + when : ''}`);
    out.push('Lecture seule : rien n\'a été modifié.');
    out.push(`${plural(result.total, 'ligne', 'lignes')} de Projets lues${result.lignes == null ? '' : `, ${plural(result.lignes, 'ligne OPE', 'lignes OPE')}`}.`);
    out.push('Exemples = acronymes de projets : ni personne, ni adresse.');
    const missing = [];
    if (result.unavailable.lignes) missing.push('table Lignes_OPE illisible : les mesures sur les OPE, la fin d\'OPE et le bailleur sont « non mesurées »');
    if (result.unavailable.meta) missing.push('métadonnées du document illisibles : types et formules non vérifiés');
    if (result.unavailable.programmes) missing.push('table Programmes illisible : les exemples n\'ont pas de programme');
    missing.forEach(item => out.push('  ⚠ ' + item));
    out.push(`Légende : ⚠ à regarder (${result.counts.warn}) · ✓ rien à signaler (${result.counts.ok}) · · à savoir (${result.counts.info}) · — non mesurable (${result.counts.na}).`);
    let family = '';
    result.checks.forEach(item => {
      if (item.family !== family) { family = item.family; out.push(''); out.push(family.toUpperCase()); }
      if (item.level === 'na') { out.push(`  ${GLYPH.na} ${item.label} : non mesurable (${item.note})`); return; }
      const ratio = item.of ? `${item.count} / ${item.of}` : `${item.count}`;
      out.push(`  ${GLYPH[item.level]} ${item.label}${item.plain ? '' : ' : ' + ratio}${item.note ? (item.plain ? ' : ' : ' — ') + item.note : ''}`); // « plain » : une description (type d'une colonne), pas un compte
      item.examples.forEach(ex => out.push(`      - ${ex.label}${ex.type && ex.type !== 'Projet' ? ' · ' + ex.type : ''}${ex.programme ? ' · ' + ex.programme : ''}${ex.note ? ' · ' + ex.note : ''}${ex.id ? ' (#' + ex.id + ')' : ''}`));
      if (item.count > item.examples.length && item.examples.length) out.push(`      … et ${item.count - item.examples.length} autres`);
    });
    return out;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Lecture du document
  // ------------------------------------------------------------------------------------------------------------------
  async function readRaw(docApi, name) { try { return await docApi.fetchTable(name); } catch (err) { return null; } }

  let last = null;

  async function measure() {
    const grist = global.CoreGrist;
    if (!grist) throw new Error('CoreGrist indisponible');
    await grist.ready();
    const docApi = grist.gristInstance.docApi;
    const names = ['Projets', 'Lignes_OPE', 'Programmes', 'Grands_Programmes', '_grist_Tables', '_grist_Tables_column'];
    const [projets, lignes, programmes, grands, tables, columns] = await Promise.all(names.map(name => readRaw(docApi, name)));
    if (!projets) throw new Error('table Projets illisible');
    last = analyse({ projets, lignes, programmes, grands, meta: tables && columns ? { tables, columns } : null, at: Date.now() });
    return last;
  }

  global.StructureAudit = {
    analyse, measure, isEmptyValue,
    last: () => last,
    reportLines: result => reportLines(result === undefined ? last : result),
    _reset() { last = null; }
  };
})(window);
