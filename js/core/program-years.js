/**
 * Années du widget : UNE seule source (07/12/2026 pour les puces d'années, 17/12/2026 pour tout le reste, audit approfondi du 15/12 constat C2 :
 * « 13 listes d'années écrites en dur, la plupart s'arrêtent à 2026, à 17 jours de 2027 »). Aucune page ne garde sa propre liste : elle lit celle-ci.
 * Chargée juste après utils.js, avant toute page. Chaque lecture rend une COPIE : un appelant qui la trie ou la complète ne change pas celle des autres.
 *
 *  - `list()`      les années du programme, 2022 à 2030 : puces d'années, colonnes d'UB Invest, tableaux par année.
 *  - `attribue()`  les années d'UB Invest qui portent un « Attribué AAAA » (colonnes `Attribue_AAAA` de l'export et de Lignes_OPE) : toutes celles du programme.
 *                  Le script d'export les envoie, le widget en crée les colonnes au premier envoi qui les porte (js/pages/import-historique-logic.js).
 *  - `budget()`    les années de budget saisi dans la fiche projet (colonnes `cAAAA_M10…` de Projets) : 2023 à 2029, c'est le SCHÉMA de Projets (docs/grist_usage.md),
 *                  pas une règle ; une année du programme sans colonne de budget n'a simplement rien à comparer.
 *  - `compared()`  les années présentes des DEUX côtés (budget de la fiche projet et attribué d'UB Invest) : de quoi comparer, année par année.
 *  - `future(now)` les années à venir (après l'année en cours) : décochées par défaut au Dashboard (Antoine, 07/12/2026 : « tant qu'on ne les coche pas »).
 *                  Elles vieillissent seules : le 01/01/2027, 2027 devient l'année en cours.
 *  - `current(now)` l'année civile en cours à Paris. `setToday(date | null)` fixe « aujourd'hui » et rend la valeur d'avant (les tests : un résultat qui ne dépend jamais de l'horloge).
 * Gardé par tests/suite-annees-une-seule-liste.js : un fichier qui réécrit une liste d'années fait échouer la suite.
 */
(function (global) {
  'use strict';

  const FIRST = 2022, LAST = 2030, BUDGET_FIRST = 2023, BUDGET_LAST = 2029;
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const PROGRAM_YEARS = range(FIRST, LAST);
  const BUDGET_YEARS = range(BUDGET_FIRST, BUDGET_LAST);
  let pinned = null;

  // L'année civile à Paris (le 31/12 à 23 h UTC, c'est déjà le 01/01 à Paris) ; `now` : une date, ou rien pour l'horloge (ou la date fixée par `setToday`).
  function current(now) {
    const date = now instanceof Date ? now : (pinned || new Date());
    return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric' }).format(date));
  }

  global.CoreYears = {
    FIRST, LAST, BUDGET_FIRST, BUDGET_LAST,
    list: () => PROGRAM_YEARS.slice(),
    attribue: () => PROGRAM_YEARS.slice(),
    budget: () => BUDGET_YEARS.slice(),
    compared: () => BUDGET_YEARS.filter(year => PROGRAM_YEARS.includes(year)),
    current,
    future: now => PROGRAM_YEARS.filter(year => year > current(now)),
    setToday: date => { const before = pinned; pinned = date instanceof Date ? date : null; return before; }, // rend la date fixée avant (null : l'horloge), pour la remettre
    /** Les colonnes d'un attribué par année : `columns('Attribue_')` → ['Attribue_2022', …, 'Attribue_2030']. */
    columns: prefix => PROGRAM_YEARS.map(year => `${prefix}${year}`)
  };
})(window);
