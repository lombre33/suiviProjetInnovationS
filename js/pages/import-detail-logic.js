/**
 * Import mensuel du détail des dépenses (export FD02 « Consommation détaillée des AE ») — règles pures (aucun accès au DOM ni à Grist).
 * Testées dans tests/suite-import-detail.js. Aucune donnée réelle : fichiers fictifs.
 *
 * Le fichier (une ligne par objet de gestion : engagement juridique, etc.) est lu dans le navigateur, comparé à la table `Depenses_OPE` que lit le
 * Dashboard, relu par la personne, puis écrit avec le journal d'import (annulable). Le fichier de Grist n'est jamais vidé : on ne sait pas encore si
 * chaque envoi du FD02 reprend tout l'exercice ou seulement le dernier mois (le seul exemple reçu n'a qu'une ligne). Une ligne de Grist se retrouve
 * donc par sa CLÉ (exercice, code opération, type d'objet, numéro d'engagement, nature, sous SO, code analytique, destination), pas par sa position :
 *  - dans le fichier et pas dans Grist : ajoutée ; dans les deux, avec des valeurs qui diffèrent : modifiée (seul ce qui change est écrit) ;
 *  - dans Grist et plus dans le fichier : gardée, comptée à part (jamais supprimée) ;
 *  - une clé répétée dans le fichier : les lignes sont numérotées dans l'ordre du fichier, et la personne en est avertie.
 * Colonnes écrites : celles de Depenses_OPE (créée par le Dashboard à sa première ouverture, ou ici si elle manque).
 */
