/**
 * Mail « Demande de visa » (page Administratif, onglet Conventions, sous-étape « Visa » de l'UB).
 *
 * Un clic sur l'enveloppe ouvre, dans la messagerie de la personne, un brouillon déjà rempli (destinataires, copie,
 * objet, corps) à partir d'un modèle de type « e-mail » de Publipostage+ (le modèle que GFS range). GFS n'est pas
 * ouvert : un modèle n'est qu'une ligne de la table `Publipostage_Modeles` du document, que le widget lit lui-même.
 *
 * Ce que le lien mailto: impose (pas une limite du widget) :
 *  - le corps est du TEXTE BRUT : ni gras, ni couleur, ni image, aucune pièce jointe ;
 *  - l'URL entière (champs encodés compris) ne doit pas dépasser ~2 000 caractères (Outlook bureau est le plus strict) ;
 *  - Zimbra (webmail) lit le lien autrement : voir `forZimbra`.
 *
 * Les variables (#Table.Colonne) sont remplacées par les données du projet, comme le fait Publipostage+ pour ce
 * qu'un lien mailto: peut porter : colonne simple, chemin de références (Porteur_1.Email), table liée par une règle
 * « Tables liées » (Publipostage_LiensTables), format date et nombre, texte avant / après. Ce que le widget ne sait
 * PAS évaluer (conditions, boucles, calculs, certaines puces) n'est jamais deviné : il est signalé à la personne
 * avant l'ouverture du brouillon (`issues`).
 *
 * Module sans état : le modèle choisi et la messagerie (Standard / Zimbra) sont des préférences de la page
 * Administratif, passées à `prepare()`.
 *
 * Port volontairement réduit de Publipostage+ (lombre33/publipostageGrist : js/mailto-export.js, js/variables.js,
 * js/variable-format.js) : si leur comportement change, ce fichier ne suit pas tout seul.
 */
