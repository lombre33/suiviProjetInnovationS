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
 * LA FICHE DU PROJET, SANS L'ÉQUIPE D'UB INVEST (Antoine, 15/12/2026 : « il faudra que l'on trouve une solution en autonomie » ; il a prouvé la piste : la clé posée à la main dans la console de
 * l'onglet, l'adresse de la fiche collée dans cet onglet, « oui elle s'affiche »). Le bouton « Fiche UB Invest ↗ » vise `#/project/form/<ID programme>/<ID projet>/0` ; pour que cette fiche
 * s'ouvre, l'onglet UB Invest doit avoir la clé `PROJECT_FROM` : un FAVORI (marque-page) la pose, à glisser une fois dans la barre de favoris du navigateur et à cliquer une fois par onglet
 * UB Invest (la clé vit dans l'onglet : un onglet neuf, une nouvelle journée = un clic). Le favori pose `{"from":"home"}` (le bouton « Retour » de la fiche mène alors à l'accueil) et recharge
 * la page quand elle est déjà sur une fiche bloquée ; sur l'accueil il affiche un message vert. Cliqué ailleurs que sur UB Invest, il le dit et ne fait rien. Le widget ne peut pas poser cette
 * clé lui-même : une page d'un autre site n'écrit pas dans le sessionStorage d'UB Invest.
 * Les deux identifiants sont `programId` et `projectId` de /api/project, que le script envoie (colonnes « ID programme » et « ID projet », `ID_programme` et `ID_projet`) ; le `0` final est le
 * numéro d'onglet (Propriétés). Lus tels que le DERNIER envoi les donne ; sans eux, pas de bouton.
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
  const PROGRAM_COLUMN = 'ID_programme', PROJECT_COLUMN = 'ID_projet';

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

  // ---- La fiche du projet ----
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

  const projectTitleOf = ub => `Ouvre la fiche de ce projet dans UB Invest (programme ${ub.programId}, projet ${ub.projectId}), toujours dans le même onglet « UB Invest ». Si la page reste bloquée : « ? » à côté explique le favori à poser une fois.`
    + (ub.others ? ` ${ub.others + 1} fiches d'UB Invest portent ce nom : la plus citée s'ouvre.` : '');

  // Le bouton, prêt à poser dans une page : '' sans identifiants. `cls` = les classes du bouton de la page qui le porte.
  function projectLinkHtml(ub, cls) {
    if (!ub || !ub.url) return '';
    return `<a class="${esc(cls || '')}" href="${esc(ub.url)}" target="${TARGET}" rel="opener" data-ub-project="${esc(`${ub.programId}/${ub.projectId}`)}" title="${esc(projectTitleOf(ub))}">Fiche UB Invest ↗</a>`;
  }

  // Le favori. Une fonction d'une seule ligne de logique, écrite pour tenir dans une adresse « javascript: » :
  //   1. refuse (message) hors du site d'UB Invest ; 2. pose la clé ; 3. recharge si la page est déjà sur une fiche (bloquée faute de clé) ; 4. sinon dit « prêt » en vert, 3 secondes.
  const BOOKMARKLET = '(function(){'
    + `if(location.hostname!=='${new URL(BASE).hostname}'){alert('Clique ce favori dans l\\u2019onglet UB Invest, pas ici.');return;}`
    + `try{sessionStorage.setItem('PROJECT_FROM','{"from":"home"}');}catch(e){alert('UB Invest : impossible de pr\\u00e9parer cet onglet.');return;}`
    + `if(/#\\/project\\/form\\//.test(location.hash)){location.reload();return;}`
    + `var d=document.createElement('div');d.textContent='Fiches UB Invest pr\\u00eates pour cet onglet \\u2713';`
    + `d.style.cssText='position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#1a7f37;color:#fff;padding:9px 16px;border-radius:8px;font:600 14px sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3)';`
    + `document.body.appendChild(d);setTimeout(function(){d.remove();},3000);`
    + '})();';
  const BOOKMARKLET_URL = 'javascript:' + BOOKMARKLET;

  // Le favori à glisser dans la barre de favoris. Un clic DANS le widget ne fait rien d'utile (le favori vaut dans l'onglet UB Invest) : la page l'arrête et le dit.
  function bookmarkHtml(cls) {
    return `<a class="${esc(cls || '')}" href="${esc(BOOKMARKLET_URL)}" draggable="true" data-ub-bookmark title="À glisser dans ta barre de favoris (Ctrl+Maj+B l'affiche). Un clic ici ne fait rien : clique-le dans l'onglet UB Invest.">UB Invest : fiches</a>`;
  }

  global.CoreUbLink = { BASE, TARGET, FUND_COLUMN, PROGRAM_COLUMN, PROJECT_COLUMN, BOOKMARKLET, BOOKMARKLET_URL, idOf, fundUrl, fundLinkHtml, titleOf, projectUrl, fromLines, projectLinkHtml, projectTitleOf, bookmarkHtml };
})(window);
