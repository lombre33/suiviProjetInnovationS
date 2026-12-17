/* La famille d'un projet (17/12/2026) : le projet initial et ses suites (prolongations, réattributions, arrêts), lues dans Projets — les règles de l'onglet « Réattribution / Prolongation » de la
 * fiche projet, sans aucun accès à Grist ni au DOM.
 *
 * Antoine (17/12) : « un onglet dédié réattribution/prolongation dans la modale projet » ; « si réattribution -> ajout financier donc nouveau montant à afficher » ;
 * « si prolongation afficher la date de fin initiale et la nouvelle ».
 *
 * Rien n'est inventé, tout est lu :
 *  - le lien est `Projet_Parent_le_cas_echeant_` (« rattaché à ») ; la famille est l'arbre qui part du projet le plus haut de la chaîne des parents, ses lignes classées par date de décision (la plus
 *    ancienne d'abord, comme le Dashboard), puis par acronyme ;
 *  - le budget d'une ligne = la somme de ses montants saisis dans la fiche (masses × années × OPE : `CoreOpes.yearAmount`, 2022 à 2030) ; AUCUN total de famille n'est donné, sauf le « nouveau montant » :
 *    une réattribution est un ajout de financement, son montant est un complément (décision du 26/11/2026, déjà appliquée par le Dashboard) ; le nouveau montant = le budget du projet initial + celui de
 *    chaque réattribution de la famille (une simple somme de lignes, jamais une règle de calcul). Les prolongations et les arrêts ne s'additionnent pas : rien ne dit qu'ils ajoutent un financement ;
 *  - la fin de financement d'une ligne = sa `Date_limite_financement` (saisie dans la fiche, jamais écrite par l'import) ; une prolongation montre celle de son parent (la date qu'elle prolonge) puis la sienne ;
 *  - la décision d'une ligne = le n° de la décision d'instance qui lui est reliée (`numero_decision` → `Decisions_associes`, à défaut le texte `prolongation_numeroDecisionInitial` déjà saisi) et la date de
 *    l'instance rattachée (`Instance_ratache_date`, à défaut `prolongation_DateCTOInitial`). Lecture seule : l'onglet n'écrit AUCUNE de ces colonnes.
 * La ligne de la fiche ouverte (`self`) porte ce que la fiche contient À CET INSTANT (Type, parent, date, budget, statut) : le tableau montre ce qui sera enregistré, pas ce qui l'était. Une fiche en cours de
 * création n'est pas encore dans Projets : elle prend l'identifiant -1 (jamais 0, qui veut dire « sans parent »).
 */
