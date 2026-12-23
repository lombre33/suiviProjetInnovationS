# Suivi Projet InnovationS

Widget Grist personnalisé qui sert à suivre, dans un seul écran, les projets du programme InnovationS : de l'instance
qui les sélectionne jusqu'à l'installation des fonds. Il ne contient aucune donnée : tout est lu dans le document Grist
où il est ajouté, et écrit dans ce même document.

C'est du HTML, du CSS et du JavaScript sans framework ni étape de compilation : les fichiers de ce dépôt sont servis tels quels.

## Description : ce que fait le widget (fonctionnalités)

| Page | À quoi elle sert |
|---|---|
| **Finance** | Quatre pages, choisies dans la bande sous l'en-tête : **Dashboard** (montants des financements, consommé (CP / AE) par année, programme et bailleur ; alertes d'échéance), **Import UB Invest**, **Contrôle de gestion** (écarts par OPE, structure d'UB Invest comparée au Dashboard) et **OPE** (type RH / Projet / Reversement de chaque ligne OPE, programme, financeur, % consommé, suppression des lignes vides). |
| **Finance V2** | Nouvelle page Finance, en test à côté de l'actuelle (mêmes données, réglages à part) : un seul tableau, une ligne par OPE, la chaîne budget, attribué, installé, engagé, payé en en-tête, une chose à faire par ligne ; l'arborescence Grist et UB Invest côte à côte ; l'import, le BO et les notes. |
| **Projets** | Tableau Kanban des projets par statut, fiche projet en 5 onglets (général, porteurs, dates et OPE, budget, conventions). |
| **Administratif** | Notifications et conventions de chaque projet, démarches, rédaction de la notification (Publipostage+ imbriqué). |
| ↳ **Installation** (onglet d'Administratif) | Lignes OPE par projet, installation des fonds par lieu (DIESE / autre). |
| ↳ **Moi** (dans la barre d'Administratif) | Les tâches à faire, par personne ou par rôle, avec « Suivant » et « Rédiger » sur la carte. |
| **Instances** | Une page par séance d'instance : ordre du jour, notifications, compte rendu PDF, invitations. |
| **Annuaire** | Personnes, postes et structures. |
| **Imports financiers** | Import UB Invest (totaux par OPE) et import BO (détail des dépenses), avec historique. |

**Annuler / rétablir partout (07/12/2026)** : `Ctrl+Z` annule la dernière modification faite dans le widget (n'importe quelle page), `Ctrl+Y` ou `Ctrl+Maj+Z` la rétablit ; les boutons ↶ ↷ de l'en-tête font de même. Les champs de saisie gardent leur annuler natif. Détail : `docs/grist_usage.md`, « Annuler / rétablir partout ».

L'outil de signature des notifications du Vice-Président est un second widget, livré dans `signature/` (voir `signature/README.md`).

## Configuration dans Grist

1. Ajouter une page avec un widget **personnalisé** dont l'URL est `https://lombre33.github.io/suiviProjetInnovationS/`
   (ou celle de votre propre copie du dépôt, servie en HTTPS).
2. Accepter le niveau d'accès demandé : **accès complet au document (`full`)**.
3. Rien d'autre à configurer : le widget crée lui-même les tables et colonnes dont il a besoin à la première ouverture.

### Niveau d'accès : `full`, et pourquoi

Le widget lit et écrit **plusieurs tables à la fois** (projets, annuaire, postes, instances, lignes OPE, notifications…) et ne se rattache
à aucune table en particulier : les niveaux « lecture de la table liée » ou « lecture seule » ne suffisent donc pas. Il crée et ajuste
aussi des tables et colonnes (voir ci-dessous), ce que seul `full` autorise. Les règles d'accès du document (ACL) restent appliquées par
Grist : une personne qui ne peut pas lire ou écrire une colonne ne le pourra pas non plus à travers le widget, et un message dit alors
précisément ce qui a été refusé (`docs/acces-grist-diagnostic.md`).

### Tables et colonnes attendues

- **Lues et écrites au démarrage** : `Projets`, `Annuaire`, `Postes2`, `Structures`, `Programmes`, `Etablissements`, `Suivi_Instance`, `Lignes_OPE`,
  `Notifications` (liste exacte dans `js/core/grist-api.js`, colonnes par écran dans `js/core/access-expectations.js`).
- **Créées par le widget si elles manquent** (actions de schéma `AddTable` / `AddColumn`, sans jamais rien supprimer de ce qui existe déjà) :
  `Preferences_Widget`, les tables des imports financiers (journal, lots, détail, source), celles de la page Instances (`Instance_*`, `Export_VP`)
  et les colonnes supplémentaires des OPE multiples. Le détail de chaque création est tracé dans le panneau de diagnostic (Alt + Maj + D).
- Une description des tables lues figure dans `docs/grist_usage.md`, et l'export du schéma dans `docs/grist_structure`.

### Données gardées dans le navigateur

Le widget écrit dans le `localStorage` du navigateur : des **préférences d'affichage** (dernier écran ouvert, colonnes masquées, filtres retenus,
mode compact, numéro de la ligne de préférences de l'utilisateur, choix de la table présentée à Publipostage+) et une **copie locale du brouillon de
l'import financier** (les choix en cours, identifiants de lignes compris), écrite en miroir de la table Grist `Import_Brouillon` pour ne rien perdre en
cas de rechargement. Aucun mot de passe, jeton ni identifiant de connexion n'y est conservé ; toutes les clés commencent par `suiviProjetInnovationS:`.
Les préférences partagées entre appareils sont écrites dans la table Grist `Preferences_Widget`.

## Dépendances et appels réseau

- **Aucune dépendance d'exécution à installer** : pas de gestionnaire de paquets, pas de compilation.
- **`grist-plugin-api.js`**, chargé depuis `https://docs.getgrist.com/grist-plugin-api.js` : l'API officielle des widgets Grist.
- **Police Manrope**, hébergée dans le dépôt (`fonts/manrope/`, licence SIL OFL) : aucun appel à un service de polices tiers.
- **pdf-lib 1.17.1** et **pdf.js 4.10.38** dans `signature/vendor/` (outil de signature uniquement), versions épinglées par empreinte SHA-256
  (`signature/vendor/README.md`).
- **Publipostage+**, ouvert en iframe sur `https://lombre33.github.io/publipostageGrist/` pour la rédaction des notifications, et le widget **GFS** du
  document (son URL est lue dans les options de la page Grist) sur la page Instances : dans les deux cas un pont `postMessage` contrôlé, qui ne
  répond qu'à l'iframe qu'il a ouverte et n'accepte que des URL `http(s)`.
- Les fichiers PDF et tableurs que l'utilisateur dépose sont lus **dans le navigateur** ; ils ne sont envoyés à aucun serveur tiers.
- Pour le développement seulement : Playwright 1.56.1 (`package.json`), qui exécute les tests.

## Sécurité

Tout texte venant des données Grist est échappé avant d'être inséré dans la page (`CoreUtils.escapeHtml`) ; le HTML d'un modèle de courriel passe par un
assainisseur à part (`VisaMail.sanitizeHtml`). Les pages ouvertes dans un nouvel onglet coupent le lien avec la fenêtre d'origine.
### Politique de sécurité de contenu (CSP)

`index.html` déclare, dans une balise `<meta http-equiv="Content-Security-Policy">`, ce que la page a le droit de faire. Même si une donnée piégée passait
l'échappement, le navigateur refuserait : d'exécuter un script ou un gestionnaire en ligne, de charger du code ailleurs que dans le dépôt et sur
`docs.getgrist.com` (API des widgets Grist), d'envoyer une requête (`fetch`, XHR, WebSocket, balise) ailleurs que vers `*.numerique.gouv.fr`
et `*.getgrist.com`, d'afficher une image qui ne vient pas du widget, de soumettre un formulaire ou d'ouvrir un `<base>`. Seuls les cadres en `https`
sont permis (Publipostage+, GFS, graphiques), leur adresse venant des options de la page Grist.

- **Autre serveur Grist** que `*.numerique.gouv.fr` / `*.getgrist.com` : les pièces jointes (visionneuse de PDF, envoi de fichier) seraient bloquées.
  Ajouter son hôte à `connect-src`, **dans les trois fichiers qui portent la politique** : `index.html`, `tests/index.html` (même texte, un test le vérifie)
  et `signature/index.html`. Un blocage est signalé par une bulle rouge qui nomme l'hôte (`js/core/csp-report.js`) et reste listé dans la console (`[CSP]`).
- **Image hébergée ailleurs** dans un modèle de courrier : elle n'apparaît pas dans l'aperçu tant que son hôte n'est pas ajouté à `img-src`.
- La suite de tests rejoue tout le widget **sous cette politique** et échoue au moindre blocage (`tests/suite-csp.js`).
- Limites : `script-src` contient `'unsafe-eval'`, car le fichier `grist-plugin-api.js` de Grist fait un `eval` et plante sans (constaté dans le Grist réel le 03/12/2026) ;
  cette permission ne peut pas être limitée à un fichier. Le code du widget n'emploie jamais `eval` (test dans `tests/suite-demarrage-reel.js`). Une balise `<meta>` ne peut pas porter `frame-ancestors` (c'est à Grist de poser les en-têtes de sa page), et une feuille de style en ligne reste permise
  (`style-src 'unsafe-inline'`, car des styles sont posés par le code).

Pour signaler une vulnérabilité, voir [`SECURITY.md`](SECURITY.md) : merci de ne **pas** ouvrir d'issue publique.

## Développement et tests

```bash
npm ci                       # installe Playwright (seule dépendance, de développement)
npx playwright install chromium
npm test                     # = node tests/run-headless.js
node tests/run-headless.js --only=texte   # ne rejoue que les tests dont le titre contient « texte »
```

```bash
npm run parcours             # = node tests/run-parcours.js : ouvre le VRAI index.html à 1100 px, page par page
node tests/run-parcours.js --profile=hostile --page=Import --verbose   # un profil (realiste | hostile | vide | sans-notifications), une page, le détail
node tests/run-parcours.js --theme=sombre   # le thème sombre de Grist (color-scheme + data-grist-appearance posés comme l'API le fait) ; la règle « contraste » tourne dans les deux thèmes
```

Le **parcours** (`tests/run-parcours.js`, ≈ 5 min) complète la suite : pour chaque page il charge un jeu de données qui ressemble au vrai document
(`tests/parcours/data.js` : noms de 150 caractères, références cassées, cellules en erreur, document vide…), applique les contrôles génériques de
`tests/parcours/audit-dom.js` (texte « undefined/NaN », débordement, texte coupé sans `title`, champ en lecture seule dont le texte à copier est coupé à droite, bouton grisé sans explication, couleur hors code orange/bleu/gris,
id en double, projet absent du Kanban…), puis clique chaque bouton, onglet et ligne cliquable à la souris, referme tout à Échap, annule tout à Ctrl+Z et compare les tables.
Il vérifie aussi la règle du **clic molette / Ctrl+clic** : chaque onglet, sous-onglet ou entrée de navigation affiché s'ouvre dans un nouvel onglet sans rien changer ici,
et, en profil « realiste », une entrée de chaque sorte est suivie jusqu'au nouvel onglet (même page, même onglet) ; `tests/suite-new-tab-balayage.js` fait la même chose sur le code.
Ce contrôle ne regarde que la navigation (page affichée, onglet de la barre, entrées affichées reconnues par leurs attributs) et attend avant chaque mesure que l'application ait fini son travail de fond :
`js/app.js` pré-rend les pages cachées « à refaire » pendant les temps morts, à n'importe quel moment d'un parcours (c'était la cause d'un échec intermittent du 08/12/2026, voir `tests/suite-parcours-mesure-nouvel-onglet.js`).
En cas d'échec, le message dit ce qui a changé et à quelle heure ; `--cpu=N` ralentit le processeur N fois pour chercher une panne qui dépend du temps.
Pour retrouver les largeurs de la CI (pas d'Inter, repli DejaVu), lancer avec `FONTCONFIG_FILE=/tmp/fonts-ci/fonts.conf` (voir l'en-tête du script).

`node tests/run-onglet-ub-invest.js` (≈ 10 s) essaie dans un vrai Chromium le lien « ↗ » vers un financement d'UB Invest (`js/core/ub-link.js`, vue Structure du Contrôle de gestion) : un seul onglet nommé « ubinvest » s'ouvre
et change de page à chaque clic, depuis une iframe cloisonnée comme celle de Grist ; le même lien avec `rel="noopener"` en ouvrirait un par clic (contrôle du piège). Il essaie aussi le favori « UB Invest : fiches » (`CoreUbLink.BOOKMARKLET`) qui pose la clé `PROJECT_FROM` dont la fiche d'un projet a besoin : sur un modèle du site, il débloque la fiche, dit « prêt » en vert sur l'accueil, et ne pose rien ailleurs. Aucun vrai site n'est contacté.

Les tests tournent contre un faux Grist (`js/core/virtual-doc.js` et le gabarit de `tests/index.html`) ; ils sont rejoués par GitHub Actions
à chaque push sur `main` (`.github/workflows/`). Chaque correction de bug s'accompagne d'un test de non-régression.

**« Vert » veut dire que toutes les suites ont tourné** (`tests/filet.js`, audit du 15/12/2026, constat E2) : `node tests/run-headless.js` échoue (code 1) si un script plante au chargement, si une suite n'enregistre aucun test, si un
`tests/suite-*.js` n'est pas chargé par `tests/loader.js`, si une suite donne moins de tests que son plancher (`tests/plancher-tests.json`) ou si `--only=` ne trouve rien. Ajouter des tests ne demande rien ; en retirer exprès :
`node tests/run-headless.js --ecrire-plancher`. `--charger-seulement` contrôle ce filet sans jouer un test (≈ 10 s). `node tests/run-filet-test.js` (`npm run filet`, ≈ 2 min, étape de la CI) abîme une copie jetable du dépôt de 15 façons
(erreur à la première ligne d'une suite, suite vide, fichier oublié du chargeur, test retiré…) et vérifie que le lanceur refuse chaque fois. Un test qui mesure la mise en page attend d'abord la fin des mouvements (`settleLayout`, `tests/harness.js`).

**Mise en ligne** : Pages sert la branche `prod`, qui n'avance que sur CI verte (job `publier`) ; voir [`docs/publication.md`](docs/publication.md).

Avant de livrer une interface (page, fenêtre, volet, tableau) : lire [`docs/ui-guidelines.md`](docs/ui-guidelines.md) (lisibilité, budget de densité, checklist de relecture visuelle).

## Organisation du code

```
index.html            page unique du widget (un <script> par module, dans l'ordre de dépendance)
style.css, kanban.css, css/   styles (css/fonts.css : polices hébergées)
js/core/              accès à Grist, état, outils communs, diagnostic d'accès et de performance, classement du Kanban (kanban-status.js)
js/components/        modales (projet, personne, poste, OPE, structure), listes déroulantes, bulles d'aide
js/pages/             une page par écran (+ la logique pure de chacune, testée à part : *-logic.js)
signature/            second widget : signature des notifications par le Vice-Président
fonts/                police Manrope (WOFF2) et sa licence
docs/                 structure Grist, accès, performance, spécification, guide d'interface (ui-guidelines.md)
tests/                suites de non-régression (suite-*.js) et lanceur headless
VERSION.md            historique des versions
```

## Licence et contact

© 2026 lombre33. Ce widget est diffusé sous **licence publique de l'Union européenne (EUPL) v. 1.2**, dont le texte officiel figure dans [`LICENSE`](LICENSE)
(*Licensed under the EUPL*). Les composants tiers gardent leur propre licence : Manrope (SIL OFL 1.1, `fonts/manrope/OFL.txt`), pdf-lib (MIT) et
pdf.js (Apache 2.0) dans `signature/vendor/`.

Pour signaler une vulnérabilité : [`SECURITY.md`](SECURITY.md). Pour toute autre question : https://github.com/lombre33/suiviProjetInnovationS/issues.
