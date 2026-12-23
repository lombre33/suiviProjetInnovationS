/**
 * Dictionnaire commun des libellés du Contrôle de gestion et de l'Import (Antoine, 08/12/2026 : « garder grist : [acronyme] ou prendre l'import [acronyme],
 * c'est encore et encore le même retour, ce n'est pas clair pour l'utilisateur »).
 *
 * Deux côtés, toujours nommés pareil, partout :
 *   « Grist »      = ce que le document Grist porte déjà (le Dashboard le lit) ;
 *   « UB Invest »  = ce que le fichier d'UB Invest dit (jamais « l'export », jamais « l'import » : l'import est l'outil, pas un côté).
 * Règles de rédaction (docs/ui-guidelines.md §12) :
 *   1. un écart dit en UNE phrase ce qui diffère et de quel côté (« Acronyme différent : « A » dans Grist, « B » dans UB Invest. ») ;
 *   2. chaque bouton qui choisit un côté dit d'où vient la valeur gardée : « Garder Grist : A » ou « Prendre UB Invest : B » ;
 *   3. le verbe d'action vient en premier ;
 *   4. aucun correctif sans bouton qui agit : ni « Choix à faire » seul, ni « À la main », ni « Automatique » ;
 *   5. aucun code interne visible (noms de table ou de colonne, identifiants de lot).
 * Tout libellé de ce genre s'écrit ICI ; `lint()` repère les formules interdites (tests/suite-libelles-clairs.js, règle « libelle » du parcours).
 */
(function (global) {
  'use strict';

  const GRIST = 'Grist';
  const UB = 'UB Invest';
  const text = value => (value == null ? '' : String(value)).replace(/\s+/g, ' ').trim();
  // Une valeur dans un bouton : entière quand elle tient, sinon coupée avec « … » (le bouton porte alors un title avec la valeur entière : `full()`).
  const clip = (value, max) => { const t = text(value); const n = max || 44; return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t; };
  const withValue = (lead, value, max) => { const t = text(value); return t ? `${lead} : ${clip(t, max)}` : lead; };

  // --- Les deux gestes qui choisissent un côté ---
  const keepGrist = (value, max) => withValue(`Garder ${GRIST}`, value, max);
  const takeUb = (value, max) => withValue(`Prendre ${UB}`, value, max);
  // Même geste, appliqué à plusieurs projets (confirmation d'un choix en masse).
  const keepGristFor = n => `Garder ${GRIST} pour ${n} ${n > 1 ? 'projets' : 'projet'}`;
  const takeUbFor = n => `Prendre ${UB} pour ${n} ${n > 1 ? 'projets' : 'projet'}`;
  const takeUbAll = n => `Prendre ${UB} pour les ${n}`; // Finance V2 : toutes les lignes d'un groupe
  // Le côté d'un libellé de bouton : 'grist', 'ub' ou '' (le bouton ne choisit pas un côté, ou le dit mal).
  const sideOf = label => { const t = text(label); return /^Garder Grist\b/.test(t) ? 'grist' : /^Prendre UB Invest\b/.test(t) ? 'ub' : ''; };

  // --- Les phrases d'écart : ce qui diffère, de quel côté ---
  const quoted = value => `« ${text(value)} »`;
  const differs = (field, grist, ub) => `${field} différent : ${quoted(grist)} dans ${GRIST}, ${quoted(ub)} dans ${UB}.`;
  const inUbOnly = what => `${what} : dans ${UB}, pas dans ${GRIST}.`;
  const inGristOnly = what => `${what} : dans ${GRIST}, pas dans ${UB}.`;
  // Un écart de montant se dit en mots, jamais par un signe seul (Antoine, E5 du 23/12/2026) : `diff` = UB Invest − l'autre côté, `amount` = sa valeur absolue déjà mise en forme.
  const ubGap = (diff, amount, than) => `${UB} : ${amount} de ${diff > 0 ? 'plus' : 'moins'} que ${than}.`;

  // --- Les boutons qui ne choisissent pas un côté : verbe d'abord, l'objet dit (jamais un code) ---
  const verbs = {
    create: what => `Créer dans ${GRIST} : ${clip(what)}`,
    apply: what => `Appliquer maintenant : ${clip(what)}`,
    confirm: what => `Confirmer ${GRIST} : ${clip(what)}`,
    // Dossier d'UB Invest et projet de Grist = le MÊME projet (10/12/2026, Antoine : « je comprends pas le besoin de « ouvrir » ici ? ») : un seul geste, la correspondance est retenue.
    same: what => `C'est le même projet : ${clip(what)}`,
    notSame: () => 'Pas le même projet',
    // « Rattacher à un projet de Grist… » (Antoine, 10/12/2026) : ouvre, sous le dossier, la ligne d'import avec sa liste « Quel projet de Grist ? » ; choisir un projet l'écrit tout de suite.
    attach: () => 'Rattacher à un projet de Grist…',
    pick: what => `Choisir ${GRIST} : ${clip(what)}`,
    open: what => `Ouvrir ${clip(what)}`,
    copy: what => `Copier : ${clip(what)}`
  };

  // --- Formules interdites (règle 4 et vocabulaire des côtés) ---
  // `where` : 'any' = partout dans un écran Finance ; 'button' = seulement un libellé de bouton ou de pastille.
  const AMBIGUOUS = [
    { re: /(^|[^\p{L}])Choix à faire/iu, why: '« Choix à faire » ne dit pas quoi choisir : un bouton par choix, « Garder Grist : … » ou « Prendre UB Invest : … »', where: 'any' },
    { re: /(^|[^\p{L}])à la main/iu, why: '« À la main » est une impasse : le correctif a toujours un bouton qui agit', where: 'any' },
    { re: /^Automatique$/, why: '« Automatique » seul ne dit pas ce qui est fait : le bouton dit l\'action (« Créer dans Grist : … »)', where: 'button' },
    { re: /\bl['’]export\b/i, why: '« l\'export » n\'est pas un côté : dire « UB Invest » (le fichier d\'UB Invest)', where: 'any' },
    { re: /\bPrendre l['’]import\b/i, why: 'l\'import est l\'outil, pas un côté : « Prendre UB Invest : … »', where: 'any' },
    { re: /^(Garder|Prendre)\s+(?!Grist\b|UB Invest\b)\S/, why: 'un bouton « Garder » / « Prendre » dit d\'où vient la valeur : « Garder Grist : … » ou « Prendre UB Invest : … »', where: 'button' }
  ];
  // Repère les formules interdites dans un texte ; `kind` = 'button' pour un bouton ou une pastille. Retourne la liste des raisons.
  function lint(value, kind) {
    const t = text(value);
    if (!t) return [];
    return AMBIGUOUS.filter(rule => (rule.where === 'any' || kind === 'button') && rule.re.test(t)).map(rule => rule.why);
  }

  global.CoreLabels = { GRIST, UB, clip, text, keepGrist, takeUb, keepGristFor, takeUbFor, takeUbAll, sideOf, differs, inUbOnly, inGristOnly, ubGap, quoted, verbs, AMBIGUOUS, lint };
})(window);