(function (global) {
  'use strict';

  const L = () => global.ImportHistoriqueLogic;
  const text = value => (value == null ? '' : String(value).trim());
  const toNumber = value => { if (value == null || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; };
  const norm = value => L().normalize(value);
  const TABLE = 'Depenses_OPE';
  const MONEY_TOLERANCE = 0.005;
  const MAX_ERRORS_LISTED = 8;

  // [colonne de Depenses_OPE, en-tête du fichier, type, reconnaissance de l'en-tête (texte normalisé), obligatoire]
  const FIELDS = [
    ['Exercice', 'Exercice', 'Int', h => h === 'exercice', true],
    ['CRB', 'CRB', 'Text', h => h === 'crb'],
    ['SO', 'SO', 'Text', h => h === 'so'],
    ['Sous_SO', 'Sous SO', 'Text', h => h === 'sous so'],
    ['Nature_depense', 'Nature Dépenses', 'Text', h => h === 'nature depenses' || h === 'nature depense'],
    ['Code_operation', 'Code Opération', 'Text', h => h === 'code operation', true],
    ['Reference_externe_operation', 'Référence Externe Opération', 'Text', h => h === 'reference externe operation'],
    ['Code_analytique', 'Code Analytique', 'Text', h => h === 'code analytique'],
    ['Destination', 'Destination', 'Text', h => h === 'destination'],
    ['Libelle_destination', 'Libellé Destination', 'Text', h => h === 'libelle destination'],
    ['Num_EJ', 'N° EJ', 'Text', h => h.startsWith('n ej')],
    ['Type_objet', 'Type Objet', 'Text', h => h === 'type objet'],
    ['Libelle_objet', 'Libellé objet de gestion', 'Text', h => h === 'libelle objet de gestion' || h === 'libelle objet'],
    ['Date_creation', 'Date création Objet', 'Date', h => h.startsWith('date creation')],
    ['Fournisseur', 'Fournisseur', 'Text', h => h === 'fournisseur'],
    ['Etat', 'Etat', 'Text', h => h === 'etat'],
    ['Date_validation', 'Date validation', 'Date', h => h === 'date validation'],
    ['EJ_montant_budgetaire', 'EJ-Montant Budgétaire', 'Numeric', h => h === 'ej montant budgetaire'],
    ['Montant_budgetaire_SF', 'Montant Budgétaire SF', 'Numeric', h => h.startsWith('montant budgetaire')],
    ['AE_consomme_hors_virement', 'AE consommé hors virement', 'Numeric', h => h.startsWith('ae consomme hors')],
    ['AE_consomme_sur_virement', 'AE consommé sur virement', 'Numeric', h => h.startsWith('ae consomme sur')],
    ['AE_consomme', 'Total AE consommé', 'Numeric', h => h === 'total ae consomme', true],
    ['CP_consomme', 'Total CP consommé', 'Numeric', h => h === 'total cp consomme', true],
    ['Domaine', 'Domaine', 'Text', h => h === 'domaine']
  ];
  const typeOf = new Map(FIELDS.map(field => [field[0], field[2]]));
  // Les mêmes colonnes que celles que le Dashboard crée (page-dashboard.js, EXPENSES_COLUMNS) : si la table manque, l'import la crée à l'identique.
  const COLUMNS = FIELDS.map(field => ({ id: field[0], type: field[2] === 'Int' ? 'Int' : field[2] })).concat([{ id: 'Donnees_au', type: 'Date' }]);
  // Le commentaire libre de la personne sur une ligne de dépenses (08/12/2026, Antoine) : colonne à part, créée par le widget au premier enregistrement (import ou premier commentaire).
  // Elle n'est PAS dans FIELDS : l'export ne la connaît pas, la comparaison de planDetail ne la lit ni ne l'écrit jamais, donc un réimport (même fichier, mois suivant) ne la touche pas.
  const COMMENT_COLUMN = 'Commentaire';
  const COMMENT_COLUMNS = [{ id: COMMENT_COLUMN, type: 'Text', description: 'Commentaire libre sur la ligne de dépenses, saisi dans le widget (Import BO). L\'import du fichier FD02 ne le modifie jamais.' }];
  // La grande masse (Fonctionnement / Investissement / Personnel) se LIT dans « Nature Dépenses » (codes FCT, INV, PRS du fichier, voir DashboardLogic.masseOf) : elle n'est jamais stockée à la place de la nature,
  // donc une ligne déjà importée est classée sans réimport et un réimport ne la « modifie » pas. Quand la nature n'est pas reconnue, la personne choisit la masse : elle va dans la colonne `Masse`
  // (même principe que le commentaire : hors de FIELDS, créée au premier choix, jamais écrasée par l'import ; la nature et la clé de la ligne ne bougent pas).
  const MASSE_COLUMN = 'Masse';
  const MASSE_COLUMNS = [{ id: MASSE_COLUMN, type: 'Text', description: 'Grande masse choisie dans le widget (Import BO) quand « Nature Dépenses » n\'est pas reconnue : M10_Fonctionnement, M20_Investissement ou M30_Personnel. L\'import du fichier FD02 ne la modifie jamais.' }];
  const DL = () => global.DashboardLogic;
  const masseLabel = id => (DL() && DL().MASSE_LABELS[id]) || '';
  // Les montants montrés dans la relecture, avec leur libellé court (AE engagé = « EJ-Montant Budgétaire » du fichier, AE et CP consommés = les deux totaux).
  const AMOUNT_VIEW = [['EJ_montant_budgetaire', 'AE engagé', 'EJ-Montant Budgétaire'], ['AE_consomme', 'AE consommé', 'Total AE consommé'], ['CP_consomme', 'CP consommé', 'Total CP consommé']];

  // Libellé d'une ligne de totaux (« Somme : », « Total », « Sous-total », « Total général »…), reconnu sans accent ni casse ni ponctuation. `bare` : le libellé seul dans la cellule.
  const TOTAL_WORDS = new Set(['somme', 'sommes', 'total', 'totaux', 'cumul', 'cumule', 'soustotal']);
  const BARE_TOTAL = /^(?:sous total|sous totaux|grand total|total general|total generale|somme totale|somme generale|cumul general|total|totaux|somme|sommes|cumul)$/;
  function totalLabelOf(cell) {
    if (cell == null || typeof cell === 'number' || (typeof cell === 'object')) return null;
    const n = norm(cell);
    if (!n || /^[\d ]+$/.test(n)) return null;
    if (BARE_TOTAL.test(n)) return { bare: true, sub: n.startsWith('sous') };
    const words = n.split(' ');
    return words.length <= 4 && (TOTAL_WORDS.has(words[0]) || TOTAL_WORDS.has(words[words.length - 1])) ? { bare: false, sub: words.includes('sous') } : null;
  }

  // Lecture du classeur (lignes déjà extraites par XlsxReader). En-têtes reconnus sans accent ni casse, quel que soit leur retour à la ligne ;
  // la date d'extraction vient du titre (« Données au 16/06/2026 11:08:42 »).
  // 08/12/2026 (Antoine, premier import BO réel : « Fichier non chargé : 1 valeur illisible. Ligne 147, « EJ-Montant Budgétaire » : Somme : ») : une cellule ne refuse JAMAIS le fichier.
  //  - la ligne de totaux (« Somme : » dans une colonne de montants, les sommes à côté) est reconnue et mise de côté : elle ne se charge pas, elle SERT de contrôle (`totals`, voir `control`) ;
  //    de même un sous-total, une ligne sans code opération et un en-tête répété à chaque page ;
  //  - une ligne qui a un code opération mais une cellule illisible (du texte dans un montant…) ne se charge pas : elle est rendue dans `pending` (ligne, colonne, valeur lue), avec ce qui
  //    en est lisible (`partial`), pour être corrigée ou ignorée dans l'écran (`settle`) ; le reste du fichier est chargé.
  // `errors` / `errorCount` : les cellules illisibles (pour l'information seulement, plus un refus).
  function readFd02(sheetRows, excelDateToUnix) {
    const rows = sheetRows || [];
    const out = { records: [], pending: [], totals: null, total: 0, ignored: 0, totalRows: 0, repeatedHeaders: 0, blank: 0, errors: [], errorCount: 0, missing: [], unknown: [], donneesAu: null, exercices: [], headerRow: 0, natureColumn: true };
    const headerAt = rows.slice(0, 40).findIndex(row => row && row.some(cell => norm(cell) === 'exercice') && row.some(cell => norm(cell) === 'code operation'));
    if (headerAt < 0) { out.missing = FIELDS.filter(field => field[4]).map(field => field[1]); out.noHeader = true; return out; }
    out.headerRow = headerAt + 1;
    for (let i = 0; i < headerAt && !out.donneesAu; i++) {
      (rows[i] || []).forEach(cell => {
        const match = /donnees au (\d{1,2}) (\d{1,2}) (\d{4})/.exec(norm(cell));
        if (match && !out.donneesAu) {
          const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]), stamp = Date.UTC(year, month - 1, day);
          if (new Date(stamp).getUTCDate() === day) out.donneesAu = stamp / 1000;
        }
      });
    }
    const header = rows[headerAt], columnOf = new Map(), known = new Set();
    header.forEach((cell, i) => {
      const h = norm(cell);
      if (!h) return;
      const field = FIELDS.find(item => !columnOf.has(item[0]) && item[3](h));
      if (field) { columnOf.set(field[0], i); known.add(i); }
    });
    out.unknown = header.filter((cell, i) => text(cell) && !known.has(i)).map(cell => text(cell).replace(/\s+/g, ' '));
    out.missing = FIELDS.filter(field => field[4] && !columnOf.has(field[0])).map(field => field[1]);
    out.natureColumn = columnOf.has('Nature_depense');   // sans elle, aucune masse ne peut être reconnue : l'écran le dit
    if (out.missing.length) return out;
    const cellOf = (row, id) => (columnOf.has(id) ? row[columnOf.get(id)] : null);
    const exercices = new Set();
    for (let i = headerAt + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every(cell => cell == null || text(cell) === '')) { out.blank++; continue; }
      // En-tête répété (saut de page, copie de plusieurs exports) : ce n'est pas une ligne de données.
      if (norm(cellOf(row, 'Code_operation')) === 'code operation' && norm(cellOf(row, 'Exercice')) === 'exercice') { out.repeatedHeaders++; continue; }
      const hasCode = !!text(cellOf(row, 'Code_operation')), hasEj = !!text(cellOf(row, 'Num_EJ'));
      // Libellé de totaux : n'importe quelle cellule de la ligne (« Somme : » est dans la colonne d'un montant).
      let label = null;
      row.forEach(cell => { const found = totalLabelOf(cell); if (found && (!label || (found.bare && !label.bare))) label = Object.assign({ text: text(cell) }, found); });
      const isTotal = label && (!hasCode || (!hasEj && label.bare));
      if (isTotal || !hasCode) {
        if (isTotal) {
          out.totalRows++;
          const values = {};
          FIELDS.forEach(([id, , type]) => {
            if (type !== 'Numeric' || !columnOf.has(id)) return;
            const converted = L().convertCell('Numeric', cellOf(row, id), excelDateToUnix);
            if (!converted.skip && !converted.error) values[id] = converted.value;
          });
          if (!label.sub && Object.keys(values).length) out.totals = { line: i + 1, label: label.text.replace(/\s*:\s*$/, ''), values };
        } else out.ignored++;
        continue;
      }
      out.total++;
      const record = { _line: i + 1 }, bad = [];
      FIELDS.forEach(([id, fieldLabel, type]) => {
        if (!columnOf.has(id)) return;
        const cell = row[columnOf.get(id)];
        const converted = L().convertCell(type === 'Int' ? 'Numeric' : type, cell, excelDateToUnix);
        if (converted.skip) return;
        if (converted.error) {
          const shown = cell && typeof cell === 'object' && 'excelDate' in cell ? 'date ' + cell.excelDate : String(cell);
          bad.push({ id, label: fieldLabel, type, value: shown });
          out.errorCount++;
          if (out.errors.length < MAX_ERRORS_LISTED) out.errors.push({ line: i + 1, column: fieldLabel, value: shown });
        } else record[id] = type === 'Int' ? Math.round(converted.value) : converted.value;
      });
      if (out.donneesAu) record.Donnees_au = out.donneesAu;
      if (bad.length) { out.pending.push({ line: i + 1, ope: text(record.Code_operation), object: text(record.Libelle_objet) || text(record.Num_EJ), cells: bad, partial: record }); continue; }
      if (record.Exercice != null) exercices.add(record.Exercice);
      out.records.push(record);
    }
    out.exercices = Array.from(exercices).sort((x, y) => x - y);
    return out;
  }

  // Ce que la personne tape pour corriger une cellule illisible : { value } (lu comme dans le fichier : virgule décimale, espaces, jj/mm/aaaa), { skip: true } si elle laisse vide, { error: true } sinon.
  function parseFix(cell, raw, excelDateToUnix) {
    const converted = L().convertCell(cell.type === 'Int' ? 'Numeric' : cell.type, String(raw == null ? '' : raw).trim(), excelDateToUnix);
    if (converted.error || converted.skip) return converted;
    return { value: cell.type === 'Int' ? Math.round(converted.value) : converted.value };
  }

  // Les lignes à régler après les choix faits dans l'écran. `fixes` : Map(ligne du fichier → 'ignore' | { colonne: { value } | { skip: true } }).
  // Rend les lignes à charger (celles lues d'emblée + celles corrigées, dans l'ordre du fichier), celles qui restent à régler, celles ignorées, et `held` (leurs lignes lisibles, pour que les clés
  // des autres lignes ne bougent pas et qu'une ligne de Grist qui leur correspond ne passe pas pour « absente du fichier »).
  function settle(parsed, fixes) {
    const choices = fixes || new Map();
    // Une ligne lisible peut elle aussi être ignorée (deux lignes de même clé : la personne en écarte une) ; elle reste « tenue » comme une ligne à régler.
    const records = [], pending = [], ignored = [], held = [];
    let fixed = 0;
    (parsed.records || []).forEach(record => {
      if (choices.get(record._line) === 'ignore') {
        ignored.push({ line: record._line, ope: text(record.Code_operation), object: text(record.Libelle_objet) || text(record.Num_EJ), cells: [], partial: record });
        held.push(record);
      } else records.push(record);
    });
    (parsed.pending || []).forEach(item => {
      const choice = choices.get(item.line);
      if (choice === 'ignore') { ignored.push(item); held.push(item.partial); return; }
      const values = choice && typeof choice === 'object' ? choice : {};
      const record = Object.assign({}, item.partial), left = [];
      item.cells.forEach(cell => {
        const fix = values[cell.id];
        if (!fix) { left.push(cell); return; }
        if (fix.value !== undefined) record[cell.id] = fix.value;
      });
      if (left.length) { pending.push(Object.assign({}, item, { cells: left })); held.push(item.partial); return; }
      fixed++; records.push(record);
    });
    records.sort((x, y) => (x._line || 0) - (y._line || 0));
    return { records, pending, ignored, held, fixed };
  }

  // Contrôle des totaux (le « Somme : » du fichier) : pour chaque colonne de montant que la ligne de totaux renseigne, la somme des lignes chargées doit lui être égale.
  // `excluded` : ce qui explique un écart (lignes à régler, ignorées, sans code opération) ; null quand le fichier n'a pas de ligne de totaux.
  const round2 = n => Math.round(n * 100) / 100;
  function control(totals, records, excluded) {
    if (!totals || !Object.keys(totals.values).length) return null;
    const columns = Object.keys(totals.values).map(id => {
      const field = FIELDS.find(item => item[0] === id), file = totals.values[id];
      const loaded = round2((records || []).reduce((sum, record) => sum + (toNumber(record[id]) || 0), 0)), diff = round2(loaded - file);
      return { id, label: field ? field[1] : id, file, loaded, diff, ok: Math.abs(diff) < 0.005 };
    });
    return { line: totals.line, label: totals.label, columns, ok: columns.every(item => item.ok), bad: columns.filter(item => !item.ok), excluded: excluded || {} };
  }

  // Clé d'une ligne de dépenses (voir l'en-tête) ; la 2e ligne, la 3e… qui porteraient la même clé reçoivent #2, #3… dans l'ordre où elles arrivent.
  const keyBase = record => [record.Exercice, L().opeKey(record.Code_operation), record.Type_objet, record.Num_EJ, record.Nature_depense, record.Sous_SO, record.Code_analytique, record.Destination].map(norm).join('|');
  function withKeys(records) {
    const seen = new Map(), live = new Map();
    const out = (records || []).map(record => {
      const base = keyBase(record), n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      // Les lignes écartées (`_held`) comptent dans la numérotation, mais plus dans « même clé » : la personne en a écarté une, l'alerte est réglée.
      if (!record._held) { if (!live.has(base)) live.set(base, []); live.get(base).push(record._line || 0); }
      return Object.assign({}, record, { _key: n > 1 ? base + '#' + n : base, _dup: n > 1, _base: base });
    });
    // `_shared` : cette ligne partage sa clé avec une autre ligne à écrire ; `_twins` : ces autres lignes du fichier.
    return out.map(record => {
      const others = record._held ? [] : (live.get(record._base) || []).filter(n => n !== (record._line || 0));
      return others.length ? Object.assign(record, { _shared: true, _twins: others }) : record;
    });
  }

  // Valeur comparable d'une colonne : vide = '' (texte), 0 (montant, entier, date).
  const comparable = (type, value) => (type === 'Text' ? text(value) : (toNumber(value) || 0));
  const same = (type, a, b) => (type === 'Numeric' ? Math.abs(comparable(type, a) - comparable(type, b)) <= MONEY_TOLERANCE : comparable(type, a) === comparable(type, b));
  const emptyValue = type => (type === 'Text' ? '' : type === 'Date' ? null : 0);

  // Masse d'une ligne (du fichier ou de Grist) : celle que dit sa nature, sinon celle choisie pour cette nature dans l'écran (`masses` : Map(nature normalisée → masse)), sinon celle déjà
  // enregistrée sur la ligne de Grist (`row.Masse`) ; '' = à régler.
  function masseOfRecord(record, masses, old) {
    const dl = DL();
    if (!dl) return '';
    return dl.masseOf(record.Nature_depense) || (masses && masses.get(norm(record.Nature_depense))) || dl.chosenMasse(record[MASSE_COLUMN]) || (old ? dl.chosenMasse(old[MASSE_COLUMN]) : '');
  }
  // Les natures dont la masse reste à régler, une entrée par nature (texte du fichier) : { key, nature, lines (lignes concernées, fichier + Grist, comptées une fois), ids (lignes de Grist à mettre à jour
  // tout de suite), added (lignes du fichier pas encore écrites : la masse s'écrit avec elles) }. `blank` : une nature vide compte aussi (la colonne est dans le fichier, ou on lit Grist seul).
  function masseGaps({ records, existing, masses, blank, completes }) {
    const have = withKeys(existing || []), byKey = new Map(have.map(row => [row._key, row])), gaps = new Map(), counted = new Set();
    const gap = nature => {
      const key = norm(nature);
      if (!gaps.has(key)) gaps.set(key, { key, nature: text(nature), lines: 0, ids: [], added: 0 });
      return gaps.get(key);
    };
    const skip = nature => !text(nature) && !blank;
    const done = new Set(Array.from((completes || new Map()).values()).map(row => Number(row.id)));   // lignes de Grist complétées par le fichier : leur nature va être écrite
    const keyed = (records || []).every(record => record._key) ? records : withKeys(records || []);
    keyed.forEach(record => {
      const old = byKey.get(record._key) || (completes && completes.get(record._key));
      if (skip(record.Nature_depense) || masseOfRecord(record, masses, old)) return;
      const item = gap(record.Nature_depense);
      if (!counted.has(record._key)) { counted.add(record._key); item.lines++; }
      if (old) { if (old.id) item.ids.push(Number(old.id)); } else item.added++;
    });
    have.forEach(row => {
      if (counted.has(row._key) || done.has(Number(row.id)) || skip(row.Nature_depense) || masseOfRecord(row, masses)) return;
      const item = gap(row.Nature_depense);
      counted.add(row._key); item.lines++; item.ids.push(Number(row.id));
    });
    return Array.from(gaps.values()).sort((x, y) => y.lines - x.lines || (!x.nature) - (!y.nature) || x.nature.localeCompare(y.nature));   // les plus nombreuses d'abord, « vide » en dernier
  }
  // Compte des lignes de Grist par masse (« Fonctionnement 80 · Investissement 12 · … ») : ce que le Dashboard en lit.
  function masseCounts(existing) {
    const dl = DL(), out = { total: 0, unset: 0 };
    dl.MASSES.forEach(id => { out[id] = 0; });
    (existing || []).forEach(row => { if (!Number(row.id)) return; out.total++; const id = dl.masseOf(row.Nature_depense) || dl.chosenMasse(row[MASSE_COLUMN]); if (id) out[id]++; else out.unset++; });
    return out;
  }

  // Plan d'écriture : `records` (fichier), `existing` (lignes de Depenses_OPE), `opeKeys` (clés des N° OPE de Lignes_OPE, pour signaler les dépenses sans ligne).
  // Renvoie les écritures (au format de ImportHistoriqueLogic.execute), les comptes et ce que la relecture doit montrer.
  // `held` (lignes à régler ou ignorées, lisibles en partie) : jamais écrites, mais leur clé compte (la numérotation des clés répétées ne bouge pas, la ligne de Grist qui leur correspond
  // n'est pas « absente du fichier » et reste telle quelle).
  function planDetail({ records, existing, opeKeys, held, comments, masses, natureColumn }) {
    const heldRows = (held || []).map(record => Object.assign({}, record, { _held: true }));
    const all = withKeys(heldRows.length ? records.concat(heldRows).sort((x, y) => (x._line || 0) - (y._line || 0)) : records), have = withKeys(existing);
    const file = all.filter(record => !record._held);
    const byKey = new Map(have.map(row => [row._key, row]));
    // Une ligne de Grist dont la NATURE est vide (lue sans sa colonne « Nature Dépenses ») et qui ne diffère de la ligne du fichier que par elle est la MÊME ligne : le fichier la complète
    // (modifiée : la nature s'ajoute) au lieu de créer un doublon à côté d'elle et de la laisser « absente ». Une ligne de Grist ne sert qu'une fois.
    const blankHave = new Map(have.filter(row => !text(row.Nature_depense) && !row._dup).map(row => [row._key, row]));
    const completes = new Map();
    file.forEach(record => {
      if (record._dup || !text(record.Nature_depense) || byKey.has(record._key)) return;
      const alt = blankHave.get(keyBase(Object.assign({}, record, { Nature_depense: '' })));
      if (alt) { completes.set(record._key, alt); blankHave.delete(alt._key); }
    });
    const ops = [], changes = [], seen = new Set(all.filter(record => record._held).map(record => record._key));
    let unchanged = 0;
    // Ce que la relecture montre d'une ligne : sa clé, sa place dans le fichier, ses montants, son N° EJ, la ligne de Grist qu'elle met à jour (pour son commentaire), la ligne qui a la même clé.
    const shown = (record, old, extra) => Object.assign({
      key: record._key, line: record._line || 0, ope: text(record.Code_operation), object: text(record.Libelle_objet) || text(record.Num_EJ), ej: text(record.Num_EJ),
      nature: text(record.Nature_depense), masse: masseOfRecord(record, masses, old),
      values: Object.fromEntries(AMOUNT_VIEW.map(([id]) => [id, id in record ? record[id] : null])),
      shared: !!record._shared, twins: record._twins || [], existingId: old ? Number(old.id) : 0, comment: old ? text(old[COMMENT_COLUMN]) : ''
    }, extra);
    file.forEach(record => {
      seen.add(record._key);
      const old = byKey.get(record._key) || completes.get(record._key);
      if (old) seen.add(old._key);
      if (!old) {
        const fields = {};
        FIELDS.forEach(([id]) => { if (id in record) fields[id] = record[id]; });
        if (record.Donnees_au) fields.Donnees_au = record.Donnees_au;
        const note = comments && text(comments.get(record._key)).trim();
        if (note) fields[COMMENT_COLUMN] = note;
        // La masse choisie pour la nature de cette ligne (nature non reconnue) s'écrit avec elle.
        const chosen = !(DL() && DL().masseOf(record.Nature_depense)) && masses && masses.get(norm(record.Nature_depense));
        if (chosen) fields[MASSE_COLUMN] = chosen;
        ops.push({ table: TABLE, kind: 'add', tmp: 'dep:' + record._key, fields, label: text(record.Code_operation) });
        changes.push(shown(record, null, { kind: 'add', diffs: [], comment: note || '' }));
        return;
      }
      const fields = {}, before = {}, diffs = [];
      FIELDS.forEach(([id, label, type]) => {
        if (!(id in record) && !(id in old)) return;
        if (same(type, record[id], old[id])) return;
        fields[id] = id in record ? record[id] : emptyValue(type); before[id] = old[id] == null ? emptyValue(type) : old[id];
        diffs.push({ id, label, type, before: old[id], after: fields[id] });
      });
      if (!diffs.length) { unchanged++; return; }
      if (record.Donnees_au) { fields.Donnees_au = record.Donnees_au; before.Donnees_au = old.Donnees_au == null ? null : old.Donnees_au; }
      ops.push({ table: TABLE, kind: 'update', id: Number(old.id), fields, before, label: text(record.Code_operation) });
      changes.push(shown(record, old, { kind: 'mod', diffs }));
    });
    const exercices = new Set(all.map(record => record.Exercice));
    const absent = have.filter(row => !seen.has(row._key) && exercices.has(row.Exercice));
    const known = opeKeys || new Set();
    const noOpe = Array.from(new Set(file.map(record => L().opeKey(record.Code_operation)).filter(key => key && known.size && !known.has(key))));
    const sameKey = changes.filter(change => change.shared);
    const masseGap = masseGaps({ records: file, existing, masses, blank: natureColumn !== false, completes });
    return {
      phase1: ops, phase2: [], changes,
      counts: { lignes: file.length, ajoutees: changes.filter(c => c.kind === 'add').length, modifiees: changes.filter(c => c.kind === 'mod').length, inchangees: unchanged, absentes: absent.length, sansOpe: noOpe.length, cles: file.filter(r => r._dup).length, memeCle: sameKey.length },
      noOpe, absent: absent.map(row => Number(row.id)), actionCount: ops.length, masseGaps: masseGap
    };
  }

  global.ImportDetailLogic = { TABLE, FIELDS, COLUMNS, COMMENT_COLUMN, COMMENT_COLUMNS, MASSE_COLUMN, MASSE_COLUMNS, masseLabel, masseOfRecord, masseGaps, masseCounts, AMOUNT_VIEW, typeOf, readFd02, parseFix, settle, control, totalLabelOf, withKeys, keyBase, planDetail };
})(window);
