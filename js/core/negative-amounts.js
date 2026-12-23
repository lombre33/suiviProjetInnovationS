/**
 * Montants négatifs : filtre macro de toutes les pages Finance.
 * Antoine, 10/12/2026 : « c'est hors reporting InnovationS, donc à part un bouton dans le filtre en haut avec les programmes (afficher ou pas), sinon on ne les affiche jamais, ni d'un côté ni de l'autre » :
 * une attribution négative est une recette venue d'un autre programme. DEUX états seulement (plus de puce, de panneau ni de ligne « à part » par défaut) :
 *   'ecartes' (défaut) : jamais affichés ni comptés, côté Grist comme côté UB Invest, dans aucun total ni compteur ;
 *   'inclus'           : le bouton « Afficher les négatifs » du filtre du Dashboard : lus comme tous les autres montants, partout.
 * (08/12/2026, Antoine : « un filtre macro qui ne prend pas en compte les montants négatifs ». Le mode « à part » du 08/12 est supprimé.)
 *
 * UNE source de vérité, comme le périmètre des filtres (DashboardLogic.scopeOf) :
 *   - le RÉGLAGE (`mode()`, retenu par utilisateur : Preferences_Widget.Dash_negatifs, écrit par le Dashboard) ;
 *   - la LECTURE de chaque table de montants (`apply(source, lignes)`) : mêmes lignes, mais chaque montant négatif y vaut 0 tant que le mode n'est pas « inclus » ;
 *   - le REPÉRAGE (`scan(source, lignes)`, `report`) : la liste exacte de ce qui est mis de côté (la bulle du bouton « Afficher les négatifs » dit combien et combien d'euros, au survol seulement).
 *
 * Trois sources lues (ce que les totaux additionnent) :
 *   'depenses' : Depenses_OPE (import BO) : Consommé AE / CP d'une dépense ;
 *   'lignes'   : Lignes_OPE : Attribué (total et par année), Consommé AE / CP ;
 *   'export'   : lignes d'export UB Invest (Import_Financements) : Attribué (total et par année), Consommé AE / CP.
 * UN montant négatif = UNE ligne d'une table et UNE famille (attribué, ou consommé) : le total et ses années disent la même somme, l'AE et le CP d'une même écriture aussi ; la puce ne les
 * compte donc qu'une fois (montant de la famille : le total, sinon les années ; le CP, sinon l'AE). Toutes les cellules négatives de la ligne sont pourtant lues à 0.
 * Un « Disponible » négatif n'est PAS un montant négatif : c'est un dépassement (affiché en orange par ailleurs). La ligne reste là (structure, N° OPE) : seul le montant passe à 0.
 *
 * Fonctions pures et mémorisées par tableau (même tableau + même mode = même résultat, donc les caches des pages restent valables). Aucune écriture dans Grist.
 */
