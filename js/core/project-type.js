/* Type d'une ligne de Projets (colonne Choice `Projets.Type_projet`) : un même projet peut avoir plusieurs lignes de même nom.
 *
 * Demande d'Antoine (30/11/2026) : « un projet pourra avoir plusieurs lignes, avec le même nom, lors d'une réattribution ou d'une
 * prolongation ; il faudra bien prendre en compte la case type partout dans le widget et dans les recherches », puis « si même nom et un
 * doute, il peut me l'indiquer et me proposer d'indiquer si prolongation / réattribution ». Ces lignes ne sont PAS des doublons : aucun
 * écran ne doit les fusionner, et on doit pouvoir les distinguer à l'œil (étiquette à côté du nom) comme à la recherche (le type est cherché
 * avec le nom).
 *
 * Valeurs du Choice : `Projet` (ligne initiale, défaut), `Ingenierie_creation`, `Ingenierie_renouvellement`, `reattribution`, `prolongation`,
 * `myphd+`, `Arret` (ajouté par Antoine le 15/12/2026 : le projet FILS créé quand un projet s'arrête, donc toujours rattaché à un parent). Mêmes libellés que l'outil d'import (`TYPE_LABELS` de js/pages/import-historique-logic.js ; un test vérifie qu'ils ne divergent pas).
 *
 * Ce module ne lit que des lignes de Projets (aucun accès à Grist, aucune écriture). Étiquette d'une ligne :
 *  - type autre que « Projet » : son libellé (« Prolongation », « Réattribution », « Ingénierie création »…), toujours ;
 *  - type « Projet » (ou vide) qui partage son nom (Acronyme ou titre) avec d'autres lignes : « Initiale » quand aucune autre n'est de type
 *    « Projet », sinon « À qualifier » (même nom, même type : on ne sait pas laquelle est la prolongation) ;
 *  - type « Projet » sans homonyme : aucune étiquette (le cas ordinaire reste inchangé).
 */
