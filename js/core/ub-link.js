/**
 * Lien vers un financement dans UB Invest (15/12/2026).
 *
 * Antoine : « je clique sur https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0 et ça me ramène à …/#/home ; dans un onglet déjà ouvert d'UB Invest, ça fonctionne » ; puis, la fiche
 * s'ouvrant « sur une page qui refuse de charger » : `this.projectFundsFormlistComponent is undefined`, `this.mainEstablishmentAc is undefined`.
 *
 * CAUSE (lue dans le code du site, main-32LFOYTD.js, pas rejouée sur le vrai site) : tous les clics du site qui ouvrent une fiche écrivent d'abord, dans le sessionStorage de l'ONGLET, la clé
 * `PROJECT_FROM` (« d'où je viens » : accueil, liste des projets, programme). Le formulaire du projet la lit à l'ouverture et son gabarit lit `fromObj.from` : sans la clé il plante, ses composants
 * ne se créent jamais et la page reste bloquée. Un lien venu de l'extérieur ne la pose jamais : la fiche `#/project/form/<programme>/<projet>/<onglet>` ne s'ouvre que dans un onglet qui a déjà
 * ouvert une fiche par un clic du site. Le troisième nombre n'est pas un fonds : c'est le numéro de l'onglet de la fiche (0 = Propriétés).
 *
 * SOLUTION (choix d'Antoine, 15/12/2026) : le lien du widget vise la page d'un FINANCEMENT, `#/projectfund/<ID financement>`. C'est la seule route du site faite pour les liens extérieurs : elle
 * est gardée (`canActivate`), mémorise sa destination dans le localStorage (`redirect_to`) quand l'onglet n'est pas connecté, passe par la connexion puis y revient ; elle ne lit aucun contexte posé
 * par un clic. Elle montre l'exercice, le programme, le projet et la ligne de financement ; elle ne remplace pas la fiche du projet.
 *
 * L'identifiant est celui de `/api/projectfund` (colonne « ID financement » de Import_Financements, `ID_financement`), que le script envoie : le premier financement (plus petit identifiant) de la
 * ligne projet / financeur / n° OPE. Rien n'est calculé : il est lu tel que le DERNIER envoi le donne ; sans lui (envoi plus ancien que le script à jour), il n'y a pas de lien.
 *
 * Le lien vise toujours le MÊME onglet, nommé « ubinvest » (un clic = pas un onglet de plus). Pièges (testés dans tests/suite-lien-ub-invest.js et essayés dans un vrai Chromium) :
 *   - JAMAIS rel="noopener" (ni noreferrer) : avec lui le navigateur ne cherche pas l'onglet nommé et en ouvre un nouveau à chaque clic. Le site visé est celui de l'université ; la page
 *     ouverte garde donc `window.opener` (le lien « opener » est écrit en toutes lettres) ;
 *   - une colonne lien de Grist ouvre toujours un nouvel onglet : ce lien est dans le widget, jamais dans une colonne.
 */
(function (global) {
  'use strict';

  const BASE = 'https://ubinvest.kstag.u-bordeaux.fr';
  const TARGET = 'ubinvest';                 // le nom de l'onglet réutilisé
  const FUND_COLUMN = 'ID_financement';

  const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Un identifiant est un entier strictement positif (un Int vide de Grist vaut 0 : pas d'identifiant). Un texte « 1234 » ou un nombre 1234.0 sont lus pareil ; tout le reste est ignoré.
  const idOf = value => { const n = typeof value === 'string' ? Number(value.trim()) : value; return Number.isInteger(n) && n > 0 ? n : 0; };

  // L'adresse de la page du financement, ou '' sans identifiant valable.
  function fundUrl(fundId) {
    const id = idOf(fundId);
    return id ? `${BASE}/#/projectfund/${id}` : '';
  }

  const titleOf = fundId => `Ouvre ce financement dans UB Invest (n° ${idOf(fundId)}), toujours dans le même onglet « UB Invest ». Au premier clic, UB Invest peut demander la connexion.`;

  // Le lien, prêt à poser dans une page : '' sans identifiant. `cls` = la classe de la page qui le porte. Une flèche seule (une ligne de tableau n'a pas de place pour un mot de plus) :
  // le nom accessible et l'infobulle disent où elle mène.
  function fundLinkHtml(fundId, cls) {
    const id = idOf(fundId);
    if (!id) return '';
    return `<a class="${esc(cls || '')}" href="${esc(fundUrl(id))}" target="${TARGET}" rel="opener" data-ub-fund="${id}" aria-label="Ouvrir ce financement dans UB Invest" title="${esc(titleOf(id))}">↗</a>`;
  }

  global.CoreUbLink = { BASE, TARGET, FUND_COLUMN, idOf, fundUrl, fundLinkHtml, titleOf };
})(window);