(function (global) {
  'use strict';

  // Publipostage+ passe ses tables et ses colonnes à l'anglais (traducteur `schema-columns.js` de l'app, nov. 2026) : un document peut porter les noms
  // d'avant (« Publipostage_Modeles », « Nom », « Contenu »…) ou les nouveaux (« Publipostage_Templates », « Name », « Content »…), colonne par colonne.
  // Les deux sont lus, l'anglais d'abord (comme l'app quand un document porte les deux).
  const MODELS_TABLES = ['Publipostage_Templates', 'Publipostage_Modeles'];
  const LINKS_TABLES = ['Publipostage_TableLinks', 'Publipostage_LiensTables'];
  const MODELS_TABLE = MODELS_TABLES[0];
  const MAIL_TYPE = 'email';
  const DOCUMENT_TYPE = 'document';
  const MACRO_TYPE = 'macro';
  const SAFE_URL_LENGTH = 2000;
  const TRIGGER = '#';
  const CLIENTS = ['standard', 'zimbra'];

  const text = value => (value == null ? '' : String(value));
  const codedError = (code, message) => Object.assign(new Error(message), { code });

  // ───────────────────────── Adresses et lien mailto: ─────────────────────────

  // Les adresses d'un champ À / Cc / Cci, une à une : séparées par virgule, point-virgule ou saut de ligne. Un saut de
  // ligne ne reste jamais dans une adresse (sinon « Bcc: … » collé à la suite serait une injection d'en-tête).
  const addressesOf = value => (!value ? [] : String(value).split(/[,;\r\n\u2028\u2029]/).map(address => address.trim()).filter(Boolean));
  // Contrôle de FORME (« nom@domaine.xx » ou « Nom <nom@domaine.xx> »), jamais de l'existence de la boîte.
  function looksLikeAddress(address) {
    const bare = String(address).replace(/^.*<([^<>]+)>\s*$/, '$1').trim();
    return /^[^\s@<>,;()"]+@[^\s@<>,;()"]+\.[^\s@<>,;()"]+$/.test(bare);
  }
  const encodeAddressList = value => addressesOf(value).map(address => encodeURIComponent(address)).join(',');
  const oneLine = value => String(value).replace(/[\r\n\u2028\u2029]+/g, ' ');
  // Zimbra décode tout le lien avant de le lire : il coupe chaque champ au premier « & », encode « < » et « > » en HTML et
  // transforme « + » en espace. Leur forme large (U+FF06, U+FF1C, U+FF1E, U+FF0B) passe telle quelle et se lit pareil.
  const ZIMBRA_WIDE_FORMS = { '&': 0xFF06, '<': 0xFF1C, '>': 0xFF1E, '+': 0xFF0B };
  const forZimbra = value => value.replace(/[&<>+]/g, sign => String.fromCharCode(ZIMBRA_WIDE_FORMS[sign]));

  function buildMailtoUrl({ to, cc, bcc, subject, bodyText, client }) {
    const zimbra = client === 'zimbra';
    const params = [];
    if (cc) params.push('cc=' + encodeAddressList(cc));
    if (bcc) params.push('bcc=' + encodeAddressList(bcc));
    const subjectLine = subject ? oneLine(subject) : '';
    if (subjectLine) params.push('subject=' + encodeURIComponent(zimbra ? forZimbra(subjectLine) : subjectLine));
    // CRLF exigé par le protocole (RFC 6068) : Outlook bureau y est strict.
    if (bodyText) params.push('body=' + encodeURIComponent((zimbra ? forZimbra(bodyText) : bodyText).replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')));
    // Zimbra relit le premier paramètre une seconde fois : un « cc » vide en tête reçoit cette seconde lecture.
    if (zimbra && params.length) params.unshift('cc=');
    return 'mailto:' + encodeAddressList(to) + (params.length ? '?' + params.join('&') : '');
  }
  const checkUrlLength = url => ({ length: url.length, safe: url.length <= SAFE_URL_LENGTH, limit: SAFE_URL_LENGTH });

  // Ouvre le lien par un <a> synthétique (plus prévisible que window.location dans l'iframe d'un widget Grist).
  function openLink(url) {
    const link = document.createElement('a');
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  // ───────────────────────── HTML d'un modèle → texte brut ─────────────────────────

  const IGNORED_TAGS = new Set(['IMG', 'STYLE', 'SCRIPT']);
  const BULLET_MARKERS = { disc: '• ', circle: '° ', square: '* ' };
  const isLineBlock = node => node.nodeType === 1 && /^(P|DIV|H[1-6]|PRE)$/.test(node.tagName);
  const endLine = out => (out === '' || out.endsWith('\n') ? out : out + '\n');
  const alphaOf = n => (n >= 1 && n <= 26 ? String.fromCharCode(96 + n) : String(n));
  function romanOf(n) {
    const table = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    let rest = n, out = '';
    table.forEach(([value, sign]) => { while (n > 0 && rest >= value) { out += sign; rest -= value; } });
    return out || String(n);
  }

  function listMarker(listEl, li, position) {
    if (listEl.getAttribute('data-type') === 'taskList') return li.getAttribute('data-checked') === 'true' ? '[x] ' : '[ ] ';
    if (listEl.tagName === 'OL') {
      const number = (parseInt(listEl.getAttribute('start') || '1', 10) || 1) + position;
      const style = listEl.getAttribute('data-number-style');
      if (style === 'alpha') return alphaOf(number) + '. ';
      if (style === 'roman') return romanOf(number) + '. ';
      return number + '. ';
    }
    return BULLET_MARKERS[listEl.getAttribute('data-bullet-style')] || BULLET_MARKERS.disc;
  }

  // Un lien : l'adresse s'écrit à la suite du texte, entre parenthèses (sauf si le texte est déjà l'adresse).
  function linkAsText(label, href) {
    const target = href.replace(/^(?:mailto|tel):/i, '');
    const shown = label.trim();
    if (!shown) return target;
    const bare = value => value.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
    return bare(shown) === bare(target) ? label : `${label} (${target})`;
  }
  // Seuls http(s), mailto et tel : sortent en texte ; tout autre schéma (javascript:, data:…) n'est jamais écrit.
  const safeHref = href => (/^(?:https?:|mailto:|tel:)/i.test(String(href || '').trim()) ? String(href).trim() : '');

  function listOrQuoteText(el) {
    if (el.tagName === 'UL' || el.tagName === 'OL') return listLines(el).join('\n');
    if (el.tagName === 'BLOCKQUOTE') return quoteText(el);
    return null;
  }
  function specialInlineText(child) {
    if (child.tagName === 'A') {
      const href = safeHref(child.getAttribute('href'));
      if (href) return linkAsText(inlineText(child), href);
    }
    if (child.classList && child.classList.contains('footnote-ref-marker')) {
      const note = (child.getAttribute('data-note-text') || '').trim();
      return note ? ` (${note})` : '';
    }
    return null;
  }
  function appendInlineChild(acc, child) {
    if (child.nodeType === 3) { acc.out += child.textContent; return; }
    if (child.nodeType !== 1) return;
    if (isLineBlock(child)) { if (acc.sawLineBlock) acc.out += '\n'; acc.sawLineBlock = true; }
    if (child.tagName === 'BR') { if (!child.classList.contains('pp-blank-line')) acc.out += '\n'; return; }
    const nested = listOrQuoteText(child);
    if (nested !== null) {
      if (nested) { acc.out = endLine(acc.out) + nested + '\n'; acc.sawLineBlock = false; }
      return;
    }
    const special = specialInlineText(child);
    if (special !== null) { acc.out += special; return; }
    if (IGNORED_TAGS.has(child.tagName)) return;
    acc.out += inlineText(child);
  }
  function inlineText(node) {
    const acc = { out: '', sawLineBlock: false };
    node.childNodes.forEach(child => appendInlineChild(acc, child));
    return acc.out;
  }
  function listLines(listEl) {
    const lines = [];
    let position = 0;
    Array.from(listEl.children).forEach(li => {
      if (li.tagName !== 'LI') return;
      const marker = listMarker(listEl, li, position++);
      const pad = ' '.repeat(marker.length);
      inlineText(li).trim().split('\n').forEach((line, index) => lines.push(((index === 0 ? marker : pad) + line).replace(/[ \t]+$/, '')));
    });
    return lines;
  }
  function quoteText(node) {
    const inner = inlineText(node).trim();
    if (!inner) return '';
    return inner.split('\n').map(line => (line.trim() === '' ? '>' : (line.startsWith('>') ? '>' : '> ') + line)).join('\n');
  }
  const pushLines = (lines, value) => value.split('\n').forEach(line => lines.push(line));

  function collectBlocks(container, lines) {
    container.childNodes.forEach(node => {
      if (node.nodeType === 3) {
        const value = node.textContent.trim();
        if (value) pushLines(lines, value);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      const nested = listOrQuoteText(node);
      if (nested !== null) { if (nested) pushLines(lines, nested); return; }
      if (/^H[1-6]$/.test(tag) || tag === 'P') { pushLines(lines, inlineText(node)); return; }
      if (tag === 'PRE') {
        const code = (node.textContent || '').replace(/^\n+|\s+$/g, '');
        if (code) pushLines(lines, code);
        return;
      }
      if (node.classList.contains('callout')) { collectBlocks(node, lines); return; }
      if (tag === 'HR') { lines.push('---'); return; }
      if (IGNORED_TAGS.has(tag)) return;
      if (tag === 'TABLE') {
        const rows = Array.from(node.querySelectorAll('tr')).map(tr => Array.from(tr.querySelectorAll('td, th')).map(cell => inlineText(cell).trim()).join(' | '));
        if (rows.length) pushLines(lines, rows.join('\n'));
        return;
      }
      const fallback = inlineText(node).trim();
      if (fallback) pushLines(lines, fallback);
    });
  }
  // Une ligne du texte = une ligne de l'éditeur de Publipostage+ (un paragraphe vide est une ligne vide) ; les espaces de fin
  // de ligne et les lignes vides de fin de texte ne sont pas écrits.
  function plainTextFromNode(root) {
    const lines = [];
    collectBlocks(root, lines);
    return lines.map(line => line.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
  }
  // Le HTML est lu dans un <template> : inerte, rien ne se charge ni ne s'exécute.
  function parseHtml(html) {
    const holder = document.createElement('template');
    holder.innerHTML = html || '';
    return holder.content;
  }
  const plainTextFromHtml = html => plainTextFromNode(parseHtml(html));

  // ───────────────────────── Schéma, règles, lecture des tables ─────────────────────────

  const referenceOf = type => {
    const found = /^(Ref|RefList):(.+)$/.exec(String(type || ''));
    return found ? { table: found[2], list: found[1] === 'RefList' } : null;
  };
  const isCellError = value => Array.isArray(value) && value[0] === 'E';
  const unwrapRef = value => (Array.isArray(value) ? value[1] : value);
  const isInternalTable = tableId => /^_grist_/.test(tableId) || /_summary_/.test(tableId);
  const isHelperColumn = colId => /^gristHelper_/.test(colId) || colId === 'manualSort';

  // { tableId → Map(colId → { type, display }) } d'après les métadonnées du document ; `display` : la colonne « gristHelper_Display »
  // qui porte ce que montre une Référence.
  function buildSchema(tables, columns) {
    const tableIdByRef = new Map(tables.map(row => [row.id, row.tableId]));
    const colIdByRef = new Map(columns.map(row => [row.id, row.colId]));
    const schema = new Map();
    tables.forEach(row => { if (!isInternalTable(row.tableId)) schema.set(row.tableId, new Map()); });
    columns.forEach(row => {
      const table = schema.get(tableIdByRef.get(row.parentId));
      if (!table || isHelperColumn(row.colId)) return;
      table.set(row.colId, { type: text(row.type) || 'Any', display: row.displayCol ? (colIdByRef.get(row.displayCol) || null) : null });
    });
    return schema;
  }
  // Métadonnées illisibles : types connus du démarrage du widget, sans colonne d'affichage (le texte d'une Référence se
  // déduit alors de la ligne référencée).
  function schemaFromStartup() {
    const schema = new Map();
    const ids = (global.CoreGrist && CoreGrist.knownTableIds && CoreGrist.knownTableIds()) || [];
    ids.forEach(tableId => {
      if (isInternalTable(tableId)) return;
      const types = (CoreGrist.columnTypes && CoreGrist.columnTypes(tableId)) || {};
      const columns = new Map();
      (CoreGrist.knownColumns(tableId) || []).forEach(colId => {
        if (colId !== 'id' && !isHelperColumn(colId)) columns.set(colId, { type: types[colId] || 'Any', display: null });
      });
      schema.set(tableId, columns);
    });
    return schema;
  }

  // Une colonne sous son nom anglais ou, à défaut, sous son nom d'avant (un document peut mêler les deux).
  const field = (row, english, legacy) => text(row[english] !== undefined ? row[english] : row[legacy]);
  // La première des tables qui se lit : { name, rows }. Aucune ne se lit : lève l'erreur de la dernière, avec le nom de chacune.
  async function readFirst(rows, names) {
    const failures = [];
    for (const name of names) {
      try { return { name, rows: await rows(name) }; }
      catch (err) { failures.push(`${name} : ${(window.CoreUtils?.failureReason ? window.CoreUtils.failureReason(err, { op: 'read', table: name }) : (err && err.message)) || err}`); }
    }
    throw Object.assign(new Error(failures.join(' ; ')), { failures });
  }

  // Règles « Tables liées » : { 'Cible|Source' → règle }. `TableSource` vide : le lien commun à toutes les tables.
  const pairKey = (target, source) => `${target}|${source || ''}`;
  function buildRules(rows) {
    const rules = new Map();
    rows.forEach(row => {
      rules.set(pairKey(field(row, 'TargetTable', 'TableCible'), field(row, 'SourceTable', 'TableSource')), {
        mode: row.Mode, colonneCible: field(row, 'TargetColumn', 'ColonneCible'), colonneSource: field(row, 'SourceColumn', 'ColonneSource')
      });
    });
    return rules;
  }

  // Mémoire partagée entre les préparations (option `cache: true`, celle de la vue Relecture & envoi) : changer de projet relisait tout Grist (les métadonnées,
  // la table des modèles, les tables liées, les projets), deux fois (mail et courrier). Les lectures de tables (réussies ou en échec : une table absente le reste)
  // et les résultats déjà prêts sont gardés CACHE_TTL_MS ; clearCache() les jette (bouton « Relire », retour sur la fenêtre du widget : on revient peut-être
  // d'une modification dans Grist). Sans `cache`, chaque appel relit tout, comme avant : les autres pages ne sont pas concernées.
  const CACHE_TTL_MS = 120000;
  let shared = null;
  function sharedCache() {
    if (shared && Date.now() - shared.at > CACHE_TTL_MS) shared = null;
    if (!shared) shared = { at: Date.now(), reads: new Map(), pending: new Map(), done: new Map() };
    return shared;
  }
  function clearCache() { shared = null; }
  if (global.addEventListener) {
    global.addEventListener('focus', clearCache);
    if (global.document) global.document.addEventListener('visibilitychange', () => { if (!global.document.hidden) clearCache(); });
  }
  // Un résultat de préparation mis en mémoire (kind : 'mail' ou 'doc') ; `peek` le lit sur-le-champ (rien à attendre : pas de volet « Lecture… » entre deux projets).
  const resultKey = (kind, args) => [kind, args.project && args.project.id, args.row && args.row.table + ':' + args.row.id, args.modelName, args.client || '', args.defaults && args.defaults.bcc || ''].join('|');
  function memoized(kind, args, compute) {
    if (!args.cache) return compute();
    const cache = sharedCache(), key = resultKey(kind, args);
    if (cache.pending.has(key)) return cache.pending.get(key);
    const promise = compute().then(value => { cache.done.set(key, value); return value; });
    cache.pending.set(key, promise);
    promise.catch(() => { cache.pending.delete(key); }); // une erreur n'est pas gardée : la lecture suivante réessaie
    return promise;
  }
  function peek(kind, args) {
    if (!shared || Date.now() - shared.at > CACHE_TTL_MS) return undefined;
    return shared.done.get(resultKey(kind, args));
  }

  // Environnement d'une préparation : lectures mémorisées pour toute la durée du clic (une table n'est lue qu'une fois), ou celles de la mémoire partagée.
  async function createEnv(options) {
    const reads = options && options.cache ? sharedCache().reads : new Map();
    const rows = name => {
      if (!reads.has(name)) reads.set(name, CoreGrist.getTable(name));
      return reads.get(name);
    };
    // Tout ce qu'une préparation lit presque toujours part en même temps : ces lectures s'attendaient l'une après l'autre. Une table absente
    // (l'autre jeu de noms de Publipostage+, pas de fiche Notifications) échoue sans bruit ici ; la lecture qui la demande le revoit.
    ['_grist_Tables', '_grist_Tables_column', 'Projets', 'Notifications'].concat(LINKS_TABLES, MODELS_TABLES).forEach(name => { rows(name).catch(() => {}); });
    let schema;
    try { schema = buildSchema(await rows('_grist_Tables'), await rows('_grist_Tables_column')); }
    catch (err) { schema = schemaFromStartup(); }
    let rules = new Map();
    try { rules = buildRules((await readFirst(rows, LINKS_TABLES)).rows); } catch (err) { /* aucune règle : colonnes Référence seulement */ }
    return { rows, schema, rules, targets: new Map(), now: (options && options.now) || (() => new Date()) };
  }
  const columnInfo = (env, table, column) => (env.schema.get(table) && env.schema.get(table).get(column)) || null;

  // ───────────────────────── Valeurs des cellules ─────────────────────────

  // Une date que montre une Référence arrive sous la forme ['d', secondes] ou ['D', secondes, fuseau] ; une liste, ['L', …].
  function decodeShown(value) {
    if (!Array.isArray(value)) return value;
    if (value[0] === 'L') return value.slice(1).map(decodeShown);
    if ((value[0] === 'd' || value[0] === 'D') && typeof value[1] === 'number' && isFinite(value[1])) {
      const date = new Date(value[1] * 1000);
      if (value[0] === 'D' && value[2]) date.timezone = value[2];
      return date;
    }
    return value;
  }
  const LABEL_COLUMNS = ['nom_et_Prenom', 'Acronyme', 'Nom', 'NOM', 'Name', 'Titre', 'Libelle', 'Intitule', 'Projet'];
  function labelOfRow(row) {
    const found = LABEL_COLUMNS.find(colId => typeof row[colId] === 'string' && row[colId].trim());
    if (found) return row[found];
    const other = Object.keys(row).find(key => key !== 'id' && !isHelperColumn(key) && typeof row[key] === 'string' && row[key].trim());
    return other ? row[other] : '';
  }
  // La valeur d'une cellule telle que Grist la montre : une Référence prend sa colonne d'affichage, une liste devient un tableau.
  async function cellValue(env, table, column, row) {
    if (!row) return null;
    const value = row[column];
    if (isCellError(value)) return value;
    const info = columnInfo(env, table, column);
    const reference = referenceOf(info && info.type);
    if (!reference) return decodeShown(value);
    const ids = reference.list ? (Array.isArray(value) && value[0] === 'L' ? value.slice(1) : []) : (value ? [value] : []);
    if (!ids.length) return reference.list ? [] : null;
    if (info.display && info.display in row) return decodeShown(row[info.display]);
    // Pas de colonne d'affichage lisible : le texte de la ligne référencée.
    if (!env.targets.has(reference.table)) env.targets.set(reference.table, new Map((await env.rows(reference.table)).map(r => [r.id, r])));
    const target = env.targets.get(reference.table);
    const labels = ids.map(id => (target.has(id) ? labelOfRow(target.get(id)) : ''));
    return reference.list ? labels : labels[0];
  }

  // ───────────────────────── Lignes visées par une variable ─────────────────────────

  const lowestRow = rows => rows.reduce((min, row) => (!min || row.id < min.id ? row : min), null);
  const ruleFor = (env, target, page) => {
    const own = env.rules.get(pairKey(target, page));
    const rule = own || env.rules.get(pairKey(target, ''));
    return rule && ruleApplies(env, rule, page) ? rule : null;
  };
  // Une règle « match » lit la colonne source dans la ligne de la page : sans cette colonne, elle ne s'applique pas à cette page.
  function ruleApplies(env, rule, page) {
    if (rule.mode !== 'match' || rule.colonneSource === 'id') return true;
    const first = rule.colonneSource.split('.')[0];
    return !!columnInfo(env, page, first);
  }
  async function ruleSourceValue(env, rule, page, row) {
    const source = rule.colonneSource;
    if (source === 'id') return row.id;
    if (source.indexOf('.') !== -1) {
      const hops = source.split('.');
      const column = hops.pop();
      const found = await followHops(env, page, hops, [row]);
      if (found.error) return null;
      const target = found.rows.find(Boolean);
      if (!target) return null;
      return rule.colonneCible === 'id' ? unwrapRef(target[column]) : cellValue(env, found.table, column, target);
    }
    return rule.colonneCible === 'id' ? unwrapRef(row[source]) : cellValue(env, page, source, row);
  }
  async function matchingRows(env, target, rule, wanted) {
    const expected = String(wanted).trim();
    const is = value => String(value).trim() === expected;
    const rows = await env.rows(target);
    if (rule.colonneCible === 'id') return rows.filter(row => is(row.id));
    const reference = referenceOf((columnInfo(env, target, rule.colonneCible) || {}).type);
    if (!reference) return rows.filter(row => is(unwrapRef(row[rule.colonneCible])));
    const matches = [];
    for (const row of rows) {
      const numbers = reference.list ? (Array.isArray(row[rule.colonneCible]) ? row[rule.colonneCible].slice(1) : []) : [unwrapRef(row[rule.colonneCible])];
      if (numbers.some(is)) { matches.push(row); continue; }
      if (rule.colonneSource !== 'id' && expected !== '') {
        const shown = await cellValue(env, target, rule.colonneCible, row);
        if ((Array.isArray(shown) ? shown : [shown]).some(item => item != null && is(item))) matches.push(row);
      }
    }
    return matches;
  }
  // Les colonnes de `from` qui désignent `to` (Référence simple).
  const referenceColumns = (env, from, to) => Array.from((env.schema.get(from) || new Map()).entries())
    .filter(([, info]) => { const ref = referenceOf(info.type); return ref && !ref.list && ref.table === to; }).map(([colId]) => colId);

  async function baseRows(env, varTable, context) {
    if (varTable === context.table) return { rows: [context.row] };
    const rule = ruleFor(env, varTable, context.table);
    if (rule) {
      if (rule.mode === 'singleton') {
        const first = lowestRow(await env.rows(varTable));
        return { rows: first ? [first] : [] };
      }
      const wanted = await ruleSourceValue(env, rule, context.table, context.row);
      if (wanted === undefined || wanted === null) return { rows: [], multi: true };
      return { rows: await matchingRows(env, varTable, rule, wanted), multi: true };
    }
    const [refColumn] = referenceColumns(env, context.table, varTable);
    if (!refColumn) return { error: `aucune liaison de ${context.table} vers ${varTable}` };
    const id = unwrapRef(context.row[refColumn]);
    if (!id) return { rows: [] };
    const linked = (await env.rows(varTable)).find(row => row.id === id);
    return linked ? { rows: [linked] } : { error: `ligne introuvable dans ${varTable}` };
  }
  async function followReference(env, table, column, rows) {
    const reference = referenceOf((columnInfo(env, table, column) || {}).type);
    if (!reference) return { error: `${table}.${column} n'est pas une référence` };
    const byId = new Map((await env.rows(reference.table)).map(row => [row.id, row]));
    if (reference.list) {
      const listed = [];
      rows.forEach(row => { if (row && Array.isArray(row[column])) row[column].slice(1).forEach(id => { if (byId.has(id)) listed.push(byId.get(id)); }); });
      return { table: reference.table, rows: listed, many: true };
    }
    return { table: reference.table, rows: rows.map(row => (row && byId.get(unwrapRef(row[column]))) || null), many: false };
  }
  async function followHops(env, startTable, hops, startRows) {
    let table = startTable, rows = startRows, multi = false;
    for (const hop of hops) {
      const step = await followReference(env, table, hop, rows);
      if (step.error) return step;
      ({ table, rows } = step);
      multi = multi || step.many;
    }
    return { table, rows, multi };
  }

  // La valeur brute d'une variable (avant mise en forme) pour UN contexte : { value, type, multi } ou { error }.
  async function resolveIn(env, varTable, varColumn, context) {
    const hops = String(varColumn).split('.');
    const column = hops.pop();
    if (!env.schema.has(varTable)) return { error: `table ${varTable} introuvable` };
    const base = await baseRows(env, varTable, context);
    if (base.error) return { error: base.error };
    const path = await followHops(env, varTable, hops, base.rows);
    if (path.error) return { error: path.error };
    const info = columnInfo(env, path.table, column);
    if (!info) return { error: `colonne ${path.table}.${column} introuvable` };
    const values = [];
    for (const row of path.rows) values.push(row ? await cellValue(env, path.table, column, row) : null);
    const multi = !!base.multi || path.multi;
    if (!multi) return { value: values.length ? values[0] : null, type: info.type };
    return { value: values.length ? values : null, type: info.type, multi: true };
  }
  // Le premier contexte qui sait lire la variable : la fiche Notifications du projet (la table de la vue Publipostage+ habituelle,
  // dont partent les règles « Tables liées »), sinon la ligne du projet.
  async function resolveRaw(env, varTable, varColumn, contexts) {
    let firstError = null;
    for (const context of contexts) {
      const result = await resolveIn(env, varTable, varColumn, context);
      if (!result.error) return result;
      firstError = firstError || result;
    }
    return firstError || { error: 'aucun contexte' };
  }

  // ───────────────────────── Mise en forme des valeurs ─────────────────────────

  const DATE_OPTIONS = {
    dmy_slash_full: { day: '2-digit', month: '2-digit', year: 'numeric' },
    d_mmm_yyyy: { day: 'numeric', month: 'short', year: 'numeric' },
    d_mmmm_yyyy: { day: 'numeric', month: 'long', year: 'numeric' },
    ddd_d_mmm_yyyy: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
    dddd_d_mmmm_yyyy: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
  };
  const dateTimeZoneOf = type => { const found = /^DateTime:(.+)$/.exec(String(type || '')); return found ? found[1] : null; };
  function validZone(zone) {
    if (!zone) return 'UTC';
    try { new Intl.DateTimeFormat('fr-FR', { timeZone: zone }); return zone; } catch (err) { return 'UTC'; }
  }
  const two = n => String(n).padStart(2, '0');
  function formatDate(date, format, type) {
    const zone = validZone(dateTimeZoneOf(type) || date.timezone);
    const preset = (format && format.preset) || 'dmy_slash_full';
    const clock = {};
    new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(date).forEach(part => { clock[part.type] = Number(part.value); });
    let out;
    if (preset === 'iso') out = `${clock.year}-${two(clock.month)}-${two(clock.day)}`;
    else if (preset === 'dmy_slash_short') out = `${clock.day}/${clock.month}/${String(clock.year).slice(-2)}`;
    else {
      const options = DATE_OPTIONS[preset] || DATE_OPTIONS.dmy_slash_full;
      const parts = new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: zone }, options)).formatToParts(date);
      const named = options.month === 'short' || options.month === 'long';
      out = parts.map(part => (part.type === 'day' && named && clock.day === 1 ? '1er' : part.value)).join('');
    }
    if (format && format.time && dateTimeZoneOf(type)) {
      out += format.time === 'natural' ? ` ${clock.hour} h ${two(clock.minute)}` : ` ${two(clock.hour)}:${two(clock.minute)}`;
    }
    return out;
  }
  function formatNumber(value, format) {
    format = format || {};
    const intl = {};
    if (format.decimals != null) {
      intl.minimumFractionDigits = format.decimals;
      intl.maximumFractionDigits = Math.max(format.decimals, format.maxDecimals != null ? format.maxDecimals : format.decimals);
    }
    if (format.percent) intl.style = 'percent';
    if (format.style === 'none') intl.useGrouping = false;
    const locale = format.style === 'us' ? 'en-US' : 'fr-FR';
    const grouped = new Intl.NumberFormat(locale, intl).format(value).replace(/ /g, ' ');
    if (format.currency && !format.percent) return locale === 'fr-FR' ? `${grouped} ${format.currency}` : `${format.currency}${grouped}`;
    return grouped;
  }
  const isZeroLike = value => (typeof value === 'number' ? value === 0 : typeof value === 'string' && /^\s*[-+]?0+(?:[.,]0*)?\s*$/.test(value));
  const isDateType = type => type === 'Date' || /^DateTime:/.test(String(type || ''));
  function toDate(value, type) {
    if (value instanceof Date) return value;
    if (typeof value === 'number' && isDateType(type)) return new Date(value * 1000);
    return null;
  }

  // Le texte d'une valeur. `opts.rawNumbers` : champs texte (Objet, À, Cc, Cci), nombre et booléen tels quels.
  function formatValue(value, format, type, opts) {
    opts = opts || {};
    if (value === null || value === undefined) return '';
    if (isCellError(value)) return '';
    if (Array.isArray(value)) {
      const flat = [];
      const walk = list => list.forEach(item => (Array.isArray(item) ? walk(item) : flat.push(item)));
      walk(value);
      return flat.map(item => formatValue(item, format, type, opts)).filter(Boolean).join(', ');
    }
    if (typeof value === 'boolean') return opts.rawNumbers ? String(value) : (value ? 'vrai' : 'faux');
    const date = toDate(value, type);
    if (date) return Number.isNaN(date.getTime()) ? '' : formatDate(date, format && format.type === 'date' ? format : null, type);
    if (typeof value === 'number') {
      if (opts.rawNumbers) return String(value);
      const numeric = type === 'Numeric' || type === 'Int' || (format && format.type === 'number');
      if (numeric && value === 0 && !(format && format.zero === 'show')) return '';
      if (format && format.type === 'number') return formatNumber(value, format);
      return numeric ? formatNumber(value, null) : String(value);
    }
    if (typeof value === 'object') return '';
    return String(value);
  }

  // ───────────────────────── Variables d'un texte ─────────────────────────

  // Toutes les clés « Table.Colonne » du document, de la plus longue à la plus courte.
  function variableKeys(env) {
    const keys = [];
    env.schema.forEach((columns, table) => columns.forEach((info, column) => keys.push({ table, column, key: `${table}.${column}` })));
    return keys.sort((a, b) => b.key.length - a.key.length);
  }
  // Après « #Table.Colonne », ajoute « .Colonne » tant que le texte suit un chemin de références (la colonne la plus longue l'emporte).
  function extendKeyPath(env, table, column, value, from) {
    let path = column, end = from;
    for (;;) {
      // La table où mène le chemin : chaque maillon doit être une colonne Référence.
      let reached = table;
      for (const hop of path.split('.')) {
        const ref = reached && referenceOf((columnInfo(env, reached, hop) || {}).type);
        reached = ref ? ref.table : null;
      }
      if (!reached) break;
      const next = Array.from((env.schema.get(reached) || new Map()).keys()).filter(colId => value.startsWith('.' + colId, end)).sort((a, b) => b.length - a.length)[0];
      if (!next) break;
      path += '.' + next;
      end += 1 + next.length;
    }
    return { column: path, end };
  }
  function findTextVariables(env, value) {
    const keys = variableKeys(env);
    const found = [];
    let at = value.indexOf(TRIGGER);
    while (at !== -1) {
      const keyAt = at + 1;
      const base = keys.find(item => value.startsWith(item.key, keyAt));
      if (base) {
        const path = extendKeyPath(env, base.table, base.column, value, keyAt + base.key.length);
        found.push({ start: at, end: path.end, table: base.table, column: path.column });
        at = value.indexOf(TRIGGER, path.end);
      } else {
        at = value.indexOf(TRIGGER, keyAt);
      }
    }
    return found;
  }

  // ───────────────────────── Résolution d'un texte ou d'un corps ─────────────────────────

  const FEATURE_LABELS = {
    condition: 'conditions', loop: 'boucles', calc: 'calculs', conditionalText: 'textes conditionnels',
    chip: 'puces (nom ou e-mail de l\'utilisateur, n° de ligne…)', words: 'nombres en toutes lettres',
    macroRule: 'règles de macro-modèle qui comparent deux colonnes', macroSlotType: 'annexes de macro-modèle qui ne sont pas des documents (e-mail, présentation…)'
  };
  const newReport = () => ({ unresolved: new Set(), unsupported: new Set() });
  const jsonAttr = (el, name) => { try { const raw = el.getAttribute(name); return raw ? JSON.parse(raw) : null; } catch (err) { return null; } };

  // La valeur d'une bulle (#Variable) en texte, avec « Avant » / « Après » ; un échec est noté dans le rapport.
  async function badgeText(env, contexts, report, badge, opts) {
    const table = badge.getAttribute('data-table'), column = badge.getAttribute('data-column');
    const format = jsonAttr(badge, 'data-format');
    if (jsonAttr(badge, 'data-condition')) report.unsupported.add('condition');
    if (jsonAttr(badge, 'data-loop')) report.unsupported.add('loop');
    if (format && format.words) report.unsupported.add('words');
    const resolved = await resolveRaw(env, table, column, contexts);
    if (resolved.error) {
      report.unresolved.add(`${table}.${column}`);
      return opts.silentErrors ? '' : `[?${table}.${column}]`;
    }
    const value = formatValue(resolved.value, format, resolved.type, opts);
    if (!value) return '';
    return text(badge.getAttribute('data-before')) + value + text(badge.getAttribute('data-after'));
  }
  // Une puce : date du jour, heure, smiley. Les autres ne se calculent pas ici.
  function chipText(env, report, chip) {
    const kind = chip.getAttribute('data-chip-kind') || 'date';
    const now = env.now();
    if (kind === 'date') return formatDate(now, null, 'DateTime:' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'));
    if (kind === 'time') return `${two(now.getHours())}:${two(now.getMinutes())}`;
    if (kind === 'emoji') return chip.getAttribute('data-chip-emoji') || chip.textContent;
    if (kind === 'footnote') return null;
    report.unsupported.add(/^(?:conditional|calc)/.test(kind) ? 'conditionalText' : 'chip');
    return '';
  }
  // Remplace, dans un fragment, chaque bulle et chaque puce par son texte. Ce qui dépend d'une évaluation (condition, boucle, calcul,
  // bloc conditionnel) n'est pas évalué : signalé.
  async function substituteIn(root, env, contexts, report, opts) {
    const badges = Array.from(root.querySelectorAll('span.var-badge'));
    const texts = await Promise.all(badges.map(badge => badgeText(env, contexts, report, badge, opts)));
    badges.forEach((badge, index) => badge.replaceWith(document.createTextNode(texts[index])));
    root.querySelectorAll('span.smart-chip').forEach(chip => {
      const value = chipText(env, report, chip);
      if (value !== null) chip.replaceWith(document.createTextNode(value));
    });
    if (root.querySelector('span.calc-badge')) report.unsupported.add('calc');
    root.querySelectorAll('span.calc-badge').forEach(el => el.remove());
    if (root.querySelector('div.conditional-text, span.conditional-value, [data-type="conditional-checkbox"], .conditional-checkbox')) report.unsupported.add('conditionalText');
    if (root.querySelector('[data-loop]')) report.unsupported.add('loop');
  }

  async function resolveBody(env, contexts, report, html) {
    const root = parseHtml(html);
    await substituteIn(root, env, contexts, report, {});
    return plainTextFromNode(root);
  }
  // Objet, À, Cc, Cci : du texte brut « #Table.Colonne », ou, dès qu'une bulle porte un réglage, un <p class="pp-field"> avec des bulles.
  const isRichField = value => typeof value === 'string' && value.startsWith('<p class="pp-field">') && value.endsWith('</p>');
  async function resolveField(env, contexts, report, raw, opts) {
    const value = text(raw);
    if (!value) return '';
    const options = Object.assign({ rawNumbers: true }, opts);
    if (isRichField(value)) {
      const root = parseHtml(value);
      await substituteIn(root, env, contexts, report, options);
      return root.textContent.trim();
    }
    const matches = findTextVariables(env, value);
    if (!matches.length) return value;
    const texts = await Promise.all(matches.map(async match => {
      const resolved = await resolveRaw(env, match.table, match.column, contexts);
      if (resolved.error) {
        report.unresolved.add(`${match.table}.${match.column}`);
        return options.silentErrors ? '' : `[?${match.table}.${match.column}]`;
      }
      return formatValue(resolved.value, null, resolved.type, options);
    }));
    let last = 0, out = '';
    matches.forEach((match, index) => { out += value.slice(last, match.start) + texts[index]; last = match.end; });
    return out + value.slice(last);
  }

  // ───────────────────────── API ─────────────────────────

  const modelOf = row => ({
    id: row.id, name: field(row, 'Name', 'Nom'), type: field(row, 'TemplateType', 'TypeModele') || 'document', content: field(row, 'Content', 'Contenu'),
    subject: field(row, 'Subject', 'Objet'), to: field(row, 'To', 'Destinataires'), cc: text(row.Cc), bcc: field(row, 'Bcc', 'Cci'), margins: text(row.Margins)
  });
  async function loadModels(env) {
    let read;
    try { read = await readFirst(env.rows, MODELS_TABLES); }
    catch (err) { throw Object.assign(codedError('models-table-missing', `Table des modèles introuvable dans le document (${err.message})`), { detail: err.message }); }
    return read.rows.map(modelOf).filter(model => model.type !== 'reglages' && model.name.trim());
  }
  // Le modèle de ce nom (identifiant de sa ligne, type) : ce qu'il faut pour demander à Publipostage+ de l'ouvrir (la liste #template-select porte les identifiants).
  // Plusieurs modèles de même nom : le premier, comme partout ailleurs. null quand aucun ne porte ce nom. `cache` : la mémoire partagée de la vue Relecture & envoi.
  async function findModel(name, options) {
    const reads = options && options.cache ? sharedCache().reads : null;
    const rows = table => {
      if (!reads) return CoreGrist.getTable(table);
      if (!reads.has(table)) reads.set(table, CoreGrist.getTable(table));
      return reads.get(table);
    };
    const found = (await loadModels({ rows })).find(model => model.name === name);
    return found ? { id: found.id, name: found.name, type: found.type } : null;
  }

  // Les noms des modèles de type « e-mail » (Publipostage+), par ordre alphabétique.
  async function listEmailModels() {
    const env = { rows: name => CoreGrist.getTable(name) };
    const models = (await loadModels(env)).filter(model => model.type === MAIL_TYPE);
    const names = Array.from(new Set(models.map(model => model.name)));
    return names.sort((a, b) => a.localeCompare(b, 'fr')).map(name => ({ name }));
  }

  // Les noms des modèles de type « document » (le courrier), par ordre alphabétique.
  async function listDocumentModels() {
    const env = { rows: name => CoreGrist.getTable(name) };
    const models = (await loadModels(env)).filter(model => model.type === DOCUMENT_TYPE || model.type === MACRO_TYPE);
    const names = Array.from(new Set(models.map(model => model.name)));
    return names.sort((a, b) => a.localeCompare(b, 'fr')).map(name => ({ name }));
  }

  // Ce que le widget voit dans Publipostage_Modeles, pour proposer les modèles dans un paramétrage et dire quoi en cas de liste vide :
  // les noms des modèles e-mail et document, le nombre de modèles lus et leur répartition par type. Lève 'models-table-missing' si la table manque.
  async function modelOverview() {
    const env = { rows: name => CoreGrist.getTable(name) };
    const models = await loadModels(env);
    const namesOf = type => Array.from(new Set(models.filter(model => model.type === type).map(model => model.name))).sort((a, b) => a.localeCompare(b, 'fr'));
    const counts = {};
    models.forEach(model => { counts[model.type] = (counts[model.type] || 0) + 1; });
    // Le courrier est un document ou un macro-modèle (un document assemblé) ; `macros` : les noms de ces derniers, pour les ranger à part.
    const macros = namesOf(MACRO_TYPE);
    return { mail: namesOf(MAIL_TYPE), letter: Array.from(new Set(namesOf(DOCUMENT_TYPE).concat(macros))).sort((a, b) => a.localeCompare(b, 'fr')), macros, total: models.length, counts };
  }

  // Les lignes d'où lire une variable : la fiche Notifications du projet d'abord (la table de la vue Publipostage+ habituelle), puis le projet.
  async function contextsFor(env, projectRow) {
    const contexts = [];
    if (env.schema.has('Notifications') && columnInfo(env, 'Notifications', 'Projet')) {
      try {
        const sheet = (await env.rows('Notifications')).find(row => unwrapRef(row.Projet) === projectRow.id);
        if (sheet) contexts.push({ table: 'Notifications', row: sheet });
      } catch (err) { /* pas de fiche Notifications : le projet seul */ }
    }
    contexts.push({ table: 'Projets', row: projectRow });
    return contexts;
  }

  const ISSUE_TEXT = {
    unresolved: issue => `${issue.keys.length} variable${issue.keys.length > 1 ? 's' : ''} sans valeur lisible : ${issue.keys.join(', ')}`,
    unsupported: issue => `Le modèle contient des ${issue.labels.join(', ')} que le widget n'évalue pas : relisez le mail`,
    badAddress: issue => `Adresse qui ne ressemble pas à une adresse e-mail : ${issue.address}`,
    noRecipient: () => 'Le destinataire du modèle n\'a donné aucune adresse pour ce projet',
    macroModelMissing: issue => `Une annexe du macro-modèle vise un modèle qui n'existe plus (${issue.ids.join(', ')}) : elle est absente de l'aperçu`,
    tooLong: issue => `Lien de ${issue.length} caractères (limite sûre : ${issue.limit}) : certaines messageries le tronqueront`
  };
  const issueText = issue => (ISSUE_TEXT[issue.kind] ? ISSUE_TEXT[issue.kind](issue) : issue.kind);

  // Prépare le brouillon d'un projet. Rend { url, fields, bodyText, length, issues, modelName }.
  // Erreurs (`error.code`) : 'models-table-missing', 'model-missing', 'project-missing'.
  const prepare = args => memoized('mail', args, () => prepareFresh(args));
  async function prepareFresh({ project, modelName, client, now, cache }) {
    const env = await createEnv({ now, cache });
    const model = (await loadModels(env)).find(item => item.type === MAIL_TYPE && item.name === modelName);
    if (!model) throw codedError('model-missing', `Modèle « ${modelName} » introuvable parmi les modèles e-mail`);
    const projectRow = (await env.rows('Projets')).find(row => row.id === Number(project.id));
    if (!projectRow) throw codedError('project-missing', 'Projet introuvable dans Grist');
    return draftFrom(env, model, await contextsFor(env, projectRow), client, null);
  }
  // Le brouillon d'une LIGNE d'une table quelconque (séance, invité…) : ce que fait `prepare` pour un projet, avec cette ligne pour seule source des variables (les
  // références et les « Tables liées » s'en détachent comme pour un projet). `row` : { table, id } ; `defaults.bcc` : les destinataires à mettre en copie cachée quand
  // le modèle n'en donne aucun (invités habituels : une liste, pas une ligne). Rend { url, fields, bodyText, length, issues, modelName }.
  // Erreurs (`error.code`) : 'models-table-missing', 'model-missing', 'row-missing'.
  const prepareRow = args => memoized('mailrow', args, () => prepareRowFresh(args));
  async function prepareRowFresh({ row, modelName, client, now, cache, defaults }) {
    const env = await createEnv({ now, cache });
    const model = (await loadModels(env)).find(item => item.type === MAIL_TYPE && item.name === modelName);
    if (!model) throw codedError('model-missing', `Modèle « ${modelName} » introuvable parmi les modèles e-mail`);
    const found = (await env.rows(row.table)).find(item => item.id === Number(row.id));
    if (!found) throw codedError('row-missing', `Ligne introuvable dans ${row.table}`);
    return draftFrom(env, model, [{ table: row.table, row: found }], client, defaults || null);
  }
  async function draftFrom(env, model, contexts, client, defaults) {
    const report = newReport();
    const [subject, to, cc, bcc0] = await Promise.all([
      resolveField(env, contexts, report, model.subject, {}),
      resolveField(env, contexts, report, model.to, { silentErrors: true }),
      resolveField(env, contexts, report, model.cc, { silentErrors: true }),
      resolveField(env, contexts, report, model.bcc, { silentErrors: true })
    ]);
    const bcc = !to.trim() && !cc.trim() && !bcc0.trim() && defaults && defaults.bcc ? defaults.bcc : bcc0;
    const bodyText = await resolveBody(env, contexts, report, model.content);
    const url = buildMailtoUrl({ to, cc, bcc, subject, bodyText, client: CLIENTS.includes(client) ? client : 'standard' });
    const issues = [];
    if (report.unresolved.size) issues.push({ kind: 'unresolved', keys: Array.from(report.unresolved) });
    if (report.unsupported.size) issues.push({ kind: 'unsupported', labels: Array.from(report.unsupported).map(key => FEATURE_LABELS[key] || key) });
    const everyone = addressesOf(to).concat(addressesOf(cc), addressesOf(bcc));
    const bad = everyone.find(address => !looksLikeAddress(address));
    if (bad) issues.push({ kind: 'badAddress', address: bad });
    else if (!everyone.length && (model.to.trim() || model.cc.trim() || model.bcc.trim())) issues.push({ kind: 'noRecipient' });
    const check = checkUrlLength(url);
    if (!check.safe) issues.push({ kind: 'tooLong', length: check.length, limit: check.limit });
    return { url, fields: { to, cc, bcc, subject }, bodyText, length: check.length, issues, modelName: model.name };
  }

  // La page d'un modèle (colonne Margins, JSON de Publipostage+ : marges en mm, orientation, format) : A4 portrait et marge par défaut de 28 pt sans réglage.
  // Un format libre s'écrit « 190.5x338.7 » (côté court d'abord).
  const PAPER_MM = { A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148] };
  const DEFAULT_MARGIN_MM = 28 * 25.4 / 72;
  function pageOf(marginsJson) {
    let raw = {};
    try { const parsed = JSON.parse(marginsJson); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) raw = parsed; } catch (err) { /* aucun réglage lisible : A4 */ }
    const custom = /^(\d{1,3}(?:\.\d)?)x(\d{1,3}(?:\.\d)?)$/.exec(String(raw.format || ''));
    let [width, height] = PAPER_MM[raw.format] || (custom ? [Number(custom[1]), Number(custom[2])] : PAPER_MM.A4);
    if (raw.orientation === 'landscape' && !raw.orientationAuto) [width, height] = [height, width];
    const side = key => { const value = Number(raw[key]); return raw[key] !== '' && raw[key] != null && isFinite(value) && value >= 0 && value < Math.min(width, height) / 2 ? value : DEFAULT_MARGIN_MM; };
    return { widthMm: width, heightMm: height, margins: { top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left') } };
  }

  // ───────────────────────── Macro-modèles ─────────────────────────
  // Un modèle de type « macro » est un seul document assemblé à partir d'autres modèles (page de garde, annexes) : sa colonne Content porte du JSON
  // { slots: [...] } et non du HTML (js/macro-templates.js de Publipostage+). Une position est « fixed » (un modèle) ou « conditional » (le modèle de
  // la première règle { column, operator, value, modeleId } qui convient, sinon defaultModeleId). Une même ligne alimente toutes les positions. Port
  // réduit : les comparaisons courantes (js/condition-rules.js) sont évaluées, la comparaison à une AUTRE colonne est signalée, jamais devinée.
  const PAGE_BREAK_HTML = '<div class="page-break-marker" contenteditable="false">Saut de page</div>';
  function parseSlots(json) {
    try { const parsed = JSON.parse(json); return parsed && Array.isArray(parsed.slots) ? parsed.slots : []; } catch (err) { return []; }
  }
  const isBlank = value => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  const BOOL_WORDS = { oui: true, vrai: true, true: true, 1: true, yes: true, non: false, faux: false, false: false, 0: false, no: false };
  const toBool = word => { const key = String(word == null ? '' : word).trim().toLowerCase(); return Object.prototype.hasOwnProperty.call(BOOL_WORDS, key) ? BOOL_WORDS[key] : null; };
  const COMPARE = { '=': (a, b) => a === b, '≠': (a, b) => a !== b, '>': (a, b) => a > b, '<': (a, b) => a < b, '≥': (a, b) => a >= b, '≤': (a, b) => a <= b };
  const compare = (operator, a, b) => !!COMPARE[operator] && COMPARE[operator](a, b);
  const textOfValue = value => String(isBlank(value) ? '' : value);
  // Une date saisie dans la règle (« 26/09/2026 » ou « 2026-09-26 ») : son jour AAAA-MM-JJ, ou null.
  function dayOfText(raw) {
    const text0 = String(raw == null ? '' : raw).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text0), fr = iso ? null : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text0);
    const [y, mo, d] = iso ? [+iso[1], +iso[2], +iso[3]] : fr ? [+fr[3], +fr[2], +fr[1]] : [0, 0, 0];
    if (!y || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
    return `${y}-${two(mo)}-${two(d)}`;
  }
  // Le jour d'une valeur de colonne Date ou Date et heure (secondes UTC, ou objet Date), dans le fuseau de la colonne.
  function dayOfValue(value, type) {
    const instant = value instanceof Date ? value : (typeof value === 'number' && isFinite(value) ? new Date(value * 1000) : null);
    if (!instant || isNaN(instant.getTime())) return null;
    const zone = dateTimeZoneOf(type) || instant.timezone;
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: validZone(zone), year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); } catch (err) { return null; }
  }
  function compareValues(actual, operator, expected, rawType) {
    const type = String(rawType || '');
    if (operator === 'vide') return isBlank(actual);
    if (operator === 'non vide') return !isBlank(actual);
    if (Array.isArray(actual) && (operator === '=' || operator === '≠')) {
      const holds = actual.some(item => compareValues(item, '=', expected, type));
      return operator === '=' ? holds : !holds;
    }
    if (type === 'Bool' && (actual === true || actual === false) && (operator === '=' || operator === '≠')) {
      const wanted = toBool(expected);
      return wanted === null ? false : compare(operator, actual, wanted);
    }
    const isDateColumn = type === 'Date' || type.indexOf('DateTime') === 0 || actual instanceof Date;
    if (isDateColumn) {
      const day = dayOfValue(actual, type);
      if (day === null) return isBlank(actual) && operator === '≠';
      if (operator === 'contient') return day.indexOf(String(expected == null ? '' : expected).trim().toLowerCase()) !== -1;
      const wanted = dayOfText(expected);
      return !!wanted && compare(operator, day, wanted);
    }
    if (operator === 'contient') return textOfValue(actual).toLowerCase().indexOf(String(expected == null ? '' : expected).toLowerCase()) !== -1;
    const decimal = typeof actual === 'number' && /^\s*[-+]?\d+,\d+\s*$/.test(String(expected)) ? String(expected).replace(',', '.') : expected;
    const aNum = Number(actual), eNum = Number(decimal);
    if (!isBlank(actual) && !isBlank(expected) && actual !== true && actual !== false && isFinite(aNum) && isFinite(eNum)) return compare(operator, aNum, eNum);
    return compare(operator, textOfValue(actual).trim(), textOfValue(expected).trim());
  }
  // La valeur d'une colonne de règle : « Colonne » (la fiche Notifications du projet d'abord, puis le projet) ou « Table.Colonne ».
  async function ruleOperand(env, contexts, rawColumn) {
    const dot = String(rawColumn).indexOf('.');
    if (dot >= 0) return resolveRaw(env, rawColumn.slice(0, dot), rawColumn.slice(dot + 1), contexts);
    let first = null;
    for (const context of contexts) {
      const found = await resolveIn(env, context.table, rawColumn, context);
      if (!found.error) return found;
      first = first || found;
    }
    return first || { error: 'colonne introuvable' };
  }
  async function ruleHolds(env, contexts, report, rule) {
    if (!rule || !rule.column) return false;
    if (typeof rule.valueColumn === 'string') { report.unsupported.add('macroRule'); return false; }
    const operand = await ruleOperand(env, contexts, rule.column);
    if (operand.error) { report.unresolved.add(String(rule.column)); return false; }
    const values = operand.multi && Array.isArray(operand.value) ? (operand.value.length ? operand.value : [null]) : [operand.value];
    return values.some(value => compareValues(value, rule.operator, rule.value, operand.type));
  }
  async function pickSlotModelId(env, contexts, report, slot) {
    if (!slot) return null;
    let chosen = null;
    if (slot.type === 'fixed') chosen = slot.modeleId;
    else if (slot.type === 'conditional') {
      chosen = slot.defaultModeleId;
      for (const rule of Array.isArray(slot.rules) ? slot.rules : []) {
        if (await ruleHolds(env, contexts, report, rule)) { chosen = rule.modeleId; break; }
      }
    }
    if (chosen === undefined || chosen === null || chosen === '') return null;
    const hidden = Array.isArray(slot.hiddenModeleIds) ? slot.hiddenModeleIds : [];
    return hidden.some(id => String(id) === String(chosen)) ? null : chosen;
  }
  // Le HTML brut (variables pas encore remplacées) du macro-modèle pour cette ligne : un fragment par position retenue, séparés par un saut de page.
  async function macroHtml(env, contexts, report, model, models, missing) {
    const fragments = [];
    for (const slot of parseSlots(model.content)) {
      const id = await pickSlotModelId(env, contexts, report, slot);
      if (id === null) continue;
      const slotModel = models.find(item => String(item.id) === String(id));
      if (!slotModel) { missing.push(String(id)); continue; }
      if (slotModel.type !== DOCUMENT_TYPE) { report.unsupported.add('macroSlotType'); continue; }
      fragments.push(slotModel.content);
    }
    return fragments.join(PAGE_BREAK_HTML);
  }

  // ───────────────────────── Aperçu d'un courrier (modèle de type « document ») ─────────────────────────

  // Le HTML d'un modèle est écrit par l'éditeur de Publipostage+ ; il est tout de même nettoyé avant d'être affiché dans la page, par LISTE BLANCHE (audit du 15/12/2026, M13 : l'ancienne liste
  // de balises à retirer laissait passer tout ce qu'on n'y avait pas pensé) : seules les balises de mise en forme d'un courrier et les attributs sûrs sont gardés.
  //  - une balise hors liste est dépliée (son texte reste) ; les balises qui exécutent, chargent ou saisissent (script, cadre, objet, feuille de style, formulaire, svg, média…) sont retirées avec leur contenu ;
  //  - un attribut hors liste disparaît (tous les « on… », « formaction », « srcdoc », « target »…) ; les `data-*` restent (inertes) ;
  //  - un lien ne garde son adresse que si elle est http(s), mailto, tel ou une ancre ; une image que si sa source est http(s) ou une image « data: » ;
  //  - un style qui appelle une adresse ou un script (url(), expression(), @import, javascript:) est retiré en entier.
  const REMOVED_WITH_CONTENT = 'script, style, iframe, frame, frameset, object, embed, applet, link, meta, base, form, noscript, template, svg, math, head, title, audio, video, source, track, canvas, dialog, select, textarea, option, optgroup, xmp, listing, noframes, noembed, plaintext, portal';
  const ALLOWED_TAGS = new Set(['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol', 'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr']);
  const ALLOWED_ATTRIBUTES = new Set(['class', 'id', 'lang', 'dir', 'title', 'style', 'align', 'valign', 'width', 'height', 'colspan', 'rowspan', 'border', 'cellpadding', 'cellspacing', 'bgcolor', 'color', 'face', 'size', 'nowrap', 'start', 'type', 'reversed', 'value', 'span', 'scope', 'headers', 'abbr', 'alt', 'datetime', 'cite', 'href', 'src']);
  const SAFE_HREF = /^(?:https?:|mailto:|tel:|#)/i;
  const SAFE_SRC = /^(?:https?:|data:image\/(?:png|jpe?g|gif|webp|bmp|svg\+xml)[;,])/i;
  // Une barre oblique inverse (échappement CSS : « \75rl( » = « url( ») fait aussi retirer le style : le filtre lit le texte tel qu'il est écrit, il ne sait pas décoder le CSS (contre-essai du 17/12/2026).
  const UNSAFE_STYLE = /\\|url\s*\(|expression\s*\(|@import|javascript:|vbscript:|behavior\s*:|-moz-binding/i;
  // Ce qu'un navigateur lit d'une adresse : espaces et caractères de contrôle ignorés (« java\tscript: »), majuscules sans importance.
  const compact = value => String(value || '').replace(/[\u0000-\u001f\u007f\s]+/g, '');
  function sanitizeHtml(root) {
    root.querySelectorAll(REMOVED_WITH_CONTENT).forEach(node => node.remove());
    // Les balises hors liste sont dépliées du plus profond au plus haut : leurs enfants remontent d'un cran, puis sont examinés à leur tour.
    Array.from(root.querySelectorAll('*')).reverse().forEach(node => {
      if (!node.parentNode || ALLOWED_TAGS.has(node.tagName.toLowerCase())) return;
      node.replaceWith(...Array.from(node.childNodes));
    });
    root.querySelectorAll('*').forEach(node => {
      Array.from(node.attributes).forEach(attribute => {
        const name = attribute.name.toLowerCase(), value = compact(attribute.value);
        let keep = ALLOWED_ATTRIBUTES.has(name) || /^data-[a-z0-9_.:-]+$/.test(name);
        if (keep && name === 'href') keep = node.tagName === 'A' && SAFE_HREF.test(value);
        else if (keep && name === 'src') keep = node.tagName === 'IMG' && SAFE_SRC.test(value);
        else if (keep && name === 'style') keep = !UNSAFE_STYLE.test(value);
        if (!keep) node.removeAttribute(attribute.name);
      });
    });
    return root;
  }
  // Le courrier d'un projet d'après un modèle de type « document » : variables remplacées, HTML nettoyé. Même résolution que le mail (ce que le
  // widget ne sait pas évaluer — conditions, boucles, calculs — est signalé dans `issues`, jamais deviné) : c'est un aperçu à relire, le PDF
  // officiel reste celui que produit Publipostage+.
  // Rend { html, issues, modelName }. Erreurs (`error.code`) : 'models-table-missing', 'model-missing', 'project-missing'.
  const prepareDocument = args => memoized('doc', args, () => prepareDocumentFresh(args));
  async function prepareDocumentFresh({ project, modelName, now, cache }) {
    const env = await createEnv({ now, cache });
    const models = await loadModels(env);
    const model = models.find(item => (item.type === DOCUMENT_TYPE || item.type === MACRO_TYPE) && item.name === modelName);
    if (!model) throw codedError('model-missing', `Modèle « ${modelName} » introuvable parmi les modèles de document`);
    const projectRow = (await env.rows('Projets')).find(row => row.id === Number(project.id));
    if (!projectRow) throw codedError('project-missing', 'Projet introuvable dans Grist');
    const contexts = await contextsFor(env, projectRow);
    const report = newReport();
    const missing = [];
    const root = parseHtml(model.type === MACRO_TYPE ? await macroHtml(env, contexts, report, model, models, missing) : model.content);
    await substituteIn(root, env, contexts, report, {});
    sanitizeHtml(root);
    const holder = document.createElement('div');
    holder.appendChild(root);
    const issues = [];
    if (report.unresolved.size) issues.push({ kind: 'unresolved', keys: Array.from(report.unresolved) });
    if (report.unsupported.size) issues.push({ kind: 'unsupported', labels: Array.from(report.unsupported).map(key => FEATURE_LABELS[key] || key) });
    if (missing.length) issues.push({ kind: 'macroModelMissing', ids: missing });
    return { html: holder.innerHTML, issues, modelName: model.name, macro: model.type === MACRO_TYPE, page: pageOf(model.margins) };
  }

  global.VisaMail = {
    CLIENTS, MODELS_TABLE, SAFE_URL_LENGTH,
    prepare, prepareRow, prepareDocument, listEmailModels, listDocumentModels, modelOverview, findModel, issueText, openLink, peek, clearCache,
    // Exposés pour les tests.
    buildMailtoUrl, plainTextFromHtml, checkUrlLength, addressesOf, looksLikeAddress, formatValue, formatDate, sanitizeHtml
  };
}(window));