(function (global) {
  'use strict';

  const LABELS = Object.freeze({ 'projet': '', 'ingenierie_creation': 'Ingénierie création', 'ingenierie_renouvellement': 'Ingénierie renouvellement', 'reattribution': 'Réattribution', 'prolongation': 'Prolongation', 'myphd+': 'MyPhD+', 'arret': 'Arrêt' });
  // DERIVED : les lignes qui sont « le même projet » que leur ligne initiale (jamais un doublon, leurs montants sont des compléments : Dashboard, OPE, alertes).
  // Un « Arrêt » n'en est PAS (15/12/2026) : c'est un projet fils à part entière, dont le Type ne change aucun montant ; aucune règle de calcul ne lui est inventée.
  const DERIVED = Object.freeze(['reattribution', 'prolongation']);
  // NEEDS_PARENT : les types qui sont, par définition, la suite ou le fils d'un projet existant : sans « Projet parent », c'est une anomalie (parent-check-logic.js, modale projet).
  const NEEDS_PARENT = Object.freeze(DERIVED.concat(['arret']));
  const TAG_INITIAL = 'Initiale';
  const TAG_CHECK = 'À qualifier';
  const TITLES = Object.freeze({
    derived: 'Ligne de prolongation ou de réattribution : même projet que la ligne initiale, pas un doublon.',
    stop: 'Arrêt : projet fils créé quand un projet s\'arrête, rattaché à son projet parent.',
    typed: 'Type de la ligne dans Projets (colonne « Type de projet »).',
    initial: 'Ligne initiale : d\'autres lignes (prolongation, réattribution…) portent le même nom.',
    check: 'Une autre ligne porte le même nom avec le même type. Ouvrez la fiche pour indiquer s\'il s\'agit d\'une prolongation ou d\'une réattribution.'
  });

  const text = value => (value == null ? '' : String(value));
  const typeKey = value => text(value).trim().toLowerCase();
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const isPlain = value => { const key = typeKey(value); return !key || key === 'projet'; };
  const poolOf = () => (global.CoreState && typeof global.CoreState.getTable === 'function' && global.CoreState.getTable('Projets')) || [];

  // Libellé d'une valeur du Choice : '' pour « Projet » / vide ; une valeur inconnue (ajoutée dans Grist) reste telle quelle.
  function label(value) {
    const key = typeKey(value);
    if (!key) return '';
    if (key in LABELS) return LABELS[key];
    const plain = fold(value); // « Arrêt » écrit avec l'accent dans le Choice de Grist
    return plain in LABELS ? LABELS[plain] : text(value).trim();
  }
  const isDerived = value => DERIVED.indexOf(typeKey(value)) >= 0;
  const isStop = value => fold(value) === 'arret'; // « Arret » ou « Arrêt », quelle que soit la casse
  const needsParent = value => isDerived(value) || isStop(value);

  // Index des noms d'un ensemble de lignes : nom normalisé (Acronyme ET titre, sans accent ni casse) -> lignes qui le portent. Mémorisé par tableau
  // (WeakMap, comme CoreUtils.indexBy : les tables du widget sont remplacées en bloc à chaque rechargement).
  const indexes = new WeakMap();
  function buildIndex(pool) {
    const byName = new Map();
    for (let i = 0; i < pool.length; i++) {
      const row = pool[i];
      if (row == null) continue;
      const names = new Set([fold(row.Acronyme), fold(row.Projet)]);
      names.forEach(name => { if (!name) return; if (!byName.has(name)) byName.set(name, []); byName.get(name).push(row); });
    }
    return byName;
  }
  function indexOf(pool) {
    if (!Array.isArray(pool)) return new Map();
    const last = pool.length ? pool[pool.length - 1] : undefined;
    let entry = indexes.get(pool);
    if (!entry || entry.length !== pool.length || entry.last !== last) { entry = { length: pool.length, last, byName: buildIndex(pool) }; indexes.set(pool, entry); }
    return entry.byName;
  }

  // Les autres lignes qui portent le même nom (Acronyme ou titre) que `row`. `pool` : les lignes de Projets (défaut : la table du widget).
  function homonyms(row, pool) {
    if (!row) return [];
    const byName = indexOf(pool || poolOf()), seen = new Set(), out = [];
    [fold(row.Acronyme), fold(row.Projet)].forEach(name => {
      (name && byName.get(name) || []).forEach(other => { if (other !== row && String(other.id) !== String(row.id) && !seen.has(other)) { seen.add(other); out.push(other); } });
    });
    return out;
  }

  // { tag, kind, title, derived, homonyms } d'une ligne : voir l'en-tête pour les règles. kind : 'derived' | 'typed' | 'initial' | 'check' | ''.
  function describe(row, pool) {
    const type = row ? row.Type_projet : null, derived = isDerived(type);
    if (!row) return { tag: '', kind: '', title: '', derived: false, homonyms: 0 };
    const others = homonyms(row, pool);
    let tag = '', kind = '';
    if (!isPlain(type)) { tag = label(type); kind = derived ? 'derived' : 'typed'; }
    else if (others.length) {
      kind = others.some(other => isPlain(other.Type_projet)) ? 'check' : 'initial';
      tag = kind === 'check' ? TAG_CHECK : TAG_INITIAL;
    }
    const title = kind === 'typed' && isStop(type) ? TITLES.stop : (kind ? TITLES[kind] : '');
    return { tag, kind, title, derived, homonyms: others.length };
  }

  const tagOf = (row, pool) => describe(row, pool).tag;

  // L'étiquette à côté d'un nom : <small class="type-tag is-derived">Prolongation</small> (vide sans étiquette). `escape` : CoreUtils.escapeHtml par défaut.
  function tagHtml(row, pool) {
    const info = describe(row, pool);
    if (!info.tag) return '';
    const esc = global.CoreUtils && global.CoreUtils.escapeHtml ? global.CoreUtils.escapeHtml : (value => text(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]));
    return `<small class="type-tag is-${info.kind}" title="${esc(info.title)}">${esc(info.tag)}</small>`;
  }

  // Le même nom en texte (toasts, listes de choix, infobulles) : « INNOVX · Prolongation » ; le nom seul sans étiquette.
  function withType(name, row, pool) {
    const tag = tagOf(row, pool);
    return tag ? `${text(name)} · ${tag}` : text(name);
  }

  // Ce qu'une recherche doit pouvoir trouver en plus du nom : le libellé affiché et la valeur brute du Choice (« prolongation », « Ingenierie_creation »)
  // et l'étiquette « Initiale » / « À qualifier ». À coller au texte cherché (tout en minuscules, sans accents : voir `fold`).
  function searchText(row, pool) {
    if (!row) return '';
    const raw = typeKey(row.Type_projet), plain = isPlain(row.Type_projet);
    return fold([plain ? '' : label(row.Type_projet), plain ? '' : raw, tagOf(row, pool)].filter(Boolean).join(' '));
  }
  // La recherche d'un projet par texte : un morceau de l'acronyme, du titre ou du type, ou plusieurs mots (« INNOVX prolongation ») dont chacun est trouvé quelque
  // part dans le nom ou le type. Plus permissive que la recherche sur le nom seul, jamais moins : ce qui était trouvé l'est toujours.
  // `options.title: false` : les pages dont le champ de recherche ne porte que sur l'acronyme (Administratif, Installation des fonds : « Acronyme… ») gardent cette règle,
  // le type s'y cherche en plus de l'acronyme mais le titre du projet reste hors recherche.
  function matches(row, query, pool, options) {
    const needle = fold(query);
    if (!needle) return true;
    const withTitle = !options || options.title !== false;
    const acro = fold(row && row.Acronyme), title = withTitle ? fold(row && row.Projet) : '', type = searchText(row, pool);
    if (acro.includes(needle) || (title && title.includes(needle)) || type.includes(needle)) return true;
    const words = needle.split(' ');
    if (words.length < 2) return false;
    const all = `${acro} ${title} ${type}`;
    return words.every(word => all.includes(word));
  }

  // Tri : à nom égal, la ligne initiale avant ses prolongations / réattributions (les homonymes restent côte à côte, dans un ordre stable).
  const sortRank = row => (isPlain(row && row.Type_projet) ? 0 : (isDerived(row && row.Type_projet) ? 2 : 1));
  const compare = (a, b) => sortRank(a) - sortRank(b);

  global.CoreProjectType = { LABELS, DERIVED, NEEDS_PARENT, TAG_INITIAL, TAG_CHECK, label, isDerived, isStop, needsParent, isPlain, homonyms, describe, tagOf, tagHtml, withType, searchText, matches, sortRank, compare, fold };
})(window);
