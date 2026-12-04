/**
 * Contrôle de gestion — règles de calcul (pures : aucun accès au DOM ni à Grist, testées dans tests/suite-controle-gestion.js).
 *
 * Demande d'Antoine (04/12/2026) : « une page dédiée, un vrai dashboard dédié au contrôle de gestion », puis « quels sont les cas que l'on veut identifier ? ».
 * Huit cas, trois familles, une ligne par N° OPE (un N° OPE = une ligne de `Lignes_OPE`) :
 *   A · l'attribué se rejoint-il ? (seul chiffre à deux sources : le saisi des projets et l'OPE)
 *     1 Projets ≠ OPE · 2 Hors suivi (ligne OPE sans projet, ou projet sans ligne OPE) · 3 Années ≠ total
 *   B · les chiffres de consommation tiennent-ils ? (l'OPE seule : rien à comparer dans Projets)
 *     4 Consommé sans attribué · 5 CP > AE · 6 Positionné ≠ attribué (retrouvé, à confirmer) · 7 Consommé ≠ détail des dépenses
 *   C · le total affiché est-il complet ? (8 : du total de la table `Lignes_OPE` au total affiché, une lecture et non une erreur)
 *
 * Sources : `Projets` (saisi, `typed` des OPE du jeu de données), `Lignes_OPE` (import UB Invest : `Montant_attribue`, `Attribue_2022…2026`, `Consomme_AE`,
 * `totalCPConsomme`, `Disponible_AE/CP`), `Depenses_OPE` (détail des dépenses). Le POSITIONNÉ n'est pas une colonne de l'export, mais il se retrouve exactement : le script d'export
 * (`resumer_ope`, dépôt script-export-ubinvest) lit `GET /api/gfc/opedata/<N° OPE>` (une ligne par exercice : `positionneAe`, `positionneCp`, `consommeAe`, `consommeCp`) et écrit
 * `Consommé = Σ consomme…` et `Disponible = Σ positionne… − Σ consomme…` (AE et CP séparément, tous exercices) : consommé + disponible = Σ positionne…, sans approximation.
 * Reste à confirmer avec l'écran d'UB Invest que le champ `positionneAe` est bien le « positionné » qu'on y lit. L'AE et le CP sont deux champs distincts : leurs positionnés peuvent
 * différer sans que rien soit faux ; seul l'AE se compare à l'attribué (`Montant_attribue` = attribué AE). Pas de « positionné − engagé » : il vaut le disponible, par construction.
 *
 * Financeur (puces du Dashboard, 04/12/2026 : « par défaut que InnovationS, possible que Idex, ou les deux ») : le bailleur de l'OPE (`Lignes_OPE.Bailleur`, comme au Dashboard).
 * Lecture seule : rien n'est écrit.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const TOLERANCE = 1; // euro
  const PROJECT_YEARS = [2023, 2024, 2025, 2026]; // années présentes des deux côtés (Attribue_2022 n'a pas d'équivalent dans Projets)
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const sum = list => list.reduce((total, value) => total + value, 0);
  const near = (a, b) => Math.abs(a - b) <= TOLERANCE;

  // `tone` : bad (orange foncé), warn (orange), info (gris : retrouvé, à confirmer).
  const CASES = [
    { n: 1, family: 'A', label: 'Projets ≠ OPE', tone: 'warn', help: 'L\'attribué saisi dans les projets qui portent l\'OPE ne fait pas l\'attribué de la ligne OPE (somme des lignes de l\'export UB Invest).' },
    { n: 2, family: 'A', label: 'Hors suivi', tone: 'bad', help: 'Une ligne OPE sans projet rattaché, ou un projet avec un montant saisi mais sans ligne OPE : le montant n\'est comparable à rien.' },
    { n: 3, family: 'A', label: 'Années ≠ total', tone: 'warn', help: 'Les colonnes Attribué 2022 à 2026 de la ligne OPE ne font pas son montant attribué.' },
    { n: 4, family: 'B', label: 'Consommé sans attribué', tone: 'bad', help: 'Engagé (AE) ou payé (CP) au-dessus de 0 pour un attribué de l\'OPE à 0.' },
    { n: 5, family: 'B', label: 'CP > AE', tone: 'warn', help: 'Le payé (CP) dépasse l\'engagé (AE) : normalement impossible.' },
    { n: 6, family: 'B', label: 'Positionné ≠ attribué', tone: 'info', help: 'Le positionné AE d\'UB Invest (champ positionneAe de l\'API, retrouvé : engagé + disponible AE) diffère de l\'attribué (décisions acceptées). À confirmer avec l\'écran d\'UB Invest.' },
    { n: 7, family: 'B', label: 'Consommé ≠ détail', tone: 'warn', help: 'Le consommé de la ligne OPE ne correspond pas à la somme du détail des dépenses (Depenses_OPE, tous exercices), ou aucun détail n\'a été importé.' }
  ];
  const CASE_BY_N = new Map(CASES.map(item => [item.n, item]));

  // Détail des dépenses par N° OPE, tous exercices (même règle que l'écart du Dashboard).
  function detailByKey(depenses) {
    const out = new Map();
    (depenses || []).forEach(row => {
      const key = L.opeKey(row.Code_operation);
      if (!key) return;
      const item = out.get(key) || { ae: 0, cp: 0 };
      item.ae += num(row.AE_consomme); item.cp += num(row.CP_consomme);
      out.set(key, item);
    });
    return out;
  }

  // Les cas d'une unité (numéros). `ctx` : { withAE, hasDetailTable }.
  function casesOf(unit, ctx) {
    const found = [];
    const hasProject = unit.attP !== null, hasLine = unit.attO !== null;
    if (hasProject && hasLine && !near(unit.attO, unit.attP)) found.push(1);
    if (!hasProject || !hasLine) found.push(2);
    if (hasLine && unit.hasYears && !near(unit.attO, sum(Object.values(unit.yearsO)))) found.push(3);
    if (hasLine && unit.attO <= 0 && (unit.ae > 0 || unit.cp > 0)) found.push(4);
    if (hasLine && ctx.withAE && unit.cp > unit.ae + TOLERANCE) found.push(5);
    if (hasLine && unit.hasDispo && unit.hasConso && unit.attO > 0 && !near(unit.posAE, unit.attO)) found.push(6);
    if (hasLine && ctx.hasDetailTable && (unit.ae > TOLERANCE || unit.cp > TOLERANCE)) {
      const d = unit.detail;
      if (!d.any || Math.abs(unit.cp - d.cp) > TOLERANCE || (ctx.withAE && Math.abs(unit.ae - d.ae) > TOLERANCE)) found.push(7);
    }
    return found;
  }

  // input : { dataset (DashboardLogic.buildDataset), lignes (Lignes_OPE), grands (Grands_Programmes), depenses (Depenses_OPE), financeurs (DashboardLogic.financeurSplit), bailleur: { innovations, idex } }
  function compute(input) {
    const { dataset, lignes = [], grands = [], depenses = [], financeurs = null, bailleur = {} } = input || {};
    const blank = { available: false, units: [], counts: {}, totals: null, bar: null, outOfScope: { count: 0, amount: 0 }, hasDetail: false, scope: { innovations: true, idex: false } };
    if (!dataset || !dataset.hasOpeAmounts || !L) return blank;
    const includeIdx = !!bailleur.idex, includeInn = bailleur.innovations !== false || !includeIdx;
    const withAE = !!dataset.withAE;
    const rows = L.withBailleurNames(lignes, grands);

    // 1. Une ligne par N° OPE : la première ; le reste (sans N° OPE, ou en double) n'est pas listé mais compte dans la lecture du total (cas 8).
    const infoByKey = new Map(), rowByKey = new Map();
    let tableTotal = 0, unlinked = 0;
    rows.forEach(row => {
      const info = L.lineInfo(row);
      tableTotal += info.attAE;
      if (!info.key || infoByKey.has(info.key)) { unlinked += info.attAE; return; }
      infoByKey.set(info.key, info); rowByKey.set(info.key, row);
    });

    // 2. Unités : un N° OPE = une unité ; les lignes OPE d'un même rang de projet sont comparées ensemble (« multi »), comme dans l'onglet Écarts.
    const entries = [];
    dataset.projects.forEach(project => project.opes.forEach(entry => {
      const keys = Array.from(new Set(entry.lines.map(line => line.key).filter(key => key && infoByKey.has(key))));
      entries.push({ project, entry, keys });
    }));
    const units = [], unitOfKey = new Map();
    const newUnit = (keys, id) => ({ id, keys, shares: new Map(), yearsP: {}, noLine: false, entryBailleur: '' });
    const claim = keys => {
      const held = keys.map(key => unitOfKey.get(key)).find(Boolean);
      if (held) return held;
      const unit = newUnit(keys, keys.join('+'));
      keys.forEach(key => unitOfKey.set(key, unit));
      units.push(unit);
      return unit;
    };
    entries.filter(item => item.keys.length > 1).forEach(item => claim(item.keys.slice().sort()));
    entries.forEach(({ project, entry, keys }) => {
      let unit;
      if (keys.length) unit = claim(keys.length > 1 ? keys.slice().sort() : keys);
      else if (!entry.lines.length && num(entry.typed.budget) > 0) { // projet avec un montant saisi mais sans ligne OPE reliée
        unit = newUnit([], `projet-${project.id}-${entry.rank}`); unit.noLine = true; units.push(unit);
      } else return;
      if (!unit.entryBailleur) unit.entryBailleur = entry.bailleur || '';
      const share = unit.shares.get(project.id) || { project, amount: 0, ranks: [] };
      share.amount += num(entry.typed.budget); share.ranks.push(entry.rank);
      unit.shares.set(project.id, share);
      PROJECT_YEARS.forEach(year => { unit.yearsP[year] = (unit.yearsP[year] || 0) + num(entry.typed.att[year]); });
    });
    // Lignes OPE que aucun projet ne porte.
    infoByKey.forEach((info, key) => { if (!unitOfKey.has(key)) claim([key]); });

    // 3. Chiffres de chaque unité.
    const detail = detailByKey(depenses), hasDetailTable = (depenses || []).length > 0;
    const ctx = { withAE, hasDetailTable };
    units.forEach(unit => {
      const lines = unit.keys.map(key => infoByKey.get(key));
      const hasLine = lines.length > 0;
      unit.lineIds = lines.map(line => line.id); unit.codes = lines.map(line => line.code);
      unit.libelle = lines.map(line => line.libelle).filter(Boolean)[0] || '';
      unit.multi = lines.length > 1;
      unit.projects = Array.from(unit.shares.values()).sort((a, b) => b.amount - a.amount || a.project.acronyme.localeCompare(b.project.acronyme, 'fr') || a.project.typeRank - b.project.typeRank)
        .map(share => ({ id: share.project.id, label: share.project.label, acronyme: share.project.acronyme, programme: share.project.programme, amount: share.amount, ranks: share.ranks }));
      unit.attP = unit.shares.size ? sum(Array.from(unit.shares.values()).map(share => share.amount)) : null;
      unit.attO = hasLine ? sum(lines.map(line => line.attAE)) : null;
      unit.ecart = unit.attP !== null && unit.attO !== null ? unit.attO - unit.attP : null;
      unit.yearsO = {};
      L.OPE_YEARS.forEach(year => { unit.yearsO[year] = sum(lines.map(line => line.attYears[year] || 0)); });
      unit.hasYears = lines.some(line => L.OPE_YEARS.some(year => line.attYears[year] > 0));
      unit.ae = sum(lines.map(line => line.AE)); unit.cp = sum(lines.map(line => line.CP));
      unit.dispoAE = sum(lines.map(line => line.dispoAE)); unit.dispoCP = sum(lines.map(line => line.dispoCP));
      unit.hasConso = lines.some(line => line.hasConso); unit.hasDispo = lines.some(line => line.hasDispo);
      unit.posAE = unit.ae + unit.dispoAE; unit.posCP = unit.cp + unit.dispoCP;
      unit.detail = { any: unit.keys.some(key => detail.has(key)), ae: sum(unit.keys.map(key => (detail.get(key) || { ae: 0 }).ae)), cp: sum(unit.keys.map(key => (detail.get(key) || { cp: 0 }).cp)) };
      const rawBailleur = hasLine ? L.bailleurFromLines(unit.keys.map(key => rowByKey.get(key))) : '';
      unit.bailleur = rawBailleur || unit.entryBailleur || 'InnovationS';
      unit.inScope = L.bailleurClass(unit.bailleur) === 'inn' ? includeInn : includeIdx;
      unit.financeurs = L.financeursOfOpe(financeurs, unit.keys);
      unit.cases = casesOf(unit, ctx);
    });

    // 4. Périmètre, totaux, compteurs, lecture du total.
    const shown = units.filter(unit => unit.inScope);
    const out = units.filter(unit => !unit.inScope);
    const severity = unit => (unit.cases.some(n => CASE_BY_N.get(n).tone === 'bad') ? 0 : (unit.cases.length ? 1 : 2));
    const sortKey = unit => unit.codes[0] || `~${unit.projects[0] ? unit.projects[0].acronyme : ''}`;
    shown.sort((a, b) => severity(a) - severity(b) || sortKey(a).localeCompare(sortKey(b), 'fr'));
    const counts = {};
    CASES.forEach(item => { counts[item.n] = shown.filter(unit => unit.cases.includes(item.n)).length; });
    const withCons = shown.filter(unit => unit.attO !== null);
    const totals = {
      attP: sum(shown.map(unit => unit.attP || 0)), attO: sum(shown.map(unit => unit.attO || 0)),
      pos: sum(withCons.filter(unit => unit.hasConso).map(unit => unit.posAE)), ae: sum(withCons.map(unit => unit.ae)), cp: sum(withCons.map(unit => unit.cp)),
      units: shown.length, ok: shown.filter(unit => !unit.cases.length).length
    };
    totals.years = {}; // total attribué de chaque année : OPE (Attribue_<année>) et Projets (budget saisi par année, 2023-2026 seulement)
    L.OPE_YEARS.forEach(year => { totals.years[year] = { o: sum(shown.map(unit => unit.yearsO[year] || 0)), p: PROJECT_YEARS.includes(year) ? sum(shown.map(unit => unit.yearsP[year] || 0)) : null }; });
    totals.ecart = totals.attO - totals.attP; totals.posEcart = totals.pos - sum(withCons.filter(unit => unit.hasConso).map(unit => unit.attO));
    const otherAmount = sum(out.map(unit => unit.attO || 0));
    const bar = { tableTotal, shown: totals.attO, other: otherAmount, unlinked };
    return { available: true, scope: { innovations: includeInn, idex: includeIdx }, units: shown, counts, totals, bar, outOfScope: { count: out.length, amount: otherAmount }, hasDetail: hasDetailTable, withAE };
  }

  // --- Totaux d'UB Invest saisis à la main (04/12/2026) ------------------------------------------------------------------------
  // Antoine lit sur le site d'UB Invest le total attribué de chaque année ; il le tape ici pour le comparer au total OPE (export) et au total Projets.
  // Gardé par financeur : { inn: { 2023: 1200000 }, idex: { … } } ; « les deux » = somme des deux saisies.
  const FIN_KEYS = ['inn', 'idex'];

  // « 1 234 567 », « 1 234 567,50 », « 1.234.567 », « 1234567 € » → nombre ; vide → null ; texte incompréhensible → NaN.
  // Un seul séparateur suivi de trois chiffres est un séparateur de milliers (« 1.234 » = 1 234) ; sinon c'est la virgule des centimes.
  function parseAmount(raw) {
    let text = String(raw === null || raw === undefined ? '' : raw).replace(/[\s  ]/g, '').replace(/€|euros?|eur/gi, '');
    if (!text) return null;
    const negative = /^[-−–]/.test(text);
    text = text.replace(/^[-−–+]/, '');
    if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return NaN;
    const cut = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','));
    let integer = text, decimals = '';
    if (cut >= 0) {
      const last = text[cut], other = last === '.' ? ',' : '.', tail = text.slice(cut + 1);
      if (text.includes(other) || (text.split(last).length === 2 && tail.length !== 3)) { integer = text.slice(0, cut); decimals = tail; }
    }
    if (integer && !/^\d+$/.test(integer) && !/^\d{1,3}([.,]\d{3})+$/.test(integer)) return NaN;
    if (decimals && !/^\d{1,2}$/.test(decimals)) return NaN;
    const value = Number(`${integer.replace(/[.,]/g, '') || '0'}${decimals ? `.${decimals}` : ''}`);
    return negative ? -value : value;
  }
  // Ce qui est lisible dans Grist : { inn, idex } de { année: nombre } ; tout le reste est écarté.
  function cleanUbTotals(raw) {
    let source = raw;
    if (typeof source === 'string') { try { source = JSON.parse(source || '{}'); } catch (err) { source = {}; } }
    const out = { inn: {}, idex: {} };
    if (!source || typeof source !== 'object') return out;
    FIN_KEYS.forEach(key => {
      const map = source[key];
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(year => { const n = Number(map[year]); if (Number.isFinite(n) && map[year] !== null && map[year] !== '' && /^\d{4}$/.test(year)) out[key][Number(year)] = n; });
    });
    return out;
  }
  const hasUbTotals = totals => FIN_KEYS.some(key => Object.keys((totals || {})[key] || {}).length > 0);
  // Total saisi pour une année selon le financeur choisi (inn | idex | both) ; null = rien de saisi.
  function ubOfYear(entered, mode, year) {
    const get = key => (entered && entered[key] && Object.prototype.hasOwnProperty.call(entered[key], year) ? entered[key][year] : null);
    if (mode === 'both') { const a = get('inn'), b = get('idex'); return a === null && b === null ? null : (a || 0) + (b || 0); }
    return get(mode === 'idex' ? 'idex' : 'inn');
  }
  // Une ligne par année + un total (des seules années saisies, pour ne pas comparer un total partiel à un total complet).
  // Écart = UB Invest − autre source ; null quand l'une des deux manque.
  function compareUb(model, entered, mode) {
    const years = model && model.totals && model.totals.years ? model.totals.years : {};
    const rows = Object.keys(years).map(Number).sort((a, b) => a - b).map(year => {
      const ub = ubOfYear(entered, mode, year), o = years[year].o, p = years[year].p;
      const eo = ub === null ? null : ub - o, ep = ub === null || p === null ? null : ub - p;
      const differs = (eo !== null && Math.abs(eo) > TOLERANCE) || (ep !== null && Math.abs(ep) > TOLERANCE);
      return { year, ub, o, p, eo, ep, differs };
    });
    const set = rows.filter(row => row.ub !== null);
    const sumOf = pick => set.reduce((total, row) => total + pick(row), 0);
    const withP = set.filter(row => row.p !== null);
    const total = set.length ? {
      ub: sumOf(row => row.ub), o: sumOf(row => row.o), eo: sumOf(row => row.ub - row.o),
      p: withP.length ? withP.reduce((t, row) => t + row.p, 0) : null, ep: withP.length ? withP.reduce((t, row) => t + (row.ub - row.p), 0) : null
    } : null;
    return { rows, total, entered: set.length, differing: rows.filter(row => row.differs).length };
  }

  // Les cas d'un filtre : une unité reste si elle porte l'un des cas choisis ; aucun cas choisi = tout.
  function filterUnits(units, picked, query) {
    const wanted = Array.from(picked || []);
    const q = L ? L.fold(query || '') : String(query || '').toLowerCase();
    return units.filter(unit => {
      if (wanted.length && !unit.cases.some(n => wanted.includes(n))) return false;
      if (!q) return true;
      const hay = L.fold([unit.codes.join(' '), unit.libelle, unit.projects.map(project => project.label).join(' ')].join(' '));
      return hay.includes(q);
    });
  }

  global.ControlGestionLogic = { CASES, CASE_BY_N, TOLERANCE, PROJECT_YEARS, FIN_KEYS, compute, filterUnits, casesOf, detailByKey, parseAmount, cleanUbTotals, hasUbTotals, ubOfYear, compareUb };
})(window);
