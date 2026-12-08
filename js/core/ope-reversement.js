/* Reversement par OPE (demande d'Antoine du 07/12/2026) : « quand il y a une convention de reversement, indiquer en dessous de « Installée chez » le % du montant qui sera
 * reversé chez le partenaire et le ou les partenaires ; avec plusieurs OPE, dire qui a quelle OPE » ; puis (14h) « c'est la table des OPE qu'il faut : une colonne reversé à, et
 * plusieurs colonnes si plusieurs cas » ; « un projet de reversement au-dessus de 20 000 € a plusieurs tranches de versement : des colonnes pour ça aussi dans la table OPE ».
 *
 * Ce qui était stocké avant : les partenaires de la convention (`Projets.Partenaire_s_convention_reversement`, des Établissements), leurs montants (`Convention_montant_partenaire_1/2`)
 * et leurs signatures ne se reconnaissent que par la POSITION (partenaire 1, partenaire 2), sans lien avec les OPE ; seule `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import UB
 * Invest, lue par la page OPE, l'import et la fenêtre d'une ligne) nomme un destinataire sur une ligne. `Reverse_a` n'est PAS touchée : l'import continue de l'écrire.
 *
 * Ce qui est stocké maintenant, sur la LIGNE OPE (`Lignes_OPE`, aucune table nouvelle), des colonnes créées par le widget (avec Description pour la bulle d'aide) :
 *  - `Reverse_a_partenaire` et `Reverse_a_partenaire_2` : l'Établissement (Ref → Etablissements, affiché par son Acronyme) à qui l'OPE est reversée, un par colonne (deux au plus,
 *    comme les deux montants de la convention) ; c'est toujours un partenaire de la convention du projet (`Projets.Partenaire_s_convention_reversement`) ;
 *  - `Reversement_tranche_1_montant` / `_date`, `Reversement_tranche_2_montant` / `_date` : les tranches de versement de ce que l'OPE reverse. Au-delà de 20 000 € (montant de la
 *    convention) le versement se fait en deux fois, 70 % puis 30 % (règle déjà dite par la modale) ; en dessous, une tranche unique. Le montant est PROPOSÉ par cette règle et
 *    n'est stocké que s'il a été corrigé ou si une date de versement est saisie ; la date est celle où la tranche a été versée (vide = à verser).
 * Ces colonnes sont à part des montants de l'import UB Invest (`Montant_attribue`, `Attribue_*`, `Consomme_AE`, `totalCPConsomme`…), que seul l'import écrit.
 * Une OPE = un partenaire par défaut ; « une OPE, deux partenaires » = les deux colonnes remplies ; « un partenaire, deux OPE » = le même Établissement sur deux lignes.
 * Le % n'est jamais saisi ni stocké : il se calcule (montant du partenaire ÷ total de l'OPE).
 *
 * Règles de calcul (compute) :
 *  - une seule OPE : tous les partenaires de la convention en relèvent (rien à affecter) ;
 *  - plusieurs OPE : un partenaire relève des OPE où il est affecté ; sans affectation il n'est compté nulle part (« à affecter ») ;
 *  - un partenaire affecté à plusieurs OPE voit son montant réparti au prorata du Fonctionnement de ces OPE (à parts égales si ce Fonctionnement est nul), c'est le « ≈ » du bandeau ;
 *  - le % d'une OPE = ce qui en est reversé ÷ le total de l'OPE (toutes natures, toutes années) ; vide quand l'OPE n'a pas de montant.
 * Ce module ne fait que nommer, lire et calculer (aucun accès à Grist) ; `targetsOf` est la seule lecture que les autres pages (page OPE…) appellent pour connaître les établissements
 * d'un reversement : elles ne connaissent pas le stockage.
 */
