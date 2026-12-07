/* Reversement par OPE (demande d'Antoine du 07/12/2026) : « quand il y a une convention de reversement, indiquer en dessous de « Installée chez » le % du montant qui sera
 * reversé chez le partenaire et le ou les partenaires ; avec plusieurs OPE, ne faut-il pas dire qui a quelle OPE ? ».
 *
 * Ce qui était stocké avant : les partenaires de la convention (`Projets.Partenaire_s_convention_reversement`, des Établissements), leurs montants (`Convention_montant_partenaire_1/2`)
 * et leurs signatures ne se reconnaissent que par la POSITION (partenaire 1, partenaire 2), sans lien avec les OPE ; seule `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import)
 * nomme un partenaire sur une ligne.
 *
 * Ce qui est stocké maintenant (aucune table) : une colonne par OPE dans Projets, `Partenaire_s_reversement_OPE` (OPE 1), `_2`, `_3`, `_4` : liste de références vers Établissements,
 * le ou les partenaires de la convention dont le montant est reversé depuis cette OPE. Créées par le widget (avec une Description pour la bulle d'aide), comme les autres colonnes par OPE.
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

  const COLUMN = 'Partenaire_s_reversement_OPE';
  const PARTNER_TABLE = 'Etablissements';
  // Texte de la bulle « ? » (Description de la colonne dans Grist, reprise par HelpTooltip) : à quoi sert la colonne, où la renseigner, comment se calcule le %.
  const HELP = 'Partenaire(s) de la convention de reversement dont le montant est reversé depuis cette OPE. À affecter dans l\'onglet Convention quand le projet a plusieurs OPE ; avec une seule, tous les partenaires en relèvent. Le % reversé se calcule : montant du partenaire ÷ total de l\'OPE (réparti au prorata du Fonctionnement si le partenaire a plusieurs OPE).';

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const text = value => (value == null ? '' : String(value));
  const opes = () => global.CoreOpes;
  const column = rank => COLUMN + (rank > 1 ? `_${rank}` : '');
  const columns = upTo => opes().ranks().filter(rank => rank <= (upTo || opes().MAX)).map(column);

  // Colonne RefList → Etablissements, colonne affichée = Acronyme (règle d'Antoine du 26/11 : jamais de numéros de ligne affichés), créée par le widget.
  // `describe(colId)` (facultatif) : la Description que l'OPE 1 a dans Grist, reprise pour les OPE 2 à 4 (Antoine peut la réécrire dans Grist) ; à défaut, la bulle de ce module.
  const columnDefinition = (rank, describe) => ({ id: column(rank), isFormula: false, type: `RefList:${PARTNER_TABLE}`, display: { column: 'Acronyme' }, description: (describe && text(describe(column(1)))) || HELP });
  // Colonnes des OPE 1 à `upTo` que `existing` (Set de colId connus) n'a pas encore.
  const missingColumns = (existing, upTo, describe) => opes().ranks().filter(rank => rank <= (upTo || opes().MAX) && !(existing || new Set()).has(column(rank))).map(rank => columnDefinition(rank, describe));

  // Partenaires affectés à l'OPE `rank` d'une ligne de Projets (identifiants d'Établissements).
  const read = (project, rank) => opes().refIds((project || {})[column(rank)]);

  const isOn = project => { const value = (project || {}).Convention_de_reversement; return value === true || value === 1 || /^(true|oui|1)$/i.test(text(value)); };

  // Partenaires de la convention et leurs montants, dans l'ordre de la liste (partenaire 1 = premier, comme `Convention_montant_partenaire_1` et la signature) : [{ id, amount }].
  function partnersOf(project) {
    const ids = opes().refIds((project || {}).Partenaire_s_convention_reversement);
    return ids.map((id, index) => ({ id, amount: index < 2 ? num((project || {})[`Convention_montant_partenaire_${index + 1}`]) : 0 }));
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

  // L'état du projet tel que Grist le garde : les OPE qui existent (CoreOpes.count), leur total, leur Fonctionnement, leurs partenaires affectés. Rien (null) sans convention.
  function forProject(project) {
    if (!project || !isOn(project)) return null;
    const O = opes();
    const list = O.ranks().filter(rank => rank <= O.count(project)).map(rank => {
      const ope = O.read(project, rank);
      return { rank, total: O.total(ope), fonct: ope.amounts.F.reduce((sum, value) => sum + value, 0), partnerIds: read(project, rank), ligneIds: ope.ligneIds };
    });
    return Object.assign(compute(list, partnersOf(project)), { opes: list });
  }

  // « 80 % », « < 1 % », « — » : le % d'une OPE, arrondi à l'unité (espace insécable avant le signe).
  function formatPercent(percent) {
    if (percent == null || !Number.isFinite(percent)) return '—';
    const value = percent * 100;
    return `${value > 0 && value < 1 ? '< 1' : Math.round(value)} %`;
  }

  // ---- Lecture pour les autres pages ---------------------------------------------------------------------------------------------------------------------------------------
  const tableOf = (tables, name) => (tables && tables[name]) || (global.CoreState && typeof global.CoreState.getTable === 'function' ? global.CoreState.getTable(name) : null) || [];
  const labelOf = (row, keys) => { for (const key of keys) { if (text(row && row[key]).trim()) return text(row[key]).trim(); } return ''; };

  // Les établissements (ou, à défaut, la structure) vers lesquels la ligne OPE est reversée : [{ id, table, name, source, percent? }], [] quand rien ne le dit.
  //  1. source « affecte » : l'affectation faite dans la modale projet (colonnes par OPE de Projets), pour les projets qui portent la ligne et ont une convention ;
  //  2. source « convention » : un projet à une seule OPE ; tous les partenaires de sa convention en relèvent ;
  //  3. à défaut, source « reverse_a » : `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import UB Invest).
  // `percent` (part du total de l'OPE reversée à cet établissement) n'est donné que pour 1 ou 2 et quand un seul projet porte la ligne.
  // `ligne` : un identifiant de Lignes_OPE ou la ligne ; `tables` (facultatif) : { Projets, Lignes_OPE, Etablissements, Structures } à lire à la place de l'état du widget.
  function targetsOf(ligne, tables) {
    const id = Number(ligne && typeof ligne === 'object' ? ligne.id : ligne);
    if (!Number.isFinite(id) || id <= 0) return [];
    const line = (ligne && typeof ligne === 'object' && Object.prototype.hasOwnProperty.call(ligne, 'N_OPE')) ? ligne : tableOf(tables, 'Lignes_OPE').find(row => Number(row.id) === id);
    const etabs = new Map(tableOf(tables, PARTNER_TABLE).map(row => [Number(row.id), row]));
    const found = new Map();
    const carriers = tableOf(tables, 'Projets').map(project => ({ project, state: forProject(project) })).filter(item => item.state && item.state.opes.some(ope => ope.ligneIds.includes(id)));
    carriers.forEach(({ project, state }) => {
      state.opes.filter(ope => ope.ligneIds.includes(id)).forEach(ope => {
        const row = state.rows.find(candidate => candidate.rank === ope.rank);
        row.items.forEach(item => {
          const record = found.get(item.id) || { id: item.id, table: PARTNER_TABLE, name: labelOf(etabs.get(item.id), ['Acronyme', 'Nom_complet']) || `#${item.id}`, source: state.single ? 'convention' : 'affecte', amount: 0 };
          record.amount += item.amount; record.total = row.total; found.set(item.id, record);
        });
      });
    });
    if (found.size) {
      return Array.from(found.values()).map(record => {
        const out = { id: record.id, table: record.table, name: record.name, source: record.source };
        if (carriers.length === 1 && record.total > 0) out.percent = record.amount / record.total;
        return out;
      });
    }
    const reverse = line && opes().refIds(line.Reverse_a)[0];
    if (reverse) {
      const structure = tableOf(tables, 'Structures').find(row => Number(row.id) === reverse);
      return [{ id: reverse, table: 'Structures', name: labelOf(structure, ['Acronyme', 'Nom_Complet']) || `#${reverse}`, source: 'reverse_a' }];
    }
    return [];
  }

  global.OpeReversement = { COLUMN, PARTNER_TABLE, HELP, column, columns, columnDefinition, missingColumns, read, isOn, partnersOf, compute, forProject, formatPercent, targetsOf };
}(window));
