/**
 * Lien vers la fiche d'un projet dans UB Invest (15/12/2026).
 *
 * Antoine : « je clique sur https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0 et ça me ramène à …/#/home ; dans un onglet déjà ouvert d'UB Invest, ça fonctionne ».
 * La session d'UB Invest est liée à l'ONGLET : un lien qui s'ouvre dans un nouvel onglet retombe sur l'accueil, la même adresse collée dans l'onglet déjà connecté affiche la fiche.
 * Le lien vise donc toujours le MÊME onglet, nommé « ubinvest » : le premier clic l'ouvre (sur l'accueil : connexion une fois), les suivants y affichent la bonne fiche.
 *
 * L'adresse : https://<site>/#/project/form/<ID programme>/<ID projet>/0. Les deux identifiants sont ceux de l'API d'UB Invest (`programId` et `projectId` de /api/project), que le script
 * envoie sur chaque ligne (colonnes « ID programme » et « ID projet » de Import_Financements, `ID_programme` et `ID_projet`) ; le `0` final est « tous les fonds » (`ivFundId` des requêtes
 * du script). Rien n'est calculé : les identifiants sont lus tels que le DERNIER envoi les donne ; sans eux (envoi plus ancien que le script à jour), il n'y a pas de lien.
 *
 * Pièges (testés dans tests/suite-lien-ub-invest.js et essayés dans un vrai Chromium) :
 *   - JAMAIS rel="noopener" (ni noreferrer) : avec lui le navigateur ne cherche pas l'onglet nommé et en ouvre un nouveau à chaque clic. Le site visé est celui de l'université ; la page
 *     ouverte garde donc `window.opener` (le lien « opener » est écrit en toutes lettres) ;
 *   - une colonne lien de Grist ouvre toujours un nouvel onglet : ce lien est dans le widget, jamais dans une colonne.
 */
(function (global) {
  'use strict';

  const BASE = 'https://ubinvest.kstag.u-bordeaux.fr';
  const TARGET = 'ubinvest';                 // le nom de l'onglet réutilisé
  const PROGRAM_COLUMN = 'ID_programme', PROJECT_COLUMN = 'ID_projet';

  const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Un identifiant est un entier strictement positif (un Int vide de Grist vaut 0 : pas d'identifiant). Un texte « 21961 » ou un nombre 21961.0 sont lus pareil ; tout le reste est ignoré.
  const idOf = value => { const n = typeof value === 'string' ? Number(value.trim()) : value; return Number.isInteger(n) && n > 0 ? n : 0; };

  // L'adresse de la fiche, ou '' quand l'un des deux identifiants manque.
  function projectUrl(programId, projectId) {
    const program = idOf(programId), project = idOf(projectId);
    return program && project ? `${BASE}/#/project/form/${program}/${project}/0` : '';
  }

  // Les identifiants que portent les lignes d'un dossier de l'envoi : la fiche la plus citée (un nom de projet commun à deux fiches d'UB Invest est rare ; `others` les compte).
  function fromLines(lines) {
    const counts = new Map();
    (lines || []).forEach(line => {
      const program = idOf(line && line[PROGRAM_COLUMN]), project = idOf(line && line[PROJECT_COLUMN]);
      if (!program || !project) return;
      const key = `${program}|${project}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    if (!counts.size) return null;
    const best = Array.from(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0].split('|').map(Number);
    return { programId: best[0], projectId: best[1], url: projectUrl(best[0], best[1]), others: counts.size - 1 };
  }

  const titleOf = ub => `Ouvre la fiche de ce projet dans UB Invest (programme ${ub.programId}, projet ${ub.projectId}), toujours dans le même onglet « UB Invest ». Au premier clic, l'accueil s'ouvre : connecte-toi, puis reclique.`
    + (ub.others ? ` ${ub.others + 1} fiches d'UB Invest portent ce nom : la plus citée s'ouvre.` : '');

  // Le lien, prêt à poser dans une page : '' sans identifiants. `cls` = les classes du bouton de la page qui le porte.
  function linkHtml(ub, cls) {
    if (!ub || !ub.url) return '';
    return `<a class="${esc(cls || '')}" href="${esc(ub.url)}" target="${TARGET}" rel="opener" data-ub-link="${esc(`${ub.programId}/${ub.projectId}`)}" title="${esc(titleOf(ub))}">UB Invest ↗</a>`;
  }

  global.CoreUbLink = { BASE, TARGET, PROGRAM_COLUMN, PROJECT_COLUMN, projectUrl, fromLines, linkHtml, titleOf };
})(window);