(function (global) {
  'use strict';

  const MODES = ['ecartes', 'inclus'];
  const DEFAULT_MODE = 'ecartes';
  const MODE_LABELS = { ecartes: 'Masqués', inclus: 'Affichés' };
  const MODE_SENTENCES = { ecartes: 'Ni affichés, ni comptés dans aucun total (hors reporting InnovationS).', inclus: 'Affichés et comptés comme tous les autres montants.' };
  const YEAR_COLUMN = /^Attribue_(\d{4})$/;
  // attribue : colonne du total attribué (et, si `years`, ses `Attribue_AAAA`) ; cp / ae : colonnes du consommé ; year : colonne de l'exercice d'une dépense.
  const SOURCES = {
    depenses: { label: 'Dépenses BO', ope: 'Code_operation', year: 'Exercice', attribue: '', years: false, cp: 'CP_consomme', ae: 'AE_consomme' },
    lignes: { label: 'Lignes OPE', ope: 'N_OPE', year: '', attribue: 'Montant_attribue', years: true, cp: 'totalCPConsomme', ae: 'Consomme_AE' },
    export: { label: 'Export UB Invest', ope: 'N_OPE', year: '', attribue: 'Montant_attribue', years: true, cp: 'Consomme_CP', ae: 'Consomme_AE' }
  };
  const SOURCE_IDS = Object.keys(SOURCES);

  let current = DEFAULT_MODE;
  const listeners = new Set();
  const isMode = value => MODES.includes(value);
  const mode = () => current;
  function setMode(next) {
    if (!isMode(next) || next === current) return false;
    current = next;
    listeners.forEach(fn => { try { fn(next); } catch (err) { console.warn('Montants négatifs : un abonné a échoué :', err && err.message); } });
    return true;
  }
  const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  // Préférence enregistrée : vide = défaut (écartés), sinon le nom du mode ; l'ancien « à part » (08/12) n'existe plus : il redevient le défaut.
  const fromPref = value => { const text = String(value == null ? '' : value).trim(); return isMode(text) ? text : DEFAULT_MODE; };
  const toPref = value => (isMode(value) && value !== DEFAULT_MODE ? value : '');

  const amountOf = value => { const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN); return Number.isFinite(n) ? n : 0; };
  const text = value => (value == null ? '' : String(value).trim());

  const scanCache = new WeakMap();
  // Tous les montants négatifs d'une table, du plus négatif au moins négatif : un par ligne et par famille (attribué / consommé) —
  // { source, sourceLabel, index, id, ope, year, family, label, amount, cells }. `cells` : les colonnes lues à 0 (toutes les cellules négatives de la famille). Ne dépend pas du mode.
  function scan(source, rows) {
    if (!SOURCES[source] || !Array.isArray(rows)) return [];
    if (scanCache.has(rows)) return scanCache.get(rows);
    const spec = SOURCES[source], found = [];
    rows.forEach((row, index) => {
      if (!row || typeof row !== 'object') return;
      const base = { source, sourceLabel: spec.label, index, id: row.id, ope: text(row[spec.ope]) };
      if (spec.attribue) {
        const total = amountOf(row[spec.attribue]);
        const years = spec.years ? Object.keys(row).map(key => { const match = YEAR_COLUMN.exec(key); return match ? { column: key, year: Number(match[1]), amount: amountOf(row[key]) } : null; }).filter(item => item && item.amount < 0) : [];
        if (total < 0 || years.length) {
          const cells = (total < 0 ? [spec.attribue] : []).concat(years.map(item => item.column));
          found.push(Object.assign({}, base, { family: 'attribue', label: 'Attribué', amount: total < 0 ? total : years.reduce((sum, item) => sum + item.amount, 0), year: total < 0 || years.length !== 1 ? 0 : years[0].year, cells }));
        }
      }
      const cp = amountOf(row[spec.cp]), ae = amountOf(row[spec.ae]);
      if (cp < 0 || ae < 0) {
        found.push(Object.assign({}, base, { family: 'consomme', label: cp < 0 && ae < 0 ? 'Consommé CP · AE' : (cp < 0 ? 'Consommé CP' : 'Consommé AE'), amount: cp < 0 ? cp : ae, year: spec.year ? Number(row[spec.year]) || 0 : 0, cells: [cp < 0 ? spec.cp : '', ae < 0 ? spec.ae : ''].filter(Boolean) }));
      }
    });
    found.sort((a, b) => a.amount - b.amount || a.index - b.index);
    scanCache.set(rows, found);
    return found;
  }

  const applyCache = new WeakMap();
  // Les lignes à compter : le même tableau tant que rien n'est écarté (mode « inclus » ou aucun négatif), sinon une copie où chaque montant négatif vaut 0 (les lignes concernées sont
  // copiées, les autres restent les mêmes objets). `at` : le mode à appliquer (défaut : le réglage courant).
  function apply(source, rows, at) {
    const wanted = at === undefined ? current : at;
    if (!Array.isArray(rows) || wanted === 'inclus' || !isMode(wanted)) return rows;
    const found = scan(source, rows);
    if (!found.length) return rows;
    const cached = applyCache.get(rows);
    if (cached) return cached;
    const zero = new Map();
    found.forEach(item => { if (!zero.has(item.index)) zero.set(item.index, []); item.cells.forEach(column => zero.get(item.index).push(column)); });
    const result = rows.map((row, index) => {
      if (!zero.has(index)) return row;
      const copy = Object.assign({}, row);
      zero.get(index).forEach(column => { copy[column] = 0; });
      return copy;
    });
    applyCache.set(rows, result);
    return result;
  }

  // Une VALEUR seule lue selon le réglage (un total d'OPE, un consommé), la même règle que `apply` : un montant négatif vaut 0 tant que le mode n'est pas « inclus ». Sert à comparer une valeur d'envoi lue brute
  // (la somme de toutes les lignes d'une OPE, ce que l'import écrit) à une copie de Grist déjà lue par `apply` : les deux côtés se lisent pareil, sinon une OPE toute négative « diffère » d'un 0 qu'on ne voit pas.
  function read(value, at) {
    const wanted = at === undefined ? current : at;
    return typeof value === 'number' && value < 0 && isMode(wanted) && wanted !== 'inclus' ? 0 : value;
  }

  // Ce que dit la puce : nombre et somme (négative) de tout ce qui a été repéré, et le détail par source. `tables` : { depenses, lignes, export } (une table absente compte pour rien).
  function report(tables) {
    const list = [];
    const bySource = SOURCE_IDS.map(source => {
      const items = scan(source, tables && tables[source]);
      items.forEach(item => list.push(item));
      return { source, label: SOURCES[source].label, count: items.length, total: round2(items.reduce((sum, item) => sum + item.amount, 0)) };
    });
    list.sort((a, b) => a.amount - b.amount || a.source.localeCompare(b.source) || a.index - b.index);
    return { mode: current, count: list.length, total: round2(list.reduce((sum, item) => sum + item.amount, 0)), bySource: bySource.filter(item => item.count), list };
  }
  const round2 = value => Math.round(value * 100) / 100;

  global.NegativeAmounts = { MODES, DEFAULT_MODE, MODE_LABELS, MODE_SENTENCES, SOURCES, SOURCE_IDS, mode, setMode, onChange, fromPref, toPref, isMode, scan, apply, read, report };
})(typeof window !== 'undefined' ? window : globalThis);