(function (global) {
  'use strict';

  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const NEW_ID = -1;
  const MAX_DEPTH = 8;
  const text = value => (value == null ? '' : String(value));
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const idOf = value => {
    const n = Array.isArray(value) ? Number(value[value.length - 1]) : (value && typeof value === 'object' ? Number(value.id) : Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const PT = () => global.CoreProjectType;
  const nameOf = row => (global.CoreUtils && global.CoreUtils.projectName ? global.CoreUtils.projectName(row) : '') || text(row && row.Acronyme) || text(row && row.Projet) || `Projet #${row && row.id}`;

  // 'reattribution' | 'prolongation' | 'arret' | '' : ce que dit le Type de la ligne (graphie et casse tolérées).
  function kindOf(row) {
    const type = PT() ? PT().fold(row && row.Type_projet) : text(row && row.Type_projet).toLowerCase();
    if (/^reattrib/.test(type)) return 'reattribution';
    if (/^prolong/.test(type)) return 'prolongation';
    if (PT() ? PT().isStop(row && row.Type_projet) : /^arr[eê]t/.test(type)) return 'arret';
    return '';
  }

  // Une date Grist (secondes depuis 1970, minuit UTC) ou déjà « AAAA-MM-JJ » → « AAAA-MM-JJ » ; vide sinon.
  function isoDate(value) {
    if (value == null || value === '' || value === 0 || value === '0') return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const date = new Date(Number(value) * 1000);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }
  // « AAAA-MM-JJ » → « jj/mm/aaaa » (vide reste vide).
  function frDate(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(iso));
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  }

  // Le budget saisi dans la fiche : toutes les OPE, toutes les masses, toutes les années du programme (2022 à 2030).
  function rowBudget(row) {
    const opes = global.CoreOpes;
    if (!opes || !row) return 0;
    return (opes.PROGRAM_YEARS || opes.YEARS).reduce((sum, year) => sum + num(opes.yearAmount(row, year)), 0);
  }

  // La décision d'une ligne : { number, date } (chaînes, vides sans valeur).
  function decisionOf(row, decisions) {
    const linked = idOf(row && row.numero_decision);
    const found = linked ? (Array.isArray(decisions) ? decisions : []).find(item => Number(item.id) === linked) : null;
    return {
      number: text(found && found.Decisions_associes).trim() || text(row && row.prolongation_numeroDecisionInitial).trim(),
      date: isoDate(row && row.Instance_ratache_date) || isoDate(row && row.prolongation_DateCTOInitial)
    };
  }

  /* build({ pool, self, decisions, selfBudget }) :
   *   pool       les lignes de Projets (la ligne ouverte peut y figurer : `self` la remplace)
   *   self       la ligne ouverte telle que la fiche la contient ({ id (absent ou 0 = pas encore créée), Acronyme, Projet, Type_projet, Projet_Parent_le_cas_echeant_, Date_limite_financement, Statut_operationnel_projet, … })
   *   selfBudget le budget affiché dans la fiche (sinon lu sur `self`)
   * Rend { rootId, selfId, isNew, lines, others, parentState, reattribution }
   *   lines : [{ id, row, depth, current, isNew, name, kind, tag, tagKind, tagTitle, status, decision: { number, date }, endFrom, endTo, budget, added }] dans l'ordre d'affichage (le projet initial d'abord)
   *   others : nombre de lignes de la famille autres que le projet initial (le compteur de l'onglet)
   *   parentState : 'ok' | 'none' | 'self' | 'missing' | 'loop' — l'état du lien de la fiche ouverte
   *   reattribution : { count, base, added, total } seulement s'il y a au moins une réattribution ; sinon null */
  function build(options) {
    const o = options || {};
    const self = Object.assign({}, o.self || {});
    const isNew = !(Number(self.id) > 0);
    const selfId = isNew ? NEW_ID : Number(self.id);
    self.id = selfId;
    const pool = (Array.isArray(o.pool) ? o.pool : []).filter(row => row && Number(row.id) > 0 && Number(row.id) !== selfId);
    const all = pool.concat([self]);
    const byId = new Map(all.map(row => [Number(row.id), row]));
    const parentOf = row => { const pid = idOf(row[PARENT]); return pid && pid !== Number(row.id) && byId.has(pid) ? pid : 0; };

    // L'état du lien de la fiche ouverte (pour dire ce qui cloche).
    const wantedParent = idOf(self[PARENT]);
    let parentState = 'ok';
    if (!wantedParent) parentState = 'none';
    else if (wantedParent === selfId) parentState = 'self';
    else if (!byId.has(wantedParent)) parentState = 'missing';

    // Le projet le plus haut de la chaîne ; une chaîne qui boucle s'arrête (la ligne qui reboucle devient la racine).
    const seen = new Set([selfId]);
    let rootId = selfId;
    for (let hops = 0; hops < 12; hops += 1) {
      const up = parentOf(byId.get(rootId));
      if (!up) break;
      if (seen.has(up)) { parentState = rootId === selfId ? 'loop' : parentState; break; }
      seen.add(up); rootId = up;
    }

    const kids = new Map();
    all.forEach(row => { const up = parentOf(row); if (up) { if (!kids.has(up)) kids.set(up, []); kids.get(up).push(row); } });
    const decisions = o.decisions || [];
    const sortKey = row => ({ date: decisionOf(row, decisions).date || '9999', name: nameOf(row), rank: PT() ? PT().sortRank(row) : 0 });
    const ordered = list => list.slice().sort((a, b) => {
      const ka = sortKey(a), kb = sortKey(b);
      return ka.date.localeCompare(kb.date) || ka.name.localeCompare(kb.name, 'fr') || (ka.rank - kb.rank) || (Number(a.id) - Number(b.id));
    });

    const lines = [], visited = new Set();
    const budgetOf = row => (Number(row.id) === selfId && o.selfBudget != null ? num(o.selfBudget) : rowBudget(row));
    const walk = (row, depth) => {
      if (!row || visited.has(Number(row.id)) || depth > MAX_DEPTH) return;
      visited.add(Number(row.id));
      const kind = kindOf(row), here = ordered(kids.get(Number(row.id)) || []);
      const info = PT() ? PT().describe(row, all) : { tag: '', kind: '', title: '' };
      const parentRow = byId.get(parentOf(row));
      const budget = budgetOf(row);
      lines.push({
        id: Number(row.id), row, depth, current: Number(row.id) === selfId, isNew: Number(row.id) === selfId && isNew, name: nameOf(row), kind,
        tag: info.tag || (here.length ? 'Initiale' : ''), tagKind: info.tag ? info.kind : (here.length ? 'initial' : ''), tagTitle: info.title || '',
        status: text(row.Statut_operationnel_projet).trim(), decision: decisionOf(row, decisions),
        // Une prolongation : la fin qu'elle prolonge (celle de son parent), puis la sienne ; les autres lignes ne montrent que la leur.
        endFrom: kind === 'prolongation' && parentRow ? isoDate(parentRow.Date_limite_financement) : '', endTo: isoDate(row.Date_limite_financement),
        budget, added: kind === 'reattribution' && Number(row.id) !== rootId
      });
      here.forEach(kid => walk(kid, depth + 1));
    };
    walk(byId.get(rootId), 0);

    const reattributions = lines.filter(line => line.added);
    const base = lines.length ? lines[0].budget : 0;
    const added = reattributions.reduce((sum, line) => sum + line.budget, 0);
    return {
      rootId, selfId, isNew, lines, others: Math.max(0, lines.length - 1), parentState,
      reattribution: reattributions.length ? { count: reattributions.length, base, added, total: base + added } : null
    };
  }

  global.CoreProjectFamily = { PARENT, NEW_ID, kindOf, isoDate, frDate, rowBudget, decisionOf, build };
}(window));
