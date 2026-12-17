# Règles d'accès Grist : pourquoi un élément ne s'affiche pas (24/11/2026)

Quand un administrateur pose des règles d'accès dans Grist (« Règles d'accès » du document), le widget ne reçoit plus
que ce que Grist autorise au compte connecté. **Grist ne signale presque rien** : une table refusée lève une erreur, mais une
ligne cachée par une règle « par ligne » ou une colonne cachée par une règle « par colonne » disparaît simplement des
données. Le résultat à l'écran : une liste vide, un porteur affiché « 12 », un projet absent du Kanban, un consommé trop bas.

`js/core/access-diagnostic.js` (`window.CoreAccess`) rend ces situations lisibles, partout dans le widget, **sans aucun appel
Grist de plus au démarrage** (règle de `docs/performance.md`).

## Ce que voit l'utilisateur

| Où | Quoi |
| --- | --- |
| En-tête, à droite du nom du widget | Pastille ⚠ + nombre de points à vérifier. **Masquée** tant qu'il n'y a aucun problème. Infobulle : la liste, clic : le détail. |
| Fin de la barre de filtres de chaque page (Kanban, Administratif, Installation, To Do, Dashboard, Annuaire) | Même pastille, limitée aux problèmes qui touchent cette page. Aucune ligne ajoutée. |
| Toast d'erreur après une écriture ratée | « Échec de l'écriture : Modification refusée par une règle d'accès de Grist sur la table Notifications. Cliquez pour le détail. » Infobulle = explication complète, clic = ouvre le panneau. |
| Bandeau d'erreur d'une modale (projet, OPE, personne, poste) | Titre + détail repliable « Pourquoi, et que vérifier » (replié : aucune place prise). |
| Champ référence, carte, étiquette | « Personne (id 12) non lisible » au lieu du numéro brut, avec la raison probable en infobulle. |
| Alt+Maj+D, onglet **Accès** | Le rapport complet (copiable) : tables lues (OK / REFUSÉE / ABSENTE), colonnes manquantes, références pendantes, contrôles par page, identité, journal des refus. Bouton **Tester les accès**. |

## Ce qui est expliqué

