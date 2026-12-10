# Consignes pour les sessions de développement

Widget Grist en HTML/CSS/JS sans framework ni build (voir `README.md`). Tests : `node tests/run-headless.js`.

## Interface : lisible d'abord (règle d'Antoine, 07/12/2026)

L'interface EST la fonctionnalité : une première version « brouillonne, illisible pour un humain » n'est pas livrée.
**Avant de coder ou de livrer toute page, fenêtre, volet ou tableau, lire `docs/ui-guidelines.md`** et passer sa checklist (§10).
L'essentiel :

- Un écran se lit en trois temps : **où est le problème** (une ligne de puces) → **lequel** (un tableau, une ligne = un fait) → **quoi faire** (une action par ligne, à droite).
- Chaque information n'est dite **qu'une fois** à l'écran ; le détail d'une ligne est une liste (sujet · constat · action), jamais un paragraphe.
- Budget par écran : ≤ 5 tailles de police, ≤ 4 couleurs de texte, ≤ 2 pastilles par ligne, pastille ou bouton ≤ 3 mots, aucun paragraphe de plus de 2 lignes (le long va dans une bulle « ? »).
- **Zéro impasse (règle d'Antoine, 08/12/2026)** : aucun message de refus ou d'alerte sans bouton qui règle le problème (supprimer avec confirmation, « Retirer du projet », « Réessayer »…) ; « Compris » ne règle rien. Garde-fous : `tests/suite-zero-impasse.js` et la règle `impasse` du parcours (`docs/ui-guidelines.md` §8).
- **Libellés des écarts et boutons de correctif (règle d'Antoine, 08/12/2026 : « « garder grist : [acronyme] » ou « prendre l'import [acronyme] », c'est encore le même retour »)** : deux côtés, toujours « Grist » et « UB Invest » (jamais « l'export » ni « l'import » comme côté) ; un bouton qui choisit un côté dit d'où vient la valeur, « Garder Grist : X » / « Prendre UB Invest : Y » ; un écart dit en une phrase ce qui diffère et de quel côté ; jamais « Choix à faire », « À la main », « Automatique » ni un correctif sans bouton. **Tout libellé de ce genre s'écrit dans `js/core/labels.js` (`CoreLabels`)**, jamais à la main dans une page (détail : `docs/ui-guidelines.md` §12 ; garde-fous : `tests/suite-libelles-clairs.js`, règle `libelle` du parcours).
- **Menus et panneaux déroulants : un clic ailleurs et Échap les ferment (règle d'Antoine, 10/12/2026 : « le panneau Anomalies ne se ferme pas quand on clique ailleurs »)** : tout bouton qui ouvre un menu, une bulle ou un panneau porte `aria-haspopup` + `aria-expanded`, et la page l'écoute sur le **document** (clic en capture + Échap), jamais seulement dans sa propre zone (un clic sur l'en-tête, le sous-header ou le fond doit aussi le fermer, focus ou non sur la page). Un panneau plein écran (`aria-modal`) a son voile qui se ferme au clic. Garde-fous : `tests/suite-clic-exterieur.js` (balaie tous les `[aria-haspopup]` de chaque page) et la règle `menu-ouvert` du parcours (vrai navigateur).
- Modèle à imiter : la page Instances (`css/instances.css`). Capture à 1100 px, dépliée, jointe à chaque livraison d'interface.
- **Toute maquette proposée à Antoine est interactive** (cliquable, données fictives, 1100 px), jamais une image statique. Nouvelle page ou refonte : maquette interactive validée avant le code ; un bloc d'une page existante : mini-maquette interactive ; micro-modification : pas de maquette, une capture. Une version live déjà validée par Antoine n'est pas refaite : micro-modifications seulement.

## Navigation : clic molette / Ctrl+clic PARTOUT (règle d'Antoine du 30/11, rappelée le 08/12/2026 : « on n'oublie ENCORE des consignes, c'est maladif »)

**Toute entrée de navigation du widget s'ouvre dans un nouvel onglet du navigateur au clic molette ou Ctrl/Cmd/Maj + clic**, et le nouvel onglet retrouve la même page, la même sous-page et le même onglet : onglets de la barre, entrées du sous-header Finance (Dashboard, Import UB Invest, Contrôle de gestion, OPE, Plan d'engagement, RH, y compris leur copie dans la barre du contrôle), et **tout onglet, sous-onglet ou vue d'une page** (UB Invest / BO, Montants / Structure, Notifications / Conventions, Annuaire, filtres en forme d'onglets…). Les onglets d'une fenêtre (fiche projet, diagnostic) en sont exemptés : une fenêtre n'est pas une page.

- **Ajouter un onglet = l'inscrire au registre dans le même commit** : une ligne `{ view, attr }` dans `NavHistory.TAB_GROUPS` (`js/core/nav-history.js`, suivi aussi par les flèches ‹ ›) ou dans `NewTab.EXTRA_TABS` (`js/core/new-tab.js`) ; le bouton porte un attribut `data-…-tab="valeur"` et marque l'onglet en cours (`aria-selected` ou `aria-pressed`). Rien d'autre à câbler : les clics, l'infobulle « Clic molette ou Ctrl+clic : ouvrir dans un nouvel onglet » et la reprise au démarrage sont génériques (`js/app.js`).
- **Garde-fous qui échouent si on l'oublie** : `tests/suite-new-tab-balayage.js` (lit index.html et tous les scripts : tout `role="tab"`, classe `…-tab` ou attribut `data-…-tab` / `data-…-view` doit être inscrit) et le **parcours** (`tests/run-parcours.js`, kind `nouvel-onglet` : repère les onglets réellement affichés, leur fait un Ctrl+clic puis suit une entrée de chaque sorte jusqu'au nouvel onglet). Un correctif ou une page neuve ne passe pas sans eux au vert.

## Tester AVANT de pousser (règle d'Antoine, 07/12/2026 : « on TESTE avant de pousser »)

- Avant tout push sur `main` : `node tests/run-headless.js` complet vert **et** `node tests/run-parcours.js` sans problème (voir `README.md`), le tout avec les polices de la CI (`FONTCONFIG_FILE=/tmp/fonts-ci/fonts.conf`, vérifier `fc-match Inter` → DejaVu).
- **Toute nouvelle fonctionnalité ou correction ajoute ses tests aux fichiers `tests/suite-*.js`** (à rejouer plus tard, pour garantir l'exhaustivité) : un test **général** (la règle, pas seulement le cas signalé), vérifié par mutation (il échoue sur l'ancien code). Une nouvelle suite s'ajoute dans `tests/loader.js`.
- Un cas réel d'Antoine se reproduit d'abord, chaque interaction se clique (y compris revenir en arrière : Échap, Ctrl+Z), une capture à 1100 px avec des données longues est relue avant de livrer.
- Tout ce que le widget écrit seul (démarrage, migration) passe par `applyUserActions(…, { undo: false })` : jamais sur la pile Ctrl+Z.
- Le nom d'un projet à l'écran passe par `CoreUtils.projectName(project)` (acronyme, sinon titre), jamais par un `Acronyme || Projet` recopié.

## UB Invest est le référentiel : jamais réécrit, jamais déformé (règle d'Antoine, 10/12/2026 : « tu ne le ré-écris JAMAIS JAMAIS JAMAIS »)

- **Le côté « UB Invest » n'affiche que ce que le DERNIER envoi du script contient, tel quel.** Chaque envoi pousse TOUTES ses lignes dans `Import_Financements`, qui garde les envois côte à côte : seules les lignes du dernier envoi valide (`ImportLotsLogic.activeRows`) sont lues, partout (contrôle, Dashboard, import, OPE). Une ligne d'un envoi plus ancien (variante de ligne budgétaire, projet renommé, ligne disparue) n'est plus UB Invest ; avant ce correctif, OPE-2026-0728 (un seul financement de 67 500 €) était lue trois fois (202 500 €).
- **Le widget n'écrit jamais dans `Import_Financements`** hors l'ajout des envois tels quels, `Lot` et `Retire_de_la_file` : `js/core/source-guard.js` refuse toute autre action au point d'entrée unique (`docApi.applyUserActions`) ; `tests/suite-source-guard.js` balaie le code et échoue sur un nouveau chemin d'écriture.
- Le total UB Invest d'un projet = le total de la ou des lignes OPE rattachées au projet, tel qu'UB Invest le donne ; aucune règle de calcul (déduplication, prorata…) ne s'invente sans l'accord d'Antoine (cause et correction en deux phrases, avant de coder).

## Conventions du dépôt

- Travailler sur `main` et pousser sans PR ; `git fetch` / `git pull` avant de pousser (d'autres fils travaillent en parallèle).
- Répondre en français. Chaque correction de bug s'accompagne d'un test de non-régression.
- Modale projet : les validations ne bloquent **qu'à la création** (règle d'Antoine, 07/12/2026 : « en modif c'est juste en orange ») ; en modification, jamais de blocage ni de rouge. Toute nouvelle validation s'ajoute dans `collectIssues()` / `blockingIssue()` de `project-modal.js`, avec une ligne dans `tests/suite-project-modal-edition-jamais-bloquante.js`.
- **Tout bouton qui écrit dans Grist a son test de bout en bout avant d'être poussé** (règle d'Antoine, 08/12/2026 : « je clique, il se passe rien, erreur silencieuse ») : clic → confirmation → la table du mock a changé ET un message visible le dit ; une variante où l'écriture échoue vérifie que l'erreur exacte s'affiche. Aucun refus, aucune exception ne reste silencieux (`failWrite` / `refuseWrite` dans `page-import-historique.js`). Un bouton « Écrire maintenant » n'existe que si « Écrire » écrira vraiment ce dossier. Modèle : `tests/suite-controle-ecrire-bout-en-bout.js` (à compléter pour chaque nouveau type de correctif).
- **Un correctif ÉCRIT dans Grist, il n'ouvre rien (règle d'Antoine, 10/12/2026 : « mêmes erreurs chaque jour »)** : dans l'import et le contrôle de gestion, jamais « Ouvrir… », « Ouvrir la fiche » ni la modale projet (ses champs obligatoires ne s'appliquent pas à un import) ; un clic, une écriture, un message, annulable. Un « Ouvrir » n'existe que si le widget ne peut vraiment pas écrire, avec sa raison à côté (`cannotWrite`). Le nom d'UB Invest se compare à l'ACRONYME de Grist, jamais au titre complet. Garde-fou : `tests/suite-controle-aucune-fenetre.js` (ajouter la situation de tout nouveau correctif) et la règle `ouvrir` du parcours.
- Classes CSS `in-*` (`css/instances.css`) : `grep` le nom avant de l'utiliser, un homonyme écrase le composant en silence.
