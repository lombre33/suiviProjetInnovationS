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
 *  - DOUBLONS (point 14, 07/12) : lignes de Projets de même nom ET de même Type qui partagent une OPE ou les mêmes montants, lignes vides qui
 *    doublent un projet, même nom et même Type sans rien en commun, noms contenus l'un dans l'autre sur la même OPE ; avec, pour chaque groupe, la
 *    ligne à garder (celle que le plus de références visent) et les références (notifications, points d'ODJ…) à reporter si on les fusionnait ;
 *  - DÉCISIONS D'INSTANCES (14/12/2026, « est-ce que tu récupères les numéros de décision ? ») : la table `Suivi_Descisions_Instances` (colonnes, nombre de décisions,
 *    décisions sans séance), les projets reliés par `numero_decision`, et combien des numéros du DERNIER envoi d'UB Invest s'y retrouvent tels quels (noms de colonnes,
 *    comptages et numéros seulement : jamais une personne) — pour savoir comment les rattacher AVANT d'écrire quoi que ce soit ;
 *  - BAILLEUR : choix saisi dans Projets ≠ bailleur noté sur les lignes OPE ;
 *  - COLONNES : type et colonne affichée de « Projet parent », types des colonnes de co-financement, valeur par défaut de la notification
 *    (le nom du projet comme clé), formules « doublon par nom ».
 *
 * LECTURE SEULE : aucune écriture dans Grist. Les exemples sont des acronymes de projets (jamais de personnes, jamais d'adresses). Lu par le Contrôle de gestion et
 * l'Import (case « Doublons ») : jamais un outil à part.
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
  const MAX_REF_TABLES = 12; // tables lues pour compter les références vers Projets (le document en compte une dizaine)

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
  const needsParent = value => isDerived(value) || typeKey(value) === 'arret'; // « Arret » (15/12/2026) : projet fils créé à l'arrêt d'un projet, toujours rattaché à un parent
  const typeLabel = value => { const key = typeKey(value); return !key || key === 'projet' ? 'Projet' : (key === 'reattribution' ? 'Réattribution' : key === 'prolongation' ? 'Prolongation' : key === 'arret' ? 'Arrêt' : text(value)); };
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

  const DECISIONS_TABLE = 'Suivi_Descisions_Instances'; // (sic) le nom réel de la table dans le document
  // Colonnes dont on montre quelques valeurs : des numéros de décision, jamais une personne (un nom de colonne qui évoque une personne, un téléphone ou une adresse est exclu d'office).
  const NUMBER_COLUMN = /num[eé]ro|(^|_)num(_|$)|n°|^n_|code|decision|programme/i;
  const PERSONAL_COLUMN = /tel|phone|mail|nom|prenom|personne|porteur|signataire|decideur|referent|auteur|cree/i;
  const DECISION_EXAMPLES = 5;
  const DECISION_SHAPE_LENGTH = 70; // une cellule peut lister des dizaines de numéros : on n'en montre que le début
  // Une cellule de la table peut porter PLUSIEURS numéros (liste séparée par des espaces, virgules, points-virgules ou retours à la ligne) : on les compte un à un.
  const decisionTokens = value => (typeof value === 'string' ? value.split(/[\s;,|]+/).map(token => token.replace(/^[(\["']+|[)\]"'.:]+$/g, '')).filter(Boolean) : []);
  const dayOfNumber = number => { const found = /^(\d{4})(\d{2})(\d{2})_\d+$/.exec(text(number).trim()); return found ? `${found[1]}-${found[2]}-${found[3]}` : ''; };
  const decisionKey = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '').trim();

  // Colonnes d'une table d'après les métadonnées du document : [{ colId, type, formula }] ; null si illisibles.
  function columnsListOf(meta, tableId) {
    if (!meta || !meta.tables || !meta.columns) return null;
    const index = (meta.tables.tableId || []).indexOf(tableId);
    if (index < 0) return null;
    const tableRef = meta.tables.id[index];
    return (meta.columns.id || []).map((id, i) => ({ id, colId: meta.columns.colId[i], type: text(meta.columns.type[i]), parentId: meta.columns.parentId[i], formula: !!(meta.columns.isFormula || [])[i] }))
      .filter(col => col.parentId === tableRef && !/^gristHelper_/.test(col.colId));
  }

  // Les numéros de décision du DERNIER envoi d'UB Invest, tels quels : « N° décision » (liste séparée par ; , ou retour) et le JSON « Détail des décisions » ([{ n, d, a, s }]).
  function ubDecisionNumbers(rows) {
    const found = [];
    (rows || []).forEach(row => {
      text(row.N_decision).split(/[;,\n]/).map(item => item.trim()).filter(Boolean).forEach(item => found.push(item));
      try { const list = JSON.parse(text(row.Detail_decisions) || '[]'); if (Array.isArray(list)) list.forEach(item => { if (item && item.n) found.push(text(item.n).trim()); }); } catch (err) { /* colonne absente ou texte libre : ignoré */ }
    });
    return unique(found.filter(Boolean));
  }

  function decisionChecks(decisions, kit) {
    const { add, projets, total, hasColumn, columnsOfTable } = kit;
    const F7 = 'Décisions d\'instances';
    if (!decisions || !decisions.table) {
      add(unmeasured(F7, 'dec-table', 'Table des décisions d\'instances', decisions && decisions.failed ? `table ${DECISIONS_TABLE} illisible (règle d'accès ?)` : `table ${DECISIONS_TABLE} non lue`));
      return;
    }
    const rows = rowsOf(decisions.table) || [];
    const cols = columnsOfTable(DECISIONS_TABLE) || Object.keys(decisions.table).filter(key => key !== 'id').map(colId => ({ colId, type: '?' }));
    add(check(F7, 'dec-table', 'Table des décisions d\'instances', 'Une ligne par décision d\'une instance ; Projets.numero_decision y pointe.', rows.length, 0, {
      level: 'info', plain: true, note: `${plural(rows.length, 'décision', 'décisions')} · colonnes : ${cols.map(col => `${col.colId}${col.type ? ' (' + col.type + ')' : ''}`).join(', ') || 'aucune'}`
    }));
    const linked = hasColumn('numero_decision') ? projets.filter(row => refId(row.numero_decision)) : null;
    if (linked) {
      const perDecision = new Map();
      linked.forEach(row => perDecision.set(refId(row.numero_decision), (perDecision.get(refId(row.numero_decision)) || 0) + 1));
      const biggest = Math.max(0, ...perDecision.values());
      add(check(F7, 'dec-linked', 'Projets reliés à une décision', 'Projets.numero_decision renseigné (une même décision peut porter plusieurs projets).', linked.length, total, {
        level: 'info', note: linked.length ? `vers ${plural(perDecision.size, 'décision distincte', 'décisions distinctes')}, au plus ${plural(biggest, 'projet', 'projets')} sur la même` : ''
      }));
    } else add(unmeasured(F7, 'dec-linked', 'Projets reliés à une décision', 'colonne numero_decision absente'));
    if (rows.length && Object.prototype.hasOwnProperty.call(rows[0], 'Edition_de_l_instance')) {
      const orphans = rows.filter(row => !refId(row.Edition_de_l_instance));
      add(check(F7, 'dec-no-session', 'Décisions sans séance d\'instance', 'Une décision doit être rattachée à la séance qui l\'a prise (Edition_de_l_instance).', orphans.length, rows.length));
    }
    const ub = decisions.ub || null;
    if (!ub) {
      add(unmeasured(F7, 'dec-ub', 'N° d\'UB Invest absents de la table', 'dernier envoi d\'UB Invest illisible'));
    } else if (!ub.length) {
      add(unmeasured(F7, 'dec-ub', 'N° d\'UB Invest absents de la table', 'le dernier envoi ne cite aucun numéro de décision'));
    } else {
      const textColumns = Object.keys(decisions.table).filter(key => key !== 'id' && (decisions.table[key] || []).some(value => typeof value === 'string' && value.trim()));
      // Pour chaque colonne texte : numéro (normalisé) -> lignes de la table qui le portent, une cellule pouvant en lister plusieurs.
      const scored = textColumns.map(column => {
        const where = new Map();
        (decisions.table[column] || []).forEach((value, index) => decisionTokens(value).forEach(token => {
          const key = decisionKey(token); if (!where.has(key)) where.set(key, new Set()); where.get(key).add(decisions.table.id[index]);
        }));
        return { column, where, hits: ub.filter(number => where.has(decisionKey(number))) };
      }).sort((a, b) => b.hits.length - a.hits.length);
      const best = scored[0] && scored[0].hits.length ? scored[0] : null;
      const missing = best ? ub.filter(number => !best.hits.includes(number)) : ub;
      const several = best ? best.hits.filter(number => best.where.get(decisionKey(number)).size > 1) : [];
      add(check(F7, 'dec-ub', 'N° d\'UB Invest absents de la table', 'Numéros du dernier envoi (« N° décision » et « Détail des décisions »), cherchés un à un dans les cellules texte de la table (une cellule peut en lister plusieurs ; casse et espaces ignorés).', missing.length, ub.length, {
        level: best && !missing.length ? 'ok' : 'warn',
        note: best ? `trouvés dans la colonne « ${best.column} » : ${best.hits.length} sur ${ub.length}${several.length ? ` · ${plural(several.length, 'numéro cité par plusieurs décisions', 'numéros cités par plusieurs décisions')}` : ''}` : `aucune colonne texte de la table ne contient un numéro d'UB Invest (${plural(ub.length, 'numéro', 'numéros')} cités)`,
        examples: missing.slice(0, DECISION_EXAMPLES).map(number => ({ label: number, note: 'absent de la table', noId: true }))
      }));
      if (best) {
        const rowsWith = new Set(); best.where.forEach((ids, key) => { if (ub.some(number => decisionKey(number) === key)) ids.forEach(id => rowsWith.add(id)); });
        add(check(F7, 'dec-rows-ub', 'Décisions de la table sans numéro d\'UB Invest', 'Lignes de la table dont la colonne porte au moins un numéro du dernier envoi.', rows.length - rowsWith.size, rows.length, { level: 'info', note: `${rowsWith.size} sur ${rows.length} portent au moins un numéro d'UB Invest` }));
      }
      // Un numéro d'UB Invest « AAAAMMJJ_n » porte le jour de sa séance : la table range-t-elle ses décisions sous la séance de ce jour, et les numéros absents ont-ils une séance où se ranger ?
      const sessions = decisions.sessions || null;
      if (sessions && Array.isArray(sessions.id)) {
        const dayOfSession = new Map();
        sessions.id.forEach((id, index) => { const value = (sessions.date || [])[index]; if (typeof value === 'number' && value > 0) dayOfSession.set(id, new Date(value * 1000).toISOString().slice(0, 10)); });
        const days = new Set(dayOfSession.values());
        const dated = missing.filter(number => dayOfNumber(number));
        if (dated.length) {
          const without = dated.filter(number => !days.has(dayOfNumber(number)));
          add(check(F7, 'dec-ub-session', 'N° d\'UB Invest absents, sans séance du même jour', 'Un numéro d\'UB Invest « AAAAMMJJ_n » est celui de la séance du jour AAAAMMJJ : Suivi_Instance a-t-il une séance ce jour-là ?', without.length, dated.length, {
            level: 'info', note: `${dated.length - without.length} ont une séance du même jour, ${without.length} n'en ont pas${missing.length > dated.length ? ` · ${plural(missing.length - dated.length, 'numéro n\'a', 'numéros n\'ont')} pas la forme AAAAMMJJ_n` : ''}`,
            examples: without.slice(0, DECISION_EXAMPLES).map(number => ({ label: number, note: 'aucune séance ce jour-là', noId: true }))
          }));
        }
        const rowIndex = new Map(); (decisions.table.id || []).forEach((id, index) => rowIndex.set(id, index));
        const datedHits = best ? best.hits.filter(number => dayOfNumber(number)) : [];
        if (datedHits.length && Array.isArray(decisions.table.Edition_de_l_instance)) {
          const offDay = datedHits.filter(number => {
            const wanted = dayOfNumber(number);
            return ![...best.where.get(decisionKey(number))].some(id => dayOfSession.get(refId(decisions.table.Edition_de_l_instance[rowIndex.get(id)])) === wanted);
          });
          add(check(F7, 'dec-date-seance', 'Décisions trouvées rangées sous une autre séance que leur jour', 'Pour un numéro « AAAAMMJJ_n » trouvé : la séance de sa ligne est-elle celle du jour AAAAMMJJ ?', offDay.length, datedHits.length, {
            level: 'info', note: offDay.length ? `${datedHits.length - offDay.length} sous la séance de leur jour` : 'toutes sous la séance de leur jour',
            examples: offDay.slice(0, DECISION_EXAMPLES).map(number => ({ label: number, note: 'séance d\'un autre jour', noId: true }))
          }));
        }
      }
      // Essai à blanc du rattachement (rien n'est écrit) : pour chaque projet, les décisions que le dernier envoi cite pour ses OPE, retrouvées dans la table, face à `numero_decision` d'aujourd'hui.
      if (best && decisions.ubByOpe && hasColumn('numero_decision') && Array.isArray(kit.lignes)) {
        const codeOfLine = new Map(kit.lignes.map(line => [line.id, text(line.N_OPE).trim().toUpperCase()]));
        const kinds = { ok: 0, toLink: 0, several: 0, other: 0, unverifiable: 0, absent: 0, none: 0 };
        const others = [];
        projets.forEach(row => {
          const codes = unique(SLOTS.flatMap(slot => listIds(row[`Ligne_OPE${slot}`])).map(id => codeOfLine.get(id)).filter(Boolean));
          const numbers = unique(codes.flatMap(code => decisions.ubByOpe[code] || []));
          if (!numbers.length) { kinds.none += 1; return; }
          const targets = new Set(); numbers.forEach(number => (best.where.get(decisionKey(number)) || []).forEach(id => targets.add(id)));
          const current = refId(row.numero_decision);
          if (current) {
            if (targets.has(current)) kinds.ok += 1;
            else if (targets.size) { kinds.other += 1; others.push({ label: text(row.Acronyme) || text(row.Projet) || `#${row.id}`, note: 'relié à une autre décision que celles d\'UB Invest', noId: true }); }
            else kinds.unverifiable += 1;
          } else if (targets.size === 1) kinds.toLink += 1;
          else if (targets.size > 1) kinds.several += 1;
          else kinds.absent += 1;
        });
        const todo = kinds.toLink + kinds.several + kinds.other;
        add(check(F7, 'dec-projets', 'Projets à relier à leur décision (essai, rien écrit)', 'Pour chaque projet : les numéros que le dernier envoi cite pour ses OPE, cherchés dans la table, face à Projets.numero_decision.', todo, projets.length, {
          level: 'info',
          note: [`${kinds.ok} déjà reliés à une de leurs décisions`, `${kinds.toLink} à relier (une seule décision possible)`, `${kinds.several} avec plusieurs décisions possibles`, `${kinds.other} reliés à une autre décision`, `${kinds.unverifiable} reliés, numéros d'UB Invest absents de la table`, `${kinds.absent} vides, numéros d'UB Invest absents de la table`, `${kinds.none} sans numéro chez UB Invest (pas d'OPE, ou aucune décision citée)`].join(' · '),
          examples: others.slice(0, DECISION_EXAMPLES)
        }));
      }
      const shown = textColumns.filter(column => NUMBER_COLUMN.test(column) && !PERSONAL_COLUMN.test(column)).slice(0, 3);
      shown.forEach(column => {
        const values = unique((decisions.table[column] || []).filter(value => typeof value === 'string' && value.trim()).map(value => value.trim().replace(/\s+/g, ' ').slice(0, DECISION_SHAPE_LENGTH))).slice(0, 3);
        add({ key: 'dec-format-' + column, family: F7, label: `Forme des valeurs de « ${column} »`, help: '', count: 0, of: 0, level: 'info', plain: true, note: values.join(' · ') || 'vide', examples: [] });
      });
    }
  }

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
      const derived = projets.filter(row => needsParent(row.Type_projet));
      const derivedBare = derived.filter(row => !parentOf(row));
      add(check(F1, 'derived-no-parent', 'Réattribution, prolongation ou arrêt sans parent', 'Une ligne de type Réattribution, Prolongation ou Arrêt doit dire de quel projet elle est la suite ou le fils : sans parent, le Dashboard la montre seule.', derivedBare.length, derived.length, { examples: take(derivedBare) }));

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

    // ---- Doublons ----------------------------------------------------------------------------------------------------
    // Une réattribution ou une prolongation de même nom n'est PAS un doublon (le Type compte, js/core/project-type.js) : un doublon est une paire de
    // lignes de même nom ET de même Type, que « Projet parent » ne relie pas, qui se recoupent (même OPE, mêmes montants) ou dont l'une est vide.
    const F6 = 'Doublons';
    {
      const incoming = Array.isArray(input.incoming) ? input.incoming : null;
      const refsOf = new Map(), refTables = new Map(); // id de projet -> nombre de références entrantes ; id -> { table: nombre }
      (incoming || []).forEach(ref => (ref.values || []).forEach(value => listIds(value).forEach(id => {
        refsOf.set(id, (refsOf.get(id) || 0) + 1);
        if (!refTables.has(id)) refTables.set(id, new Map());
        refTables.get(id).set(ref.table, (refTables.get(id).get(ref.table) || 0) + 1);
      })));
      const ligneKind = new Map((lignes || []).map(row => [row.id, text(row.Type_ligne_OPE)]));
      const opesOf = row => unique(SLOTS.flatMap(slot => listIds(row[`Ligne_OPE${slot}`])));
      // Colonnes de montants de Projets : types numériques d'après les métadonnées (sinon toute colonne dont le nom dit « montant » ou une année de budget).
      const metaCols = input.meta && input.meta.columns, metaTables = input.meta && input.meta.tables;
      const projetsTableId = metaTables ? (metaTables.id || []).filter((id, index) => metaTables.tableId[index] === 'Projets')[0] : 0;
      const numericTypes = new Set(['Numeric', 'Int', 'Currency']);
      const metaType = new Map(); // colonne de Projets -> son type d'après les métadonnées (une colonne absente des métadonnées n'est pas exclue)
      if (metaCols && projetsTableId) (metaCols.id || []).forEach((id, index) => { if ((metaCols.parentId || [])[index] === projetsTableId) metaType.set(metaCols.colId[index], (metaCols.isFormula || [])[index] ? 'formula' : text((metaCols.type || [])[index]).split('(')[0]); });
      const AMOUNT_NAME = /^c20\d\d_|montant|^part_/i;
      const amountCols = projets.length ? Object.keys(projets[0]).filter(col => col !== 'id' && AMOUNT_NAME.test(col) && (!metaType.has(col) || numericTypes.has(metaType.get(col)))) : [];
      const amountKey = row => amountCols.map(col => [col, row[col]]).filter(([, value]) => typeof value === 'number' && value !== 0).map(([col, value]) => `${col}=${value}`).join('|');
      const info = new Map(projets.map(row => {
        const opes = opesOf(row), amounts = amountKey(row), refs = refsOf.get(row.id) || 0, instance = refId(row.Instance_ratachee);
        return [row.id, { row, opes, amounts, refs, instance, empty: !opes.length && !amounts && !instance && !refs }];
      }));
      const richness = id => { const item = info.get(id); return item.refs * 1000 + item.opes.length * 100 + (item.amounts ? 10 : 0) + (item.instance ? 1 : 0); };
      const order = ids => ids.slice().sort((a, b) => richness(b) - richness(a) || a - b); // la plus fournie d'abord, à égalité la plus ancienne

      const nameGroups = new Map();
      projets.forEach(row => unique([fold(row.Acronyme), fold(row.Projet)]).filter(name => !isGeneric(name)).forEach(name => {
        if (!nameGroups.has(name)) nameGroups.set(name, []);
        nameGroups.get(name).push(row.id);
      }));
      const sameKind = (a, b) => {
        const A = info.get(a).row, B = info.get(b).row;
        const typeA = isPlain(A.Type_projet) ? 'projet' : typeKey(A.Type_projet), typeB = isPlain(B.Type_projet) ? 'projet' : typeKey(B.Type_projet);
        const progA = refId(A.Programme), progB = refId(B.Programme);
        return typeA === typeB && (!progA || !progB || progA === progB) && rootOf.get(a) !== rootOf.get(b);
      };
      const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
      const dsu = new Map(projets.map(row => [row.id, row.id]));
      const dfind = id => { while (dsu.get(id) !== id) { dsu.set(id, dsu.get(dsu.get(id))); id = dsu.get(id); } return id; };
      const eligible = new Set(), pairSignals = new Map(); // paires de même nom, même Type, non reliées ; signaux d'une paire qui se recoupe
      nameGroups.forEach(ids => { for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i], b = ids[j];
        if (!sameKind(a, b)) continue;
        eligible.add(pairKey(a, b));
        const A = info.get(a), B = info.get(b), found = [];
        if (A.opes.some(id => B.opes.includes(id))) found.push('même OPE');
        if (A.amounts && A.amounts === B.amounts) found.push('mêmes montants');
        if (found.length) { pairSignals.set(pairKey(a, b), found); dsu.set(dfind(b), dfind(a)); }
      } });
      const clusters = new Map(); // racine -> ids
      projets.forEach(row => { const root = dfind(row.id); if (!clusters.has(root)) clusters.set(root, []); clusters.get(root).push(row.id); });
      const strong = Array.from(clusters.values()).filter(ids => ids.length > 1).map(ids => {
        const found = new Set();
        pairSignals.forEach((list, key) => { const [a, b] = key.split('|').map(Number); if (ids.includes(a) && ids.includes(b)) list.forEach(item => found.add(item)); });
        return { ids: order(ids), signals: Array.from(found) };
      });
      const strongIds = new Set(strong.flatMap(cluster => cluster.ids));

      // Lignes vides : même nom, même Type, sans OPE, montant, instance ni référence, face à une ligne fournie (ou à d'autres lignes vides).
      const shells = [], shellIds = new Set();
      nameGroups.forEach(ids => {
        const empties = ids.filter(id => !strongIds.has(id) && !shellIds.has(id) && info.get(id).empty && ids.some(other => other !== id && eligible.has(pairKey(id, other))));
        if (!empties.length) return;
        const partners = unique(empties.flatMap(id => ids.filter(other => other !== id && !empties.includes(other) && eligible.has(pairKey(id, other)))));
        const group = unique(empties.concat(order(partners).slice(0, 1)));
        if (group.length < 2) return;
        empties.forEach(id => shellIds.add(id));
        shells.push({ ids: order(group), signals: ['lignes vides'] });
      });
      const claimed = new Set([...strongIds, ...shellIds]);
      // Même nom, même Type, rien en commun : à regarder (poste en plus, ou vrai doublon saisi autrement).
      const sames = [], sameSeen = new Set();
      nameGroups.forEach(ids => {
        const left = ids.filter(id => !claimed.has(id));
        const cluster = new Set();
        for (let i = 0; i < left.length; i += 1) for (let j = i + 1; j < left.length; j += 1) if (eligible.has(pairKey(left[i], left[j]))) { cluster.add(left[i]); cluster.add(left[j]); }
        if (!cluster.size) return;
        const key = Array.from(cluster).sort((a, b) => a - b).join(',');
        if (sameSeen.has(key)) return;
        sameSeen.add(key);
        sames.push({ ids: order(Array.from(cluster)), signals: [] });
      });
      // Noms contenus l'un dans l'autre sur la même OPE (« Fab Lab Coh@bit » / « Fab Lab Coh@bit Emploi Etudiant ») : deux lignes de même OPE que rien ne relie.
      const near = [], nearSeen = new Set();
      const contained = (shorter, longer) => shorter.length >= 6 && shorter !== longer && (longer.startsWith(`${shorter} `) || longer.endsWith(` ${shorter}`) || longer.includes(` ${shorter} `));
      const namesOf = row => unique([fold(row.Acronyme), fold(row.Projet)]).filter(name => !isGeneric(name));
      const onOpe = new Map();
      projets.forEach(row => info.get(row.id).opes.forEach(id => { if (!onOpe.has(id)) onOpe.set(id, []); onOpe.get(id).push(row.id); }));
      onOpe.forEach((ids, opeId) => { for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i], b = ids[j];
        if (rootOf.get(a) === rootOf.get(b) || (dfind(a) === dfind(b))) continue;
        const A = info.get(a).row, B = info.get(b).row;
        const hit = namesOf(A).some(na => namesOf(B).some(nb => contained(na, nb) || contained(nb, na)));
        if (!hit) continue;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (nearSeen.has(key)) continue;
        nearSeen.add(key);
        near.push({ ids: order([a, b]), signals: [`même OPE${ligneKind.get(opeId) === 'RH' ? ' (RH)' : ''}`] });
      } });

      // Doublons et lignes vides : « #2 garder · #1 #3 » (la ligne que le plus de références visent d'abord) ; les cas douteux listent seulement les lignes.
      const clusterExample = merge => cluster => {
        const first = info.get(cluster.ids[0]).row;
        const lines = merge ? `#${cluster.ids[0]} garder · ${cluster.ids.slice(1).map(id => `#${id}`).join(' ')}` : cluster.ids.map(id => `#${id}`).join(' · ');
        return Object.assign(example(first, `${lines}${cluster.signals.length ? ' · ' + cluster.signals.join(' · ') : ''}`), { noId: true });
      };
      const mark = (list, merge) => ({ examples: list.slice(0, EXAMPLES).map(clusterExample(!!merge)), clusters: list.map(cluster => ({ ids: cluster.ids, signals: cluster.signals })) });
      const groupsTotal = Array.from(nameGroups.values()).filter(ids => ids.length > 1).length;
      const rowsIn = list => list.reduce((sum, cluster) => sum + cluster.ids.length, 0);
      add(check(F6, 'dup-sure', 'Doublons quasi sûrs', 'Même nom, même Type, que « Projet parent » ne relie pas, et la même ligne OPE ou les mêmes montants : le même projet saisi plusieurs fois (l\'import répété, une création à la main). La première ligne est celle que le plus de références visent.', strong.length, groupsTotal, Object.assign({ note: strong.length ? `${plural(rowsIn(strong), 'ligne', 'lignes')}, dont ${plural(rowsIn(strong) - strong.length, 'en trop', 'en trop')}` : '' }, mark(strong, true))));
      add(incoming
        ? check(F6, 'dup-shell', 'Lignes vides qui doublent un projet', 'Même nom et même Type qu\'une autre ligne, sans OPE, sans montant, sans instance et sans aucune notification ni point d\'ODJ : le reste d\'un import ou d\'une création abandonnée.', shells.length, groupsTotal, Object.assign({ note: shells.length ? `${plural(rowsIn(shells), 'ligne', 'lignes')}, dont ${plural(rowsIn(shells) - shells.length, 'en trop', 'en trop')}` : '' }, mark(shells, true)))
        : unmeasured(F6, 'dup-shell', 'Lignes vides qui doublent un projet', 'références vers Projets non lues (métadonnées illisibles)'));
      add(check(F6, 'dup-same', 'Même nom et même Type, rien en commun', 'Deux lignes de même nom et de même Type, ni la même OPE ni les mêmes montants : un poste en plus, ou un doublon saisi autrement. À ouvrir pour trancher.', sames.length, groupsTotal, mark(sames)));
      add(check(F6, 'dup-near', 'Nom contenu dans un autre, même OPE', 'Deux lignes de même OPE dont l\'un des noms contient l\'autre (« Fab Lab Coh@bit » et « Fab Lab Coh@bit Emploi Etudiant ») : un seul projet mal découpé, ou deux projets qui partagent une OPE.', near.length, onOpe.size ? Array.from(onOpe.values()).filter(ids => ids.length > 1).length : 0, mark(near)));
      const extra = rowsIn(strong) - strong.length + rowsIn(shells) - shells.length;
      add(check(F6, 'dup-extra', 'Lignes en trop si tout est fusionné', 'Lignes de Projets qui disparaîtraient en fusionnant les doublons quasi sûrs et les lignes vides.', extra, total, { level: 'info' }));
      if (!incoming) {
        add(unmeasured(F6, 'dup-refs', 'Références à reporter', 'références vers Projets non lues (métadonnées illisibles)'));
      } else {
        const moved = new Map();
        let movedTotal = 0;
        strong.concat(shells).forEach(cluster => cluster.ids.slice(1).forEach(id => { (refTables.get(id) || new Map()).forEach((count, table) => { moved.set(table, (moved.get(table) || 0) + count); movedTotal += count; }); }));
        const failed = Array.isArray(input.incomingFailed) ? input.incomingFailed : [];
        const where = unique(incoming.map(ref => `${ref.table}.${ref.column}`));
        add(check(F6, 'dup-refs', 'Références à reporter', 'Notifications, points d\'ODJ, postes… qui visent une ligne de trop et devraient être reportés sur la ligne gardée.', movedTotal, incoming.reduce((sum, ref) => sum + (ref.values || []).filter(value => listIds(value).length).length, 0), {
          level: 'info', note: movedTotal ? Array.from(moved).map(([table, count]) => `${table} ${count}`).join(' · ') : ''
        }));
        add(check(F6, 'dup-columns', 'Colonnes qui pointent vers Projets', 'Colonnes de tout le document (hors formules et hors « Projet parent ») qu\'une fusion devrait reporter.', where.length, 0, {
          level: 'info', plain: true, note: `${where.join(' · ') || 'aucune'}${failed.length ? ` — illisibles : ${failed.join(', ')}` : ''}`
        }));
      }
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

    // ---- Décisions d'instances (lecture seule ; mesure demandée par Antoine le 14/12/2026 avant tout rattachement) --------------------------
    if (input.decisions !== undefined) decisionChecks(input.decisions, { add, projets, lignes: input.lignes ? (rowsOf(input.lignes) || []) : null, total, hasColumn, columnsOfTable: tableId => columnsListOf(input.meta, tableId) });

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
    return { total, lignes: lignes ? lignes.length : null, checks: out, counts, unavailable: { lignes: !lignes, programmes: !programmes, grands: !grands, meta: !(target && columns), incoming: !Array.isArray(input.incoming) }, at: input.at || null };
  }

  const GLYPH = { warn: '⚠', ok: '✓', info: '·', na: '—' };
  // `options.family` : ne rapporter que cette famille de mesures (le panneau « Diagnostic », onglet Décisions), avec un en-tête court.
  function reportLines(result, options) {
    if (!result) return ['Structure : rien de mesuré.'];
    const only = options && options.family ? String(options.family) : '';
    const checks = only ? result.checks.filter(item => item.family === only) : result.checks;
    const out = [];
    const when = result.at ? new Date(result.at).toLocaleString('fr-FR') : '';
    if (only) {
      out.push(`${only} — mesure${when ? ' du ' + when : ''}`);
      out.push('Lecture seule : rien n\'a été modifié. Exemples = numéros de décision : ni personne, ni adresse.');
      if (!checks.length) out.push('  Rien de mesuré pour cette famille.');
      out.push(`Légende : ⚠ à regarder · ✓ rien à signaler · · à savoir · — non mesurable.`);
    } else {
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
    }
    let family = '';
    checks.forEach(item => {
      if (item.family !== family) { family = item.family; out.push(''); out.push(family.toUpperCase()); }
      if (item.level === 'na') { out.push(`  ${GLYPH.na} ${item.label} : non mesurable (${item.note})`); return; }
      const ratio = item.of ? `${item.count} / ${item.of}` : `${item.count}`;
      out.push(`  ${GLYPH[item.level]} ${item.label}${item.plain ? '' : ' : ' + ratio}${item.note ? (item.plain ? ' : ' : ' — ') + item.note : ''}`); // « plain » : une description (type d'une colonne), pas un compte
      item.examples.forEach(ex => out.push(`      - ${ex.label}${ex.type && ex.type !== 'Projet' ? ' · ' + ex.type : ''}${ex.programme ? ' · ' + ex.programme : ''}${ex.note ? ' · ' + ex.note : ''}${ex.id && !ex.noId ? ' (#' + ex.id + ')' : ''}`));
      if (item.count > item.examples.length && item.examples.length) out.push(`      … et ${item.count - item.examples.length} autres`);
    });
    return out.reduce((lines, line) => lines.concat(wrap(line)), []);
  }

  // Une ligne du rapport ne dépasse pas la largeur du panneau (le champ ne passe pas à la ligne) : coupée à un séparateur, la suite en retrait.
  function wrap(line, width) {
    const limit = width || 88, lines = [];
    let rest = line;
    while (rest.length > limit) {
      let cut = -1;
      [' — ', ' · ', ' ('].forEach(sep => { const at = rest.lastIndexOf(sep, limit); if (at > 24 && at > cut) cut = at; });
      if (cut < 0) break;
      lines.push(rest.slice(0, cut));
      rest = '      ' + rest.slice(cut + 1);
    }
    lines.push(rest);
    return lines;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Lecture du document
  // ------------------------------------------------------------------------------------------------------------------
  // Les mêmes numéros, rangés par N° OPE (majuscules) : de quoi relier un projet aux décisions que le dernier envoi cite pour SES OPE.
  function ubDecisionsByOpe(rows) {
    const byOpe = {};
    (rows || []).forEach(row => {
      const code = text(row.N_OPE).trim().toUpperCase(); if (!code) return;
      const numbers = ubDecisionNumbers([row]); if (!numbers.length) return;
      byOpe[code] = unique((byOpe[code] || []).concat(numbers));
    });
    return byOpe;
  }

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
    // Décisions d'instances : la table et les numéros du DERNIER envoi valide d'UB Invest (lecture seule, comme tout le reste de la mesure).
    const [decisionTable, journal, lots, sessionTable] = await Promise.all([DECISIONS_TABLE, 'Import_Financements', 'Import_Lots', 'Suivi_Instance'].map(name => readRaw(docApi, name)));
    let ubNumbers = null, ubByOpe = null;
    if (journal && global.ImportLotsLogic) { try { const active = global.ImportLotsLogic.activeRows(rowsOf(journal) || [], rowsOf(lots) || []); ubNumbers = ubDecisionNumbers(active); ubByOpe = ubDecisionsByOpe(active); } catch (err) { ubNumbers = null; ubByOpe = null; } }
    const decisions = { table: decisionTable, failed: !decisionTable, ub: ubNumbers, ubByOpe, sessions: sessionTable && Array.isArray(sessionTable.id) ? { id: sessionTable.id, date: sessionTable.date || [] } : null };
    const meta = tables && columns ? { tables, columns } : null;
    // Les colonnes de tout le document qui pointent vers Projets (hors formules et hors « Projet parent ») : ce qu'une fusion devrait reporter.
    let incoming = null; const incomingFailed = [];
    if (meta) {
      const tableName = new Map((tables.id || []).map((id, index) => [id, tables.tableId[index]]));
      const wanted = new Map(); // table -> colonnes
      (columns.id || []).forEach((id, index) => {
        const table = tableName.get(columns.parentId[index]);
        if (!table || table === 'Projets' || (columns.isFormula || [])[index] || !/^Ref(List)?:Projets$/.test(String(columns.type[index] || ''))) return;
        if (!wanted.has(table)) wanted.set(table, []);
        wanted.get(table).push(columns.colId[index]);
      });
      const names = Array.from(wanted.keys()).filter(name => !/^_grist_/.test(name)).slice(0, MAX_REF_TABLES);
      const reads = await Promise.all(names.map(name => readRaw(docApi, name)));
      incoming = [];
      names.forEach((name, index) => {
        if (!reads[index]) { incomingFailed.push(name); return; }
        wanted.get(name).forEach(column => { if (reads[index][column]) incoming.push({ table: name, column, values: reads[index][column] }); });
      });
    }
    last = analyse({ projets, lignes, programmes, grands, meta, incoming, incomingFailed, decisions, at: Date.now() });
    last.raw = { projets, lignes, meta, incoming: incoming || [], incomingFailed }; // lu par la fusion des doublons (js/pages/duplicates-logic.js)
    return last;
  }

  global.StructureAudit = {
    analyse, measure, isEmptyValue, ubDecisionNumbers, ubDecisionsByOpe, _wrap: wrap,
    last: () => last,
    reportLines: (result, options) => reportLines(result === undefined ? last : result, options),
    DECISIONS_FAMILY: 'Décisions d\'instances',
    _reset() { last = null; }
  };
})(window);
