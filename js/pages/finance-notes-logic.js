/**
 * Plan d'engagement et RH : règles pures (07/12/2026, demande d'Antoine : « un nouvel onglet Plan d'engagement dans Finance, filtre par année, forcément
 * InnovationS ; pour l'instant juste un champ texte. Et un onglet RH, juste un champ texte »).
 *
 * Modèle Grist (créé au premier « Enregistrer », jamais au chargement : voir js/core/safe-schema.js) :
 *  - `Plan_engagement` : UNE ligne par année, `Annee` (Entier) et `Texte` (Texte). Prête à grandir : une colonne de plus pour un montant, un statut, un programme…
 *    n'oblige à rien changer ici. Le financeur n'est pas stocké : l'onglet est fixé sur InnovationS.
 *  - `Suivi_RH` : UNE ligne, `Texte` (Texte). Même idée : les futures colonnes RH s'ajoutent à côté.
 *  - `Preferences_Widget.Plan_engagement_annee` (Entier) : l'année choisie par chaque utilisateur (filtre retenu par personne, règle d'Antoine du 03/11).
 */
(function (global) {
  'use strict';

  // Les années du programme (2022 à 2030) : la liste partagée (js/core/program-years.js), la même que celle des puces du Dashboard.
  const YEARS = global.CoreYears ? global.CoreYears.list() : [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
  const FINANCEUR = 'InnovationS';
  const SPECS = {
    plan: { table: 'Plan_engagement', columns: [{ id: 'Annee', type: 'Int' }, { id: 'Texte', type: 'Text' }] },
    rh: { table: 'Suivi_RH', columns: [{ id: 'Texte', type: 'Text' }] },
    planYear: { table: 'Preferences_Widget', columns: [{ id: 'Plan_engagement_annee', type: 'Int' }], existingOnly: true }
  };
  const FIN_CHOICES = [['inn', 'InnovationS'], ['idex', 'Idex'], ['both', 'Les deux']];

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : NaN; };
  const asYear = value => { const n = num(value); return Number.isInteger(n) && n >= 1900 && n <= 2200 ? n : null; };

  // Les années proposées : 2022-2030 et toute autre année déjà écrite dans la table (jamais un texte caché derrière un bouton absent).
  function yearsFor(rows) {
    const set = new Set(YEARS);
    (rows || []).forEach(row => { const year = asYear(row && row.Annee); if (year) set.add(year); });
    return Array.from(set).sort((a, b) => a - b);
  }
  // L'année affichée à l'ouverture : celle retenue par la personne si elle est proposée, sinon l'année en cours, sinon la plus proche.
  function defaultYear(years, preferred, now) {
    const list = years && years.length ? years : YEARS;
    const wanted = asYear(preferred);
    if (wanted && list.includes(wanted)) return wanted;
    const current = (now instanceof Date ? now : new Date()).getFullYear();
    if (list.includes(current)) return current;
    return list.reduce((best, year) => (Math.abs(year - current) < Math.abs(best - current) ? year : best), list[0]);
  }
  // La ligne d'une année : la première (plus petit numéro) quand l'équipe en a créé deux à la main.
  function rowOfYear(rows, year) {
    return (rows || []).filter(row => asYear(row && row.Annee) === Number(year)).sort((a, b) => a.id - b.id)[0] || null;
  }
  const firstRow = rows => (rows || []).slice().sort((a, b) => a.id - b.id)[0] || null;
  const textOf = row => (row && row.Texte != null ? String(row.Texte) : '');

  // La puce d'état de la structure : ce qui manque, en deux mots (jamais plus de trois, guide d'interface).
  function chipLabel(schemaState) {
    if (schemaState === 'missing-table') return 'Table à créer';
    if (schemaState === 'missing-columns') return 'Colonne à créer';
    return '';
  }

  global.FinanceNotesLogic = { YEARS, FINANCEUR, SPECS, FIN_CHOICES, asYear, yearsFor, defaultYear, rowOfYear, firstRow, textOf, chipLabel };
})(window);