(function (global) {
  'use strict';

  const PARTNER_TABLE = 'Etablissements';
  const LINE_TABLE = 'Lignes_OPE';
  // Une colonne par partenaire d'une OPE : deux au plus, comme les montants de la convention (partenaire 1 et partenaire 2).
  const PARTNER_COLUMNS = ['Reverse_a_partenaire', 'Reverse_a_partenaire_2'];
  const AMOUNT_COLUMNS = ['Reversement_tranche_1_montant', 'Reversement_tranche_2_montant'];
  const DATE_COLUMNS = ['Reversement_tranche_1_date', 'Reversement_tranche_2_date'];
  const COLUMNS = PARTNER_COLUMNS.concat(AMOUNT_COLUMNS, DATE_COLUMNS);
  const MAX_PARTNERS = PARTNER_COLUMNS.length;
  // Convention de plus de 20 000 € : versement en deux fois, 70 % puis 30 % ; au plus 20 000 € : en une fois.
  const THRESHOLD = 20000;
  const SHARES = [0.7, 0.3];

  // Textes des bulles « ? » (Description des colonnes dans Grist, reprise par HelpTooltip) : à quoi sert la colonne, où la renseigner, comment se calcule le %.
  const HELP = 'Établissement partenaire de la convention de reversement à qui cette OPE est reversée (deux au plus par OPE). Par défaut une OPE = un partenaire : le partenaire 1 reçoit l\'OPE 1. À régler dans l\'onglet Convention de la fiche projet, enregistré sur cette ligne. Le % reversé se calcule : montant du partenaire ÷ total de l\'OPE (réparti au prorata du Fonctionnement si le partenaire a plusieurs OPE).';
  const HELP_TRANCHES = 'Tranche de versement du reversement. Au-delà de 20 000 € la convention est versée en deux fois : 70 % puis 30 %. Le montant est proposé par cette règle et n\'est enregistré que s\'il est corrigé ou si la date de versement est saisie ; la date se remplit quand le versement est fait (vide = à verser).';

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const text = value => (value == null ? '' : String(value));
  const opes = () => global.CoreOpes;

  // Colonnes à créer dans Lignes_OPE : références vers Établissements (colonne affichée = Acronyme, règle d'Antoine du 26/11 : jamais de numéros de ligne affichés), montants, dates.
  // `describe(colId)` (facultatif) : la Description que Grist garde déjà pour la colonne (Antoine peut la réécrire dans Grist) ; à défaut, la bulle de ce module.
  function columnDefinitions(describe) {
    const described = (id, fallback) => (describe && text(describe(id))) || fallback;
    return PARTNER_COLUMNS.map(id => ({ id, isFormula: false, type: `Ref:${PARTNER_TABLE}`, display: { column: 'Acronyme' }, description: described(id, HELP) }))
      .concat(AMOUNT_COLUMNS.map(id => ({ id, isFormula: false, type: 'Numeric', description: described(id, HELP_TRANCHES) })))
      .concat(DATE_COLUMNS.map(id => ({ id, isFormula: false, type: 'Date', description: described(id, HELP_TRANCHES) })));
  }
  // Colonnes que `existing` (Set de colId connus de Lignes_OPE) n'a pas encore. `only` (facultatif) : ne considérer que ces colId.
  const missingColumns = (existing, describe, only) => columnDefinitions(describe).filter(def => (!only || only.includes(def.id)) && !(existing || new Set()).has(def.id));

  // ---- Lecture d'une ligne OPE ---------------------------------------------------------------------------------------------------------------------------------------------
  // Établissements à qui la ligne est reversée (identifiants, dans l'ordre des colonnes, sans doublon, sans vide).
  function read(line) {
    const ids = [];
    PARTNER_COLUMNS.forEach(column => opes().refIds((line || {})[column]).forEach(id => { if (!ids.includes(id)) ids.push(id); }));
    return ids;
  }
  // Les colonnes de partenaires à écrire pour `ids` (deux au plus) : Ref = identifiant, 0 = vide. Toujours les deux colonnes : celle qui n'est plus utilisée est vidée.
  function partnerValues(ids) {
    const list = (ids || []).filter((id, index, all) => all.indexOf(id) === index).slice(0, MAX_PARTNERS);
    const values = {};
    PARTNER_COLUMNS.forEach((column, index) => { values[column] = list[index] || 0; });
    return values;
  }
  // Date Grist (secondes epoch, minuit UTC) → 'AAAA-MM-JJ' ; '' quand la colonne est vide.
  function isoOfGrist(value) {
    const seconds = Number(value);
    if (value == null || value === '' || !Number.isFinite(seconds) || seconds === 0) return '';
    return new Date(seconds * 1000).toISOString().slice(0, 10);
  }
  // Tranches stockées sur la ligne : [{ amount: nombre | null (non stocké → la règle propose), date: 'AAAA-MM-JJ' | '' }] (toujours deux entrées).
  function readTranches(line) {
    return AMOUNT_COLUMNS.map((column, index) => {
      const raw = (line || {})[column];
      const amount = raw == null || raw === '' ? null : (Number.isFinite(Number(raw)) ? Number(raw) : null);
      return { amount, date: isoOfGrist((line || {})[DATE_COLUMNS[index]]) };
    });
  }
  // Les colonnes de tranches à écrire pour `tranches` ([{ amount, date }], `rules` = montants que la règle propose, mêmes rangs) : le montant n'est gardé que s'il diffère de la règle
  // ou si une date de versement est saisie (c'est alors le montant versé), sinon la colonne est vidée (null). `dateToGrist(iso)` : secondes epoch (null si vide).
  function trancheValues(tranches, rules, dateToGrist) {
    const values = {};
    AMOUNT_COLUMNS.forEach((column, index) => {
      const tranche = (tranches || [])[index] || { amount: null, date: '' };
      const rule = num((rules || [])[index]);
      const amount = tranche.amount != null ? num(tranche.amount) : rule;
      const edited = tranche.amount != null && Math.abs(amount - rule) > 0.5;
      values[column] = (edited || tranche.date) ? Math.round(amount * 100) / 100 : null;
      values[DATE_COLUMNS[index]] = tranche.date ? (dateToGrist ? dateToGrist(tranche.date) : tranche.date) : null;
    });
    return values;
  }

  // ---- Tranches de versement ------------------------------------------------------------------------------------------------------------------------------------------------
  // Parts de la règle pour une convention de `conventionTotal` € : [0.7, 0.3] au-delà de 20 000 €, [1] sinon.
  const sharesFor = conventionTotal => (num(conventionTotal) > THRESHOLD ? SHARES.slice() : [1]);
  // Les tranches d'une OPE qui reverse `reversed` € : une ligne par part de la règle (et une de plus si la ligne en garde une que la règle ne prévoit plus), avec
  // { index, share, rule (montant proposé), amount (montant retenu), modified (corrigé, différent de la règle), date, paid }.
  function tranches(reversed, conventionTotal, stored) {
    const shares = sharesFor(conventionTotal);
    const kept = stored || [];
    let count = shares.length;
    kept.forEach((tranche, index) => { if (index >= count && tranche && (tranche.amount != null || tranche.date)) count = index + 1; });
    const list = [];
    for (let index = 0; index < count; index += 1) {
      const share = shares[index] || 0, tranche = kept[index] || { amount: null, date: '' };
      const rule = num(reversed) * share;
      const amount = tranche.amount != null ? num(tranche.amount) : rule;
      list.push({ index, share, rule, amount, modified: tranche.amount != null && Math.abs(amount - rule) > 0.5, date: tranche.date || '', paid: !!tranche.date });
    }
    return list;
  }
  // Les tranches couvrent-elles ce que l'OPE reverse ? (à 1 € près, les arrondis de la répartition au prorata)
  const tranchesGap = (list, reversed) => (list || []).reduce((sum, tranche) => sum + tranche.amount, 0) - num(reversed);
  const tranchesMatch = (list, reversed) => Math.abs(tranchesGap(list, reversed)) <= 1;

  // ---- Calcul ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const column = rank => PARTNER_COLUMNS[Math.max(0, Math.min(MAX_PARTNERS, Number(rank) || 1) - 1)];

  const isOn = project => { const value = (project || {}).Convention_de_reversement; return value === true || value === 1 || /^(true|oui|1)$/i.test(text(value)); };

  // Partenaires de la convention et leurs montants, dans l'ordre de la liste (partenaire 1 = premier, comme `Convention_montant_partenaire_1` et la signature) : [{ id, amount }].
  // Deux au plus : la convention ne porte que deux montants, et une OPE que deux colonnes de partenaires.
  function partnersOf(project) {
    const ids = opes().refIds((project || {}).Partenaire_s_convention_reversement).slice(0, MAX_PARTNERS);
    return ids.map((id, index) => ({ id, amount: num((project || {})[`Convention_montant_partenaire_${index + 1}`]) }));
  }
  // Montant de la convention (somme des partenaires) : sert à la règle des tranches.
  const conventionTotal = project => partnersOf(project).reduce((sum, partner) => sum + partner.amount, 0);

  // Affectation proposée quand rien n'est enregistré : une OPE = un partenaire, le partenaire i reçoit l'OPE i. Seulement avec autant de partenaires que d'OPE (au moins deux) ;
  // sinon [] (rien à proposer, l'utilisateur affecte). `ranks` : les rangs des OPE dans l'ordre, `partnerIds` : les partenaires dans l'ordre de la convention.
  function proposal(ranks, partnerIds) {
    const list = (ranks || []).slice(), ids = (partnerIds || []).slice(0, MAX_PARTNERS);
    if (list.length < 2 || ids.length !== list.length) return [];
    return list.map((rank, index) => ({ rank, partnerIds: [ids[index]] }));
  }

  // opesIn : [{ rank, total, fonct, partnerIds }] (le total et le Fonctionnement de l'OPE, les partenaires affectés) ; partners : [{ id, amount }].
  // Rend { single, rows: [{ rank, total, items: [{ id, amount, shared }], amount, percent }], unassigned: [id] } (une ligne par OPE, dans l'ordre reçu).
  function compute(opesIn, partners) {
    const list = opesIn || [];
    const single = list.length === 1;
    const rows = list.map(ope => ({ rank: ope.rank, total: num(ope.total), items: [], amount: 0, percent: null }));
    const unassigned = [];
    (partners || []).forEach(partner => {
      const at = single ? rows : rows.filter((row, i) => (list[i].partnerIds || []).includes(partner.id));
      if (!at.length) { unassigned.push(partner.id); return; }
      const fonct = row => num(list[rows.indexOf(row)].fonct);
      const weight = at.reduce((sum, row) => sum + fonct(row), 0);
      at.forEach(row => {
        const share = weight > 0 ? fonct(row) / weight : 1 / at.length;
        const amount = num(partner.amount) * share;
        row.items.push({ id: partner.id, amount, shared: at.length > 1 });
        row.amount += amount;
      });
    });
    rows.forEach(row => { row.percent = row.total > 0 ? row.amount / row.total : null; });
    return { single, rows, unassigned };
  }

  const tableOf = (tables, name) => (tables && tables[name]) || (global.CoreState && typeof global.CoreState.getTable === 'function' ? global.CoreState.getTable(name) : null) || [];
  const labelOf = (row, keys) => { for (const key of keys) { if (text(row && row[key]).trim()) return text(row[key]).trim(); } return ''; };

  // L'état du projet tel que Grist le garde : les OPE qui existent (CoreOpes.count), leur total, leur Fonctionnement, les partenaires inscrits sur leur(s) ligne(s). Rien (null) sans convention.
  // `tables` (facultatif) : { Lignes_OPE } à lire à la place de l'état du widget.
  function forProject(project, tables) {
    if (!project || !isOn(project)) return null;
    const O = opes(), lines = tableOf(tables, LINE_TABLE);
    const list = O.ranks().filter(rank => rank <= O.count(project)).map(rank => {
      const ope = O.read(project, rank);
      const partnerIds = [];
      ope.ligneIds.forEach(id => read(lines.find(row => Number(row.id) === Number(id))).forEach(partner => { if (!partnerIds.includes(partner)) partnerIds.push(partner); }));
      return { rank, total: O.total(ope), fonct: ope.amounts.F.reduce((sum, value) => sum + value, 0), partnerIds, ligneIds: ope.ligneIds };
    });
    return Object.assign(compute(list, partnersOf(project)), { opes: list });
  }

  // « 80 % », « < 1 % », « — » : le % d'une OPE, arrondi à l'unité (espace insécable avant le signe).
  function formatPercent(percent) {
    if (percent == null || !Number.isFinite(percent)) return '—';
    const value = percent * 100;
    return `${value > 0 && value < 1 ? '< 1' : Math.round(value)} %`;
  }

  // ---- Lecture pour les autres pages ---------------------------------------------------------------------------------------------------------------------------------------
  // Les projets (avec leur état de reversement) qui portent la ligne OPE `id`. Condition NÉCESSAIRE d'abord (une des colonnes Ligne_OPE[_2-4] du projet nomme la ligne) : forProject, qui relit
  // chaque OPE du projet et cherche chaque ligne, ne tourne que pour les projets qui la portent (sinon 300 projets × chaque ligne de la page OPE = des dizaines de milliers de calculs,
  // ≈ 140 ms). Le test exact reste celui d'avant ; tests/suite-ope-reversement.js vérifie que ce tri ne perd aucun porteur.
  function carriersOf(id, tables) {
    const O = opes(), ligneColumns = O.ranks().map(rank => O.ligneColumn(rank));
    const mayCarry = project => ligneColumns.some(column => { const value = project[column]; return value === id || (Array.isArray(value) ? value.some(item => Number(item) === id || (item && typeof item === 'object' && Number(item.id ?? item.rowId) === id)) : (value && typeof value === 'object' && Number(value.id ?? value.rowId) === id)); });
    return tableOf(tables, 'Projets').filter(project => project && mayCarry(project)).map(project => ({ project, state: forProject(project, tables) })).filter(item => item.state && item.state.opes.some(ope => ope.ligneIds.includes(id)));
  }

  // Les établissements (ou, à défaut, la structure) vers lesquels la ligne OPE est reversée : [{ id, table, name, source, percent? }], [] quand la ligne ne le dit pas.
  // La réponse vient de LA LIGNE seule (Antoine, 08/12/2026 : « faut aller chercher sur la table OPE, pas Projet ici ») : jamais des partenaires de la convention du projet, qui sont ceux de
  // TOUTES ses OPE (un projet à deux OPE et deux partenaires affichait « BSA, Sciences Po » sur chacune). Une ligne sans partenaire inscrit n'a pas de destinataire : la page le dit
  // (« Partenaire non affecté ») et propose l'affectation, elle ne devine pas.
  //  1. source « affecte » : les Établissements inscrits sur la ligne elle-même (`Reverse_a_partenaire`, `_2`), posés depuis la modale projet ;
  //  2. à défaut, source « reverse_a » : `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import UB Invest, aussi une colonne de la ligne).
  // `percent` (part du total de l'OPE reversée à cet établissement) n'est donné que pour 1 et quand un seul projet porte la ligne.
  // `ligne` : un identifiant de Lignes_OPE ou la ligne ; `tables` (facultatif) : { Projets, Lignes_OPE, Etablissements, Structures } à lire à la place de l'état du widget.
  function targetsOf(ligne, tables) {
    const id = Number(ligne && typeof ligne === 'object' ? ligne.id : ligne);
    if (!Number.isFinite(id) || id <= 0) return [];
    const line = (ligne && typeof ligne === 'object' && Object.prototype.hasOwnProperty.call(ligne, 'N_OPE')) ? ligne : tableOf(tables, LINE_TABLE).find(row => Number(row.id) === id);
    const etabs = new Map(tableOf(tables, PARTNER_TABLE).map(row => [Number(row.id), row]));
    const nameOf = partner => labelOf(etabs.get(partner), ['Acronyme', 'Nom_complet']) || `#${partner}`;
    // Les porteurs ne servent qu'au % d'un partenaire inscrit : une ligne sans partenaire ne les cherche pas.
    let carriers = null;
    // La part de l'OPE reversée à `partner` (montant et total), seulement quand un seul projet porte la ligne.
    const shareOf = partner => {
      if (!carriers) carriers = carriersOf(id, tables);
      if (carriers.length !== 1) return null;
      let amount = 0, total = 0, found = false;
      carriers[0].state.opes.filter(ope => ope.ligneIds.includes(id)).forEach(ope => {
        const row = carriers[0].state.rows.find(candidate => candidate.rank === ope.rank), item = row && row.items.find(candidate => candidate.id === partner);
        if (item) { found = true; amount += item.amount; total = row.total; }
      });
      return found && total > 0 ? amount / total : null;
    };
    const stored = read(line);
    if (stored.length) {
      return stored.map(partner => { const percent = shareOf(partner), out = { id: partner, table: PARTNER_TABLE, name: nameOf(partner), source: 'affecte' }; if (percent != null) out.percent = percent; return out; });
    }
    const reverse = line && opes().refIds(line.Reverse_a)[0];
    if (reverse) {
      const structure = tableOf(tables, 'Structures').find(row => Number(row.id) === reverse);
      return [{ id: reverse, table: 'Structures', name: labelOf(structure, ['Acronyme', 'Nom_Complet']) || `#${reverse}`, source: 'reverse_a' }];
    }
    return [];
  }

  global.OpeReversement = {
    PARTNER_TABLE, LINE_TABLE, PARTNER_COLUMNS, AMOUNT_COLUMNS, DATE_COLUMNS, COLUMNS, MAX_PARTNERS, THRESHOLD, SHARES, HELP, HELP_TRANCHES,
    column, columnDefinitions, missingColumns, read, partnerValues, readTranches, trancheValues, sharesFor, tranches, tranchesGap, tranchesMatch,
    isOn, partnersOf, conventionTotal, proposal, compute, forProject, formatPercent, carriersOf, targetsOf
  };
}(window));
