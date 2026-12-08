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
- Modèle à imiter : la page Instances (`css/instances.css`). Capture à 1100 px, dépliée, jointe à chaque livraison d'interface.
- **Toute maquette proposée à Antoine est interactive** (cliquable, données fictives, 1100 px), jamais une image statique. Nouvelle page ou refonte : maquette interactive validée avant le code ; un bloc d'une page existante : mini-maquette interactive ; micro-modification : pas de maquette, une capture. Une version live déjà validée par Antoine n'est pas refaite : micro-modifications seulement.

## Tester AVANT de pousser (règle d'Antoine, 07/12/2026 : « on TESTE avant de pousser »)

- Avant tout push sur `main` : `node tests/run-headless.js` complet vert **et** `node tests/run-parcours.js` sans problème (voir `README.md`), le tout avec les polices de la CI (`FONTCONFIG_FILE=/tmp/fonts-ci/fonts.conf`, vérifier `fc-match Inter` → DejaVu).
- **Toute nouvelle fonctionnalité ou correction ajoute ses tests aux fichiers `tests/suite-*.js`** (à rejouer plus tard, pour garantir l'exhaustivité) : un test **général** (la règle, pas seulement le cas signalé), vérifié par mutation (il échoue sur l'ancien code). Une nouvelle suite s'ajoute dans `tests/loader.js`.
- Un cas réel d'Antoine se reproduit d'abord, chaque interaction se clique (y compris revenir en arrière : Échap, Ctrl+Z), une capture à 1100 px avec des données longues est relue avant de livrer.
- Tout ce que le widget écrit seul (démarrage, migration) passe par `applyUserActions(…, { undo: false })` : jamais sur la pile Ctrl+Z.
- Le nom d'un projet à l'écran passe par `CoreUtils.projectName(project)` (acronyme, sinon titre), jamais par un `Acronyme || Projet` recopié.

## Conventions du dépôt

- Travailler sur `main` et pousser sans PR ; `git fetch` / `git pull` avant de pousser (d'autres fils travaillent en parallèle).
- Répondre en français. Chaque correction de bug s'accompagne d'un test de non-régression.
- Modale projet : les validations ne bloquent **qu'à la création** (règle d'Antoine, 07/12/2026 : « en modif c'est juste en orange ») ; en modification, jamais de blocage ni de rouge. Toute nouvelle validation s'ajoute dans `collectIssues()` / `blockingIssue()` de `project-modal.js`, avec une ligne dans `tests/suite-project-modal-edition-jamais-bloquante.js`.
- **Tout bouton qui écrit dans Grist a son test de bout en bout avant d'être poussé** (règle d'Antoine, 08/12/2026 : « je clique, il se passe rien, erreur silencieuse ») : clic → confirmation → la table du mock a changé ET un message visible le dit ; une variante où l'écriture échoue vérifie que l'erreur exacte s'affiche. Aucun refus, aucune exception ne reste silencieux (`failWrite` / `refuseWrite` dans `page-import-historique.js`). Un bouton « Écrire maintenant » n'existe que si « Écrire » écrira vraiment ce dossier. Modèle : `tests/suite-controle-ecrire-bout-en-bout.js` (à compléter pour chaque nouveau type de correctif).
- Classes CSS `in-*` (`css/instances.css`) : `grep` le nom avant de l'utiliser, un homonyme écrase le composant en silence.