Pour chaque cas : **Où** (table, ligne, colonnes écrites), **Pourquoi**, **Conséquence dans le widget** (les pages qui lisent
la table, d'après `js/core/access-expectations.js`), **À vérifier** (où regarder dans Grist, « Voir en tant que »), **Message de Grist** tel quel.

- **Écriture ou lecture refusée par une règle** : `Blocked by table|column read|update|create|delete|structure access rules`
  (texte réel de grist-core), `Blocked by access rules: 'X' actions need full access`, `Only owners…`, `No write access, document is read-only`,
  `document needs reload`, `Access not granted. Current access level …` (niveau d'accès du widget), pièces jointes, colonne formule, table verrouillée.
- **Table absente**, **colonne absente** (renommée, supprimée, ou cachée : le diagnostic distingue « connue du schéma mais non envoyée » de « introuvable »).
- **Table lue mais vide** (Projets, Annuaire) : vide, ou toutes les lignes cachées.
- **Référence non résolue** (porteur, programme, ligne OPE, poste, structure, établissement, instance) : ligne cachée par une règle par ligne, ou supprimée.
- **Contrôles propres à une page** : Kanban (projets rangés dans la colonne « À classer », avec la cause : `Statut_Macro` absent, masqué, en erreur, vide ou inconnu ; la table `Notifications` retirée n'est pas comptée comme un problème d'accès), Dashboard (lignes OPE ou
  programmes cachés : consommé sous-estimé, projets « Sans programme »), Installation (ligne OPE ou structure illisible : pas de fausse alerte « OPE à compléter »),
  Annuaire (poste illisible : pas de fausse alerte « personne sans poste »).
- **Identité** (page To Do) : adresse introuvable (ligne-sonde, écriture dans `Preferences_Widget` refusée, formule `user.Email`), adresse sans fiche
  Annuaire (colonne `Email` cachée ? ligne cachée par une règle ?). L'adresse est **masquée** dans le rapport (`al***@domaine.fr`).

## Comment c'est fait (sans appel de plus)

1. `CoreGrist.ready()` appelle `CoreAccess.instrument(docApi)` : `fetchTable` et `applyUserActions` sont enveloppés **en place**. L'enveloppe
   transmet l'appel et **rend la promesse d'origine** (même objet, aucun tour de plus : l'ordre des continuations de l'appelant ne change pas, certains
   tests en dépendent). L'enregistrement se fait sur une branche à part ; une erreur est annotée d'une propriété **non énumérable** `gristAccess`
   `{op, table, actions}` (jamais dans un JSON ni un message).
2. `fetchRaw` (CoreGrist) note, pour chaque table lue, le nombre de lignes et **les colonnes reçues** : comparées aux attentes de
   `js/core/access-expectations.js` (`CoreAccess.expect(table, colonnes, {label, effect})`), elles disent quelle colonne manque et quel écran en souffre.
3. Les références pendantes se calculent à la demande (affichage de la pastille, ouverture du panneau) à partir des tables déjà en mémoire et des types
   de colonnes déjà connus (`CoreGrist.columnTypes`).
4. **Tester les accès** (bouton du panneau, jamais automatique) relit chaque table du widget, `Preferences_Widget` et les métadonnées, puis lit
   `_grist_ACLResources` / `_grist_ACLRules` (réservé aux propriétaires : sinon le dit). Les règles lues complètent « À vérifier » avec la règle probable.

## Pour développer

- Une écriture qui peut échouer : `CoreUtils.toastFailure(err, 'Échec de …', { what: 'ce que faisait l\'utilisateur', table })` (toast) ou
  `CoreUtils.showErrorBox(elementErreur, err, 'Enregistrement impossible', { what, table })` (modale). Jamais `err.message` brut.
- Un texte qui doit contenir la raison d'une erreur : `CoreUtils.failureReason(err, { op: 'read', table })`.
- Une erreur du widget qui en enveloppe une de Grist : `Object.assign(new Error('…'), { cause: err })` (le classement suit `cause`).
- Une référence qu'une page ne sait pas résoudre : `CoreAccess.unresolvedRef(table, id, 'Personne')` → `{label, title}` (jamais le numéro brut, jamais « Aucune … »
  qui ferait croire à un oubli de saisie). Une valeur texte (liste de choix) reste telle quelle : `unresolvedRef` renvoie `null`.
- Un nouvel écran qui lit une colonne dont l'absence casse l'affichage : la déclarer dans `js/core/access-expectations.js` (le test
  « attentes déclarées » vérifie que chaque colonne citée figure dans le code de l'écran).
- Un contrôle propre à un écran : `CoreAccess.addCheck('Kanban', () => [{ headline, effect: [], detail, level, table }])` (calculé à la demande, sans appel Grist).
- Un test qui simule un refus : faire échouer `docApi.fetchTable` / `applyUserActions` avec le **message réel de Grist** (voir `tests/suite-access-diagnostic.js`).

## Page Instances : accès par étape (04/12/2026)

La page n'a **aucun verrou par rôle** : ce sont les règles d'accès de Grist qui décident. Mais elle s'ouvrait « tout ou rien » : la création des tables propres à la page
(`Instance_Invites`, `Instance_Points`, `Instance_Relectures`, `Instance_Validations`, `Export_VP`) est tentée pour toute table qui n'est pas **listée**, donc aussi pour une table
**cachée** par une règle d'accès ; le refus de Grist faisait tomber toute la page (« Page Instances indisponible »), la relecture des notifications comprise.

Désormais (`D.ensureSchema` rend les refus au lieu de lever, `fetchAll` retient l'échec de chaque table, `computeAccess` dans `page-instances.js`) :

- Seules **`Instances`** et **`Suivi_Instance`** sont indispensables (sans elles, ni instance ni séance à montrer) : illisibles, la page entière affiche l'explication de Grist.
- Une table propre à la page illisible ne gêne que **les étapes qui la lisent** (`InstancesLogic.stepTables`). L'étape affiche « Cette étape lit une table que votre compte ne peut
  pas lire », la table nommée, la raison (illisible, ou jamais créée et création refusée) et le détail repliable du diagnostic d'accès ; la vue d'ensemble ajoute une ligne qui nomme
  les tables et les étapes concernées (leurs chiffres valent 0). Les autres étapes restent ouvertes.
- « Valider l'étape » est grisé **avec la raison** quand `Instance_Validations` est illisible.

| Étape | Tables propres à la page qu'elle lit |
|---|---|
| Ordre du jour | `Instance_Points`, `Instance_Invites` (conflits de disponibilité) |
| Invités, Mail d'invitation | `Instance_Invites`, `Instance_Points` |
| Cellule op | `Instance_Points` |
| Compte rendu | `Instance_Relectures` (le texte vit dans GFS, relié à `Suivi_Instance`) |
| Envoi du CR | aucune (la date est dans `Suivi_Instance`) |
| Notifications, vue **Relecture & envoi** | `Instance_Points` seulement (les projets de la séance : `Instance_Points.Projets` ; colonnes `Seance`, `Projets`, `Ordre`, `Duree_min`) |
| Notifications, vue **Suivi** | `Instance_Points`, `Export_VP` |
| Validation des étapes (cases cochées, bouton Valider) | `Instance_Validations` |

**Pour ouvrir la relecture des notifications à un profil sans lui ouvrir le reste :** lui laisser en **lecture** `Instances`, `Suivi_Instance`, `Instance_Points` (au moins les colonnes
ci-dessus) ainsi que `Projets`, `Notifications`, `Annuaire` ; `Instance_Invites`, `Instance_Relectures`, `Instance_Validations` et `Export_VP` peuvent rester fermés. Limite : l'ordre du jour
et la cellule op lisent aussi `Instance_Points` ; le widget ne connaît pas le rôle de la personne, il ne peut donc pas les lui cacher (seules les colonnes de `Instance_Points` se
restreignent côté Grist, et le diagnostic d'accès — Alt+Maj+D — signale alors la colonne absente). Tests : `tests/suite-instances-acces.js`.

## « Créer un projet » : droits manquants dits d'avance, saisie gardée en brouillon (15/12/2026)

Antoine a reçu « Création de ligne refusée par une règle d'accès de Grist sur la table Projets » **après** toute sa saisie. Deux réponses, dans l'en-tête de la fenêtre (aucune ligne de plus) :

- **Droits manquants, avant la saisie.** Grist n'offre aucun essai à blanc (les règles ne se lisent qu'en propriétaire, jamais en « Voir en tant que »), et une ligne d'essai écrite puis retirée serait une écriture de plus dans un
  document financier (historique, webhooks). Le widget retient donc ce qu'il a **vu** : un refus de création dans `Projets` (ou d'ajout de colonnes, de modification d'une ligne OPE) est gardé avec sa date dans le navigateur
  (`js/core/rights.js`, branché sur `CoreAccess.onWrite`) et annoncé à l'ouverture suivante, pastille orange « N droits manquants » (ligne par droit, date, « Droit obtenu », « Copier la demande », « Voir les droits »).
  Une écriture du même droit qui réussit l'efface seule. S'y ajoutent les tables que la fiche doit lire (`Programmes`, `Annuaire`, `Suivi_Instance`) quand Grist en **refuse la lecture** ; une table vide ou absente n'est pas un droit manquant.
- **Brouillon au fil de l'eau** (`js/core/drafts.js`, `js/components/project-draft-ui.js`). Dès le premier élément saisi : copie dans le navigateur (synchrone, marche sans aucun droit), puis ligne de la table `Brouillons_Projets` créée par
  le widget au premier brouillon (`Cle`, `Auteur` = formule d'évènement `user.Email`, `Titre`, `Donnees` JSON, `Modifie`, `Refus`), pour le retrouver depuis un autre ordinateur, « par user ». Un refus de Grist (pas de droit de créer
  la table) ne perd rien et n'est jamais retenté en boucle (une tentative par session, « Brouillon local » + la raison, clic pour réessayer). Menu « Brouillons N » : Reprendre (champs, personnes, budget, cartes OPE, onglet), supprimer (annulable).
  Une fiche ouverte puis refermée sans rien saisir ne laisse rien ; en modification, jamais de brouillon ; un projet créé supprime le sien ; un refus de Grist le garde avec sa raison.
- **Le message de refus porte ses boutons** (zéro impasse) : « Réessayer », et pour un refus de droits « Copier la demande » (message prêt à envoyer à la personne qui gère les droits) et « Voir les droits ».
- Toutes les écritures du brouillon passent par `applyUserActions(…, { undo: false })`, dans `Brouillons_Projets` seulement ; la table est silencieuse dans le diagnostic (aucun ⚠) et hors pile Ctrl+Z.

Tests : `tests/suite-brouillon-droits.js` (module, fenêtre, droits, boutons, menus, garde-fous de code).

## Accès et envois : ce que fait le widget des jetons, des clés et des adresses (audit, lot 4, 17/12/2026)

- **Jetons d'accès (`CoreAttachments`)** : un fichier se LIT avec un jeton en lecture seule d'abord (sonde HEAD sans cookie ; la visionneuse tente directement le GET), pour qu'un jeton d'écriture
  ne reste pas dans une adresse que le navigateur garde. Grist plafonne un jeton `readOnly:true` au rôle Lecteur : une règle d'accès qui limite la pièce jointe à Éditeur/Propriétaire (le cas du
  document d'Antoine) répond 401/403/404, et le widget retombe sur le jeton qui porte le vrai rôle, comme avant (choix retenu pour le fichier pendant dix minutes). Le jeton complet sert aussi à
  téléverser. Reste voulu : là où la règle l'exige, une adresse porte encore le jeton complet ; les widgets imbriqués (GFS, publipostage+) reçoivent par le pont un jeton non plafonné (GFS écrit les PDF).
- **Mémoire du navigateur** : le widget est servi depuis une seule origine pour tous les documents ; toute clé passe par `CoreUtils.storageGet/Set/Remove` (clé `nom:<identifiant du document>`, lu au
  démarrage par `resolveDocumentKey`). La mémoire d'avant (sans document) est reprise une seule fois par le premier document ouvert. La ligne de préférences retenue (`findCachedPrefsRow`) n'est
  reprise que si son adresse est celle de la personne.
- **Adresses des widgets imbriqués** : `CoreEmbed` (`js/core/embed-hosts.js`) : seuls `lombre33.github.io`, l'origine du widget et localhost. Une adresse refusée est dite dans la console.
- **Envois du script** : un envoi complet et sans doublon compte tout de suite (choix d'Antoine) ; incomplet ou doublé (plus de lignes que d'annoncées, ou deux lignes identiques), il est mis de côté
  avec son motif et « Refuser ».

## Bon à savoir côté Grist

- La modale projet réécrit **toutes** les colonnes à l'enregistrement : une seule colonne en lecture seule pour un rôle suffit à refuser tout l'enregistrement
  (le message le dit quand plus de 12 colonnes sont écrites). Si un rôle doit modifier un projet, ne lui retirer le droit d'écriture d'aucune colonne de `Projets`.
- Le widget crée lui-même ses tables et colonnes (préférences, instances, colonnes OPE 2 à 4…) : cela demande « Modifier la structure ». Un propriétaire qui ouvre
  le widget une fois crée ce qui manque.
- « Voir en tant que » (menu Partager de Grist) est la meilleure vérification : le widget affiche alors exactement ce que Grist autorise à cette adresse, et la pastille ⚠ se met à jour.
