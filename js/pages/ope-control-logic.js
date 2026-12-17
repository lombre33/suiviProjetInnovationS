/**
 * Contrôle des montants attribués — règles de calcul (pures : aucun accès au DOM ni à Grist, testées dans tests/suite-ope-control.js).
 *
 * Demande d'Antoine du 30/11/2026 : « vérifier que les montants attribués (AE) qui ressortent de l'export UB Invest sur la table OPE
 * correspondent bien au montant attribué au total dans Projet ». Les montants de l'import vivent seulement dans `Lignes_OPE`
 * (`Montant_attribue`, `Attribue_2022…2026`) : c'est le contrôle de gestion. Ce module compare, OPE par OPE, cet attribué à la somme
 * de ce que les projets qui la portent ont saisi (colonnes budget `cAAAA_*` de toutes les années 2023-2029, OPE 1 à 4). Lecture seule.
 *
 *  - Une « unité » = le N° OPE d'une OPE de projet (rang 1 à 4). Si un rang pose plusieurs lignes OPE, elles forment une seule unité
 *    (« multi ») : la part de chaque ligne n'est pas connue.
 *  - Une réattribution / prolongation est une ligne de Projets de plus sur la même ligne OPE, avec le complément : la somme de la mère et
 *    des filles est comparée au montant de l'OPE, comme une OPE RH partagée entre plusieurs projets.
 *  - Statuts : `ok` (écart ≤ tolérance), `diff` (les deux côtés ont un montant, différents), `noope` (projets avec montant, OPE sans montant
 *    importé), `noproj` (OPE avec montant, projets sans montant saisi), `noattrib` (aucun attribué ni sur l'OPE ni dans les projets, alors que la ligne
 *    a du consommé : import des montants incomplet ou attribution à saisir). Rien à comparer quand les deux côtés sont à zéro et qu'il n'y a pas de consommé.
 *  - Une OPE à plusieurs financeurs garde une seule ligne (montants additionnés) : l'écart est alors attendu si le projet ne saisit que la part
 *    d'un financeur ; la fiche le dit (`bailleurs`).
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const TOLERANCE = 1; // euro
  const STATUS_ORDER = { diff: 0, noattrib: 1, noope: 2, noproj: 3, ok: 4 };
  const STATUS_LABELS = { ok: 'Égale', diff: 'Différente', noope: 'Montant OPE absent', noproj: 'Montant projet absent', noattrib: 'Consommé sans attribué' };
  const COMPARED_YEARS = global.CoreYears.compared(); // années présentes des deux côtés (Attribue_2022 n'a pas d'équivalent dans Projets)

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };

  function compute(dataset) {
    const result = { available: !!(dataset && dataset.hasOpeAmounts), items: [], counts: { ok: 0, diff: 0, noope: 0, noproj: 0, noattrib: 0, total: 0 }, diffTotal: 0 };
    if (!dataset) return result;
    const units = new Map();
    dataset.projects.forEach(project => {
      project.opes.forEach(entry => {
        const lines = [], seenIds = new Set(), seenKeys = new Set();
        entry.lines.forEach(line => {
          if (!line.key || seenKeys.has(line.key) || seenIds.has(line.id)) return;
          seenKeys.add(line.key); seenIds.add(line.id); lines.push(line);
        });
        if (!lines.length) return;
        const key = lines.map(line => line.key).sort().join('+');
        let unit = units.get(key);
        if (!unit) {
          unit = { key, lines, codes: lines.map(line => line.code), libelle: lines.map(line => line.libelle).filter(Boolean)[0] || '', multi: lines.length > 1, projects: new Map(), years: {} };
          units.set(key, unit);
        }
        const share = unit.projects.get(project.id) || { project, amount: 0, ranks: [] };
        share.amount += num(entry.typed.budget); // le saisi dans Projets, jamais l'attribué affiché (qui vient de l'OPE)
        share.ranks.push(entry.rank);
        unit.projects.set(project.id, share);
        COMPARED_YEARS.forEach(year => { unit.years[year] = (unit.years[year] || 0) + num(entry.typed.att[year]); });
      });
    });

    units.forEach(unit => {
      const opeAmount = unit.lines.reduce((sum, line) => sum + (line.hasAttAE ? line.attAE : 0), 0);
      const projectAmount = Array.from(unit.projects.values()).reduce((sum, share) => sum + share.amount, 0);
      const consumedCP = unit.lines.reduce((sum, line) => sum + num(line.CP), 0), consumedAE = unit.lines.reduce((sum, line) => sum + num(line.AE), 0);
      if (opeAmount <= 0 && projectAmount <= 0 && consumedCP <= 0 && consumedAE <= 0) return;
      const diff = opeAmount - projectAmount;
      const status = opeAmount <= 0 && projectAmount <= 0 ? 'noattrib' : (opeAmount <= 0 ? 'noope' : (projectAmount <= 0 ? 'noproj' : (Math.abs(diff) <= TOLERANCE ? 'ok' : 'diff')));
      const bailleurs = Array.from(new Set([].concat(...unit.lines.map(line => line.bailleurs))));
      const hasYears = unit.lines.some(line => COMPARED_YEARS.some(year => line.attYears[year] > 0));
      const years = hasYears ? COMPARED_YEARS.map(year => {
        const ope = unit.lines.reduce((sum, line) => sum + line.attYears[year], 0), proj = unit.years[year] || 0;
        return { year, ope, project: proj, diff: ope - proj };
      }).filter(item => item.ope !== 0 || item.project !== 0) : [];
      const shares = Array.from(unit.projects.values()).sort((a, b) => b.amount - a.amount || a.project.acronyme.localeCompare(b.project.acronyme, 'fr') || a.project.typeRank - b.project.typeRank);
      result.items.push({
        key: unit.key, codes: unit.codes, lines: unit.lines.map(line => ({ id: line.id, code: line.code })), libelle: unit.libelle, multi: unit.multi, bailleurs, status, label: STATUS_LABELS[status],
        ope: opeAmount, project: projectAmount, diff, consumedCP, consumedAE, years,
        yearsDiffer: years.some(item => item.ope !== 0 && Math.abs(item.diff) > TOLERANCE),
        projects: shares.map(share => ({ id: share.project.id, label: share.project.label, acronyme: share.project.acronyme, tag: share.project.type.tag, programme: share.project.programme, amount: share.amount, ranks: share.ranks }))
      });
    });

    result.items.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || Math.abs(b.diff) - Math.abs(a.diff) || a.codes[0].localeCompare(b.codes[0], 'fr'));
    result.items.forEach(item => { result.counts[item.status] += 1; result.counts.total += 1; });
    result.diffTotal = result.items.filter(item => item.status === 'diff').reduce((sum, item) => sum + Math.abs(item.diff), 0);
    return result;
  }

  global.OpeControlLogic = { TOLERANCE, STATUS_LABELS, COMPARED_YEARS, compute };
})(window);
