/**
 * Années du programme, UNE seule liste pour les pages qui proposent des puces d'années (07/12/2026, demande d'Antoine : « le programme couvre les années jusqu'à 2030 » :
 * puces 2022 à 2030). Utilisée par Plan d'engagement (js/pages/finance-notes-logic.js) ; le Dashboard peut la lire (`CoreYears.list()`) au lieu de garder la sienne.
 * Chargée juste après utils.js, avant toute page. `list()` rend toujours une COPIE : un appelant qui la trie ou la complète ne change pas celle des autres.
 */
(function (global) {
  'use strict';

  const FIRST = 2022, LAST = 2030;
  const PROGRAM_YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, index) => FIRST + index);

  global.CoreYears = { FIRST, LAST, list: () => PROGRAM_YEARS.slice() };
})(window);
