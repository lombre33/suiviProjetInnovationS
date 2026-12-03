# Suivi Projet InnovationS

Widget Grist personnalisé qui sert à suivre, dans un seul écran, les projets du programme InnovationS : de l'instance
qui les sélectionne jusqu'à l'installation des fonds. Il ne contient aucune donnée : tout est lu dans le document Grist
où il est ajouté, et écrit dans ce même document.

C'est du HTML, du CSS et du JavaScript sans framework ni étape de compilation : les fichiers de ce dépôt sont servis tels quels.

## Description : ce que fait le widget (fonctionnalités)

| Page | À quoi elle sert |
|---|---|
| **Dashboard** | Montants des financements, consommé (CP / AE) par année, programme et bailleur ; alertes d'échéance, contrôle de gestion par OPE. |
| **Projets** | Tableau Kanban des projets par statut, fiche projet en 5 onglets (général, porteurs, dates et OPE, budget, conventions). |
| **Administratif** | Notifications et conventions de chaque projet, démarches, rédaction de la notification (Publipostage+ imbriqué). |
| **Installation des fonds** | Lignes OPE par projet, installation des fonds par lieu (DIESE / autre). |
| **To Do** | Les tâches à faire, par personne ou par rôle. |
| **Instances** | Une page par séance d'instance : ordre du jour, notifications, compte rendu PDF, invitations. |
| **Annuaire** | Personnes, postes et structures. |
| **Imports financiers** | Import UB Invest (totaux par OPE) et import BO (détail des dépenses), avec historique. |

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
Pour signaler une vulnérabilité, voir [`SECURITY.md`](SECURITY.md) : merci de ne **pas** ouvrir d'issue publique.

## Développement et tests

```bash
npm ci                       # installe Playwright (seule dépendance, de développement)
npx playwright install chromium
npm test                     # = node tests/run-headless.js
node tests/run-headless.js --only=texte   # ne rejoue que les tests dont le titre contient « texte »
```

Les tests tournent contre un faux Grist (`js/core/virtual-doc.js` et le gabarit de `tests/index.html`) ; ils sont rejoués par GitHub Actions
à chaque push sur `main` (`.github/workflows/`). Chaque correction de bug s'accompagne d'un test de non-régression.

## Organisation du code

```
index.html            page unique du widget (un <script> par module, dans l'ordre de dépendance)
style.css, kanban.css, css/   styles (css/fonts.css : polices hébergées)
js/core/              accès à Grist, état, outils communs, diagnostic d'accès et de performance
js/components/        modales (projet, personne, poste, OPE, structure), listes déroulantes, bulles d'aide
js/pages/             une page par écran (+ la logique pure de chacune, testée à part : *-logic.js)
signature/            second widget : signature des notifications par le Vice-Président
fonts/                police Manrope (WOFF2) et sa licence
docs/                 structure Grist, accès, performance, spécification
tests/                suites de non-régression (suite-*.js) et lanceur headless
VERSION.md            historique des versions
```

## Licence et contact

© 2026 lombre33. Ce widget est diffusé sous **licence publique de l'Union européenne (EUPL) v. 1.2**, dont le texte officiel figure dans [`LICENSE`](LICENSE)
(*Licensed under the EUPL*). Les composants tiers gardent leur propre licence : Manrope (SIL OFL 1.1, `fonts/manrope/OFL.txt`), pdf-lib (MIT) et
pdf.js (Apache 2.0) dans `signature/vendor/`.

Pour signaler une vulnérabilité : [`SECURITY.md`](SECURITY.md). Pour toute autre question : https://github.com/lombre33/suiviProjetInnovationS/issues.
