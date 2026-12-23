# Tables Grist utilisées par le widget

Ce document fait le pont entre `docs/grist_structure` (export brut du schéma Grist,
réduit aux 8 tables du widget) et le code de `js/`. Il répond à une seule question :
**quelles colonnes le widget lit-il et écrit-il réellement aujourd'hui ?**

Aucune donnée métier ni règle d'accès (ACL) ne figure ici : uniquement des noms de
tables, de colonnes et leurs types.

Vérifié le 18 septembre 2026 contre `docs/grist_structure` et les modules
`js/core/grist-api.js`, `js/pages/page-projets.js`, `js/components/project-modal.js`,
`js/components/person-modal.js`, `js/components/poste-modal.js`.

## Tables chargées

`CoreGrist.loadAllTables()` (`js/core/grist-api.js`) appelle `docApi.fetchTable()` sur
neuf noms. Les huit premiers correspondent exactement aux huit tables de
`docs/grist_structure` :

| Table | Rôle dans le widget |
| --- | --- |
| `Projets` | source du Kanban et de la fiche projet (lecture **et** écriture) |
| `Annuaire` | porteurs, VP porteur, accompagnateur ; fiche Personne (lecture **et** écriture) |
| `Postes2` | poste rattaché à une personne ; fiche Poste (lecture **et** écriture) |
| `Structures` | structure d'un poste et filtrage des tutelles possibles (lecture) |
| `Programmes` | programme d'un projet, filtre du Kanban (lecture) |
| `Etablissements` | tutelle/employeur d'un poste, partenaires de convention (lecture) |
| `Suivi_Instance` | instance rattachée à un projet, filtre du Kanban (lecture) |
| `Lignes_OPE` | ligne OPE d'un projet (lecture ; création depuis la modale projet, modification depuis la page Installation des fonds) |

Le neuvième nom, `Etablissement` (au singulier), **n'existe pas dans le schéma**. Le
chargement échoue silencieusement (`loadAllTables()` intercepte l'erreur et renvoie un
tableau vide) et tout le code retombe sur `Etablissements`. C'est un reliquat sans
effet, pas une table manquante dans la documentation.

`Instances` est référencée par `Suivi_Instance.Instance` et sert de repli dans
`page-projets.js` (`valueLabel(..., 'Instances', ['Instances'])`), mais cette table
n'est jamais chargée : ce repli est donc toujours vide, l'étiquette d'instance vient en
pratique de la formule `Suivi_Instance.Nom`. Les autres tables citées par les formules
de l'export — `Notifications`, `Suivi_Descisions_Instances`, `Grands_Programmes`,
`Lieux`, `PUI_SousActions`, `Departement_de_Recherche`, `Institut_CNRS`,
`Suivi_Calendrier_AAP_Programme` — sont hors périmètre du widget : il n'en lit ni les
lignes ni les colonnes, seulement les valeurs déjà calculées côté Grist.

Les tables sont chargées en parallèle (`Promise.all`), contrairement à ce que laisse
entendre la note « Chargement séquentiel des tables → paralléliser » de `docs/SPEC.mdd`.

## Règles d'accès Grist (24/11/2026)

Les colonnes ci-dessous sont celles que chaque écran **attend** ; si un rôle ne les reçoit pas (règle d'accès par colonne), l'écran s'affiche vide ou incomplet sans erreur.
`js/core/access-expectations.js` tient la liste, par écran, de ce qui est lu ; `docs/acces-grist-diagnostic.md` explique les messages détaillés, la pastille ⚠ et l'onglet « Accès »
d'Alt+Maj+D (Tester les accès, règles lues, références non lisibles, identité).

## Mesure des colonnes de Projets (24/11/2026)

Alt+Maj+D, onglet **Colonnes**, bouton **Mesurer les colonnes de Projets** (`js/core/column-audit.js`, chargé seulement à ce clic, jamais au
démarrage). **Lecture seule** : sept lectures de métadonnées (`_grist_Tables`, `_grist_Tables_column`, vues, sections, champs, règles d'accès), la table
`Projets` et les modèles Publipostage+ ; rien n'est écrit, aucune valeur de projet n'est gardée. Pour chaque colonne : combien de projets la remplissent,
quelles colonnes du document la citent dans une formule (et si ce « miroir » est lui-même repris par un modèle, une vue ou une autre formule), quels
modèles Publipostage+ écrivent son nom, dans combien de vues Grist elle s'affiche (données brutes exclues), quelles règles d'accès la visent. Le rapport
se range en A (jamais remplie, rien ne la cite), B (remplie, rien ne la cite : données à archiver d'abord), C (formules que rien ne reprend) et D
(jamais remplie mais citée). Un compte qui n'est pas propriétaire ne lit pas les règles d'accès : le rapport le dit. Une mention dans un commentaire de formule
compte comme une citation (le sens d'erreur sûr : on garde ce qu'on ne sait pas écarter). Le widget ne supprime jamais rien.

## Prolongation ou réattribution sans projet parent (14/12/2026)

Antoine (14/12) : « un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé : ça devrait être une anomalie. » Règle (`js/pages/parent-check-logic.js`, `ParentCheck`) : une ligne de Projets de
Type **Prolongation** ou **Réattribution** dont `Projet_Parent_le_cas_echeant_` est vide, pointe sur elle-même ou sur une ligne disparue est sans parent. Une ligne « Ingénierie renouvellement » n'en fait PAS partie (les postes
d'ingénierie sont saisis seuls). Les lignes de même nom sans parent forment un groupe, réglé d'un geste. Comme un doublon, c'est une anomalie **posée sur la ligne** (jamais un écran à part, `js/pages/parent-check-ui.js`) :
pastille orange « Sans parent » + phrase du détail + boutons qui **écrivent tout de suite**, sans fenêtre : **Rattacher à X** (la ligne initiale de même nom existe), **Rattacher à…** (liste de recherche, ceux de même nom d'abord,
jamais une descendante : pas de boucle), **Créer le projet initial** (aucune ligne initiale : une ligne `Type_projet = Projet` avec le titre complet, l'acronyme et le programme des prolongations, puis chaque ligne la désigne).
Où : vue **Montants** (huitième anomalie « Prolongation sans parent », famille « Structure des projets », comptée et filtrable dans « Anomalies »), vue **Structure** (pastille, ligne de détail, tableau « Seulement dans Grist »)
et **Import** (une ligne sous le dossier dont le projet de Grist, ou l'une des candidates d'un rapprochement à trancher, est sans parent ; pastille sur les lignes de « Dans Grist » et de « Sans dossier »). Tout passe par
`ImportHistoriquePage.fixParentNow` : une écriture de Projets par ligne, la valeur d'avant au journal, un lot annulable dans l'import ; le Type n'est jamais changé. Si la colonne ne s'écrit pas (formule, absente), l'avis dit la raison
exacte et propose « Ouvrir la fiche » (seul cas). Tests : `tests/suite-projet-parent.js` (règle balayée sur tous les Types × états du parent, bout en bout de chaque bouton, échecs, lignes des deux pages).

**Onglet « Réattribution / Prolongation » de la fiche projet (17/12/2026, Antoine : « un onglet dédié réattribution/prolongation dans la modale projet » ; maquette interactive validée, puis « si réattribution -> ajout financier donc nouveau montant à afficher » et « si prolongation afficher date de fin initiale et la nouvelle »), non validé dans un vrai Grist.** Sixième et DERNIER onglet de `project-modal.js` (clé `suites`). Le champ « Projet parent » y vit (déplacé de Général, qui n'en garde qu'un résumé d'une ligne « Projet parent X · Modifier / Choisir » pour les trois Types qui en exigent un), suivi de « Parent et fils » : la famille du projet en arbre, une ligne = un fait (Acronyme avec son étiquette de Type, Décision n° + date, Statut, Fin de financement, Budget Grist). Pastille de l'onglet : le nombre de suites (bleu) ou un « ! » orange tant que le parent manque. Les règles sont dans `js/core/project-family.js` (`CoreProjectFamily.build`, sans accès à Grist ni au DOM), **tout est LU, l'onglet n'écrit rien d'autre que le projet parent déjà écrit par « Enregistrer »** (jamais `prolongation_numeroDecisionInitial`, `prolongation_DateCTOInitial`, `Reattribution_montant`) :
- **La famille** part du projet le plus haut de la chaîne `Projet_Parent_le_cas_echeant_` (vue de n'importe quelle fiche de la famille), les suites classées par date de décision puis acronyme (comme le Dashboard) ; chaîne qui boucle, parent disparu ou à lui-même : jamais une exception ni une ligne en double ; une fiche en création prend l'id -1 (jamais 0 = « sans parent »).
- **Réattribution = ajout de financement** : son budget s'affiche « + montant » (complément, décision du 26/11/2026 déjà appliquée par le Dashboard) et le **« Nouveau montant »** = budget du projet initial + budget de CHAQUE réattribution de la famille, dit une fois sous le tableau, seulement s'il y a au moins une réattribution. Une prolongation ou un arrêt n'ajoutent jamais (rien ne dit qu'ils ajoutent un financement) ; aucun autre total de famille. Budget d'une ligne = somme de ses montants saisis (`CoreOpes.yearAmount`, 2022 à 2030, toutes OPE) ; l'attribué fait foi chez UB Invest.
- **Prolongation = deux dates de fin** : la `Date_limite_financement` de son parent (la fin qu'elle prolonge) puis la sienne (« 15/06/2025 → 15/06/2026 ») ; une date absente est un tiret, jamais inventée ; les autres lignes montrent la leur. Ce n'est PAS la fin de l'OPE (`Lignes_OPE.Date_fin_OPE`).
- **Décision** lue : n° de `numero_decision` → `Suivi_Descisions_Instances.Decisions_associes`, à défaut le texte `prolongation_numeroDecisionInitial` ; date de `Instance_ratache_date`, à défaut `prolongation_DateCTOInitial`.
- La ligne de la fiche ouverte montre ce que la fiche contient À CET INSTANT (Type, parent, date, budget, statut saisis dans les autres onglets), « Cette fiche » ou « Nouvelle » (bleue, en création).
- **« + Prolongation / + Réattribution / + Arrêt »** (fiche enregistrée seulement) ouvre la création d'une suite déjà rattachée (acronyme, titre, programme, Type et parent repris : option `prefill.typeProjet` / `prefill.parentId`), rien n'est écrit avant « Créer le projet ». Cliquer le nom d'une suite ouvre sa fiche sur le même onglet. Quitter une fiche modifiée pour une autre n'efface jamais la saisie : une ligne orange demande « Abandonner et continuer » / « Rester ici » (`guardUnsaved`, comparaison de `collectFields` avec l'état d'ouverture).
- Un parent manquant refuse « Créer » (le constat passe en dernier dans `validateRequiredFields`, comme l'onglet) et n'est qu'orange en modification. La barre d'onglets défile sur une fenêtre étroite.
Tests : `tests/suite-modale-projet-famille.js` (règles + fiche, vérifiés par mutation).

**Type « Arret » (15/12/2026, Antoine : « forcément un projet fils dans le cas de l'arrêt d'un projet »).** Valeur ajoutée au Choice `Projets.Type_projet` (étiquette « Arrêt »). C'est un projet FILS : `CoreProjectType.needsParent`
(prolongation, réattribution, arrêt) exige un parent, donc un Arrêt sans parent est la même anomalie, avec les mêmes boutons ; l'audit de structure (Alt+Maj+D) et la liste « Sans dossier » de l'import le comptent aussi.
En revanche `isDerived` (prolongation, réattribution seulement) ne l'inclut PAS : le Type « Arret » ne change **aucun montant** (ni regroupement du Dashboard, ni complément, ni compte des OPE) ; si un jour il doit en avoir un, la
règle se demande au fil expert puis à Antoine, elle ne s'invente pas. **Modale projet** : champ « Projet parent » (depuis le 17/12 dans le dernier onglet, « Réattribution / Prolongation » ; liste de recherche, jamais le projet lui-même ni ses descendants) affiché pour ces trois Types seulement, exigé à la
création, signalé en orange à la modification ; la colonne n'est écrite que pour ces Types. Les puces du « Type de projet » suivent le Choice de Grist à chaque ouverture de la fiche (une valeur ajoutée dans Grist apparaît sans
recharger, avec SA graphie). Tests : `tests/suite-type-arret.js`.

## Structure de Projets et doublons (07/12/2026)

Pas d'outil à part, pas d'onglet « Doublons » (décision d'Antoine, 07/12, répétée à 13:43) : un doublon est une **anomalie posée sur la ligne** qui porte le projet, avec
« Fusionner… » sur place (`js/pages/duplicates-ui.js`, fenêtre de fusion par-dessus la page) : pastille « Doublon » dans la colonne Cas et ligne « Doublon » du détail de la
vue **Montants** du Contrôle de gestion, pastille + ligne « Écart | Correctif » + compte sur la ligne du programme dans la vue **Structure**, pastille + bouton sur les
lignes du bloc « Dans Grist » (et « Sans dossier ») de l'**Import**. « Pas un doublon » est dans la fenêtre ; le pli **« Fusions récentes »** (en bas de ces pages, seulement
quand une fusion ou un refus existe) permet d'annuler plus tard. Le moteur est `js/core/structure-audit.js` (`StructureAudit.analyse`, pure, testée : `tests/suite-structure-audit.js` ; `measure()` lit le document,
**lecture seule**). Six familles : lien entre lignes (Projet parent rempli ou non, réattribution/prolongation sans parent, homonymes que rien ne relie, « à qualifier »,
parent invalide, OPE portée par des lignes sans lien), **doublons** (même nom ET même Type que « Projet parent » ne relie pas, avec la même OPE ou les mêmes montants ;
lignes vides qui doublent un projet ; même nom et même Type sans rien en commun ; noms contenus l'un dans l'autre sur la même OPE — avec, pour chaque groupe, la ligne à
garder, celle que le plus de références visent ; **un même acronyme sur plusieurs lignes est un signal, même si les titres, les OPE et les montants diffèrent** (les trois « NanoVectors » d'Antoine, 07/12 14:53, un vrai doublon, étaient écartés par une règle trop prudente : jamais de faux négatif, « Pas un doublon » écarte les faux positifs), décision d'origine, dates (début saisi ≠ instance, date limite ≠ fin d'OPE), bailleur (Projets ≠ ligne OPE) et colonnes
(type de Projet parent, notification liée au nom, formules « doublon par nom »). Ce qui ne peut pas être lu est dit « non mesurable », jamais deviné.

## Suppressions et fusions : `Historique_Suppressions` (07/12/2026)

Une ligne que le widget supprime vraiment de Grist (doublon de Projets fusionné, ligne OPE supprimée) disparaît tout de suite de sa table (aucune colonne
« archivée ») ; **une seule table commune** la garde pour pouvoir annuler : `Historique_Suppressions`, créée par le widget (`js/core/deletion-history.js`,
`DeletionHistory`). Une ligne = une suppression ou une fusion : `Horodatage`, `Table_source` (`Projets` | `Lignes_OPE`), `Motif` (`fusion` | `suppression`),
`Libelle`, `Statut` (`Faite` | `Annulée`), `Auteur`, `Annule_le`, et trois JSON : `Lignes` (copie des colonnes de données de chaque ligne supprimée, avec son
identifiant d'origine), `References` (valeur avant/après de chaque colonne `Ref` / `RefList` d'une autre ligne qui pointait dessus : reportée sur la ligne gardée pour
une fusion, retirée de la liste pour une suppression) et `Modifs` (champs repris sur la ligne gardée). Toute l'écriture est UN `applyUserActions` (tout ou rien).
`prepare` lit la structure du document et TOUTES les colonnes (hors formules) qui pointent vers la table ; **si l'une de ces tables est illisible avec les droits de la
personne, le plan est refusé avec la raison** (une référence non reportée deviendrait vide en silence). L'annulation recrée les lignes sous leur identifiant
(`AddRecord` à identifiant explicite), remet les références et les champs, mais n'écrase pas une valeur modifiée depuis (elle est signalée) ; elle est refusée si une
ligne porte déjà l'identifiant. Le journal de l'import (`Import_Journal`) n'est pas réutilisé : son annulation ne connaît que ajout / modification.

## Bulles d'aide (descriptions de colonnes)

`CoreGrist.loadColumnDescriptions()` (`js/core/grist-api.js`), appelée une fois au
démarrage par `js/app.js`, lit `_grist_Tables` et `_grist_Tables_column` (mêmes
tables de métadonnées que `js/core/grist-bridge.js`, colonne `description` en
plus) pour toutes les tables du document — lecture seule, jamais d'écriture.
`js/components/help-tooltip.js` l'utilise pour poser une icône d'aide à côté
d'un libellé de champ : sur toutes les modales (projet, personne, poste, ligne
OPE) et sur les en-têtes de volet Notifications/Conventions de la page
Administratif — aucune icône quand la colonne n'a pas de description dans
Grist, ou quand les métadonnées sont illisibles (droits d'accès) — le widget
reste alors utilisable, simplement sans bulles d'aide.

## Convention de lecture

- **Formule** = colonne calculée côté Grist : le widget peut la lire, jamais l'écrire.
- Une `Reference` vide vaut `0` (jamais `null`) sur le fil Grist ; une `ReferenceList`
  vide vaut `['L']`. Le code traite ces deux cas explicitement
  (`normaliseRefList()`, `setRef()`, `refLabel()`).
- Les dates sont transmises en secondes Unix (`inputDateToGrist()`,
  `dateFieldValue()`).

## Projets

Écrite par la modale projet (`AddRecord` en création, `UpdateRecord` en édition).

**En édition, « Enregistrer » n'envoie que les colonnes dont la valeur a changé** (audit approfondi E1, 17/12/2026 : une description changée écrivait 39 colonnes, dont `Convention_montant_partenaire_1` à 0 puis au total du budget pour un projet sans convention). Le point de départ est `collectFields` juste après le remplissage de la fiche (`m._baseline`) ; une colonne absente du point de départ est comparée à ce que Grist porte déjà (vide sur vide = pas de modification) ; rien de changé = aucun `UpdateRecord` (la fiche se referme). `Convention_montant_partenaire_1/2` n'existent dans `collectFields` que si la convention est cochée, jamais seuls. Test : une modification = une colonne écrite (`tests/suite-project-modal-ecrit-le-modifie.js`) ; `ProjectModal.currentFields()` dit ce que la fiche *sait* écrire (pour les tests).

### Colonnes écrites

| Colonne | Type | Remarque |
| --- | --- | --- |
| `Projet` | Text | obligatoire côté widget |
| `Acronyme` | Text | obligatoire côté widget |
| `Programme` | Reference → `Programmes` | obligatoire côté widget |
| `Type_projet` | Choice | défaut `Projet` |
| `Statut_operationnel_projet` | Choice | défaut `En attente des dispo des fonds` |
| `comentaire_general_Suivi_projet` | Text | orthographe réelle, un seul `m` |
| `Porteur_1` | Reference → `Annuaire` | obligatoire côté widget |
| `Porteur_2`, `Porteur_3`, `VP_porteur_signataire_notif`, `Accompagnateur` | Reference → `Annuaire` | |
| `Instance_ratachee` | Reference → `Suivi_Instance` | orthographe réelle, un seul `t` |
| `Date_debut_Projet`, `Date_de_fin_Projet`, `Date_limite_financement` | Date | |
| `Ligne_OPE` | **ReferenceList** → `Lignes_OPE` | écrite au format `['L', id]`, voir écart 2 ci-dessous |
| `Action_Ligne_OPE_a_faire` | Choice | défaut `à determiner` |
| `Commentaire_ligne_OPE` | Text | |
| `Convention_de_reversement` | Bool | |
| `Partenaire_s_convention_reversement` | ReferenceList → `Etablissements` | écrite au format `['L', id…]` |
| `Convention_montant_partenaire_1`, `_2` | Numeric | |
| `Details_depense_s_Fonctionnement` | Choice | défaut `Depenses de fonctionnement` |
| `Details_depense_s_Investissement` | Choice | défaut `Dépenses d'investissement` |
| `Details_depense_s_Personnel` | Choice | défaut `Depenses de personnel` |
| `c2026_M10_Fonctionnement`, `c2026_M20_Investissement`, `c2026_M30_Personnel` | Numeric | |
| `c2027_…`, `c2028_…` (mêmes trois suffixes) | Numeric | |
| `c2029_M10_Fonctionnement`, `c2029_M20_Investissement`, `c2029_M30_Personnel` | **Formule** | voir écart 1 ci-dessous |
| `Part_Idex`, `Part_recette_RNA_PREMAT_MAT` | au choix d'Antoine (Bool attendu) | volet « Co-financements » de l'onglet Budget et OPE, ajoutées à la main le 17/11/2026 (absentes de l'export ci-dessus) ; le champ suit le type lu dans les métadonnées, voir ci-dessous |
| `Commentaire_budget` | Text | même volet |

#### Plusieurs OPE par projet (24/11/2026)

Un projet porte de une à quatre OPE (onglet **Budget et OPE** de la modale : une carte repliable par OPE, bouton « + Ajouter l'OPE n »,
total croisé du projet dès deux OPE). L'objet OPE reste une ligne de `Lignes_OPE` : **aucune nouvelle table**, l'affectation au projet se
fait par des colonnes de `Projets`.

- **OPE 1** : les colonnes historiques ci-dessus, inchangées.
- **OPE 2, 3 et 4** : les mêmes colonnes suffixées `_2`, `_3`, `_4`, soit **16 colonnes saisies par OPE (48 au total, dont le bailleur) plus une colonne
  calculée « installée chez » (17 par OPE, 51 au total)**, créées **par le widget** (`CoreGrist.ensureColumns`, `js/core/project-opes.js`) à
  l'enregistrement du premier projet qui en a besoin, avec la description de la colonne de l'OPE 1 (bulles « ? »). Aucune étape manuelle, et
  aucune colonne créée pour un projet à une seule OPE. Les colonnes créées le 24/11 (sans la formule) reçoivent `Ligne_OPE_installe_chez_n` au
  prochain enregistrement d'un projet à plusieurs OPE.

| Colonne (rang n = 2, 3, 4) | Type |
| --- | --- |
| `Ligne_OPE_n` | **ReferenceList** → `Lignes_OPE` (écrite `['L', id]` ou `['L']`) |
| `Action_Ligne_OPE_a_faire_n` | Choice (mêmes valeurs que l'OPE 1 ; une OPE ajoutée démarre sur `à determiner`) |
| `Bailleur_n` | **Choice** `InnovationS` / `Idex` (26/11/2026, voir « Bailleur de l'OPE » ci-dessous) |
| `Commentaire_ligne_OPE_n` | Text |
| `Ligne_OPE_installe_chez_n` | **Formule** `$Ligne_OPE_n.installe_chez`, ReferenceList → `Structures` (26/11/2026 : les OPE d'un projet sont le plus souvent dans des structures différentes ; même nature que `Ligne_OPE_installe_chez` de l'OPE 1). **Jamais écrite par le widget** (absente de `columnsOf`, `MODAL_FIELDS`) ; lue par la page To Do (« installé chez » = toutes les structures des OPE du projet, sans doublon). |
| `c2026_M10_Fonctionnement_n`, `c2026_M20_Investissement_n`, `c2026_M30_Personnel_n`, puis 2027, 2028 et 2029 (mêmes suffixes) | Numeric (jamais une formule) |

**Colonne affichée des colonnes référence créées par le widget** (26/11/2026, signalé par Antoine : « j'ai un ID qui s'affiche et pas la bonne
valeur ») : une colonne `Ref` / `RefList` créée par l'API n'a **aucune « colonne affichée »** (réglage « SHOW COLUMN » de Grist) : Grist y montre le numéro de
ligne. Le widget règle donc, à la création, `visibleCol` (colonne de la table cible) puis `SetDisplayFormula` (colonne d'aide `gristHelper_Display`), dans
`CoreGrist` (`applyReferenceDisplay`). **Règle pour toute nouvelle colonne référence** : la déclarer avec `display: { like, column }` (`like` : colonne de la même
table dont on recopie le réglage, `column` : colonne de la table cible à montrer sinon) ; à défaut, la première colonne de texte de la table cible, comme Grist.
Pour les OPE 2 à 4 : `Ligne_OPE_n` → `N_OPE`, `Ligne_OPE_installe_chez_n` → le réglage de `Ligne_OPE_installe_chez` (repli `Acronyme`). Les colonnes créées
avant la règle sont réparées au prochain enregistrement d'un projet à plusieurs OPE (ou import), une fois par session ; une colonne déjà réglée n'est jamais
touchée. Au mieux : un refus de Grist (droits de structure) ne bloque rien. Les colonnes référence créées avant le 26/11 par les pages Instances et Administratif
n'ont pas été rétro-réglées.

Règles : une OPE est « utilisée » dès qu'elle a une ligne, un commentaire, un montant ou une action autre que `à determiner`
(`CoreOpes.count`) ; retirer une OPE vide ses colonnes à l'enregistrement et les suivantes remontent d'un rang (l'OPE 3 devient l'OPE 2) ;
une colonne de rang 2 à 4 absente de Grist n'est jamais écrite pour un rang vide. Le total croisé est calculé à l'écran, jamais écrit.
Toutes les colonnes ci-dessus sont dans `MODAL_FIELDS` (`js/pages/redaction-variables.js`, `OPE_EXTRA_COLUMNS`).

Où les autres OPE comptent : la règle de convention (le Fonctionnement de **toutes** les OPE réunies doit couvrir le montant reversé), le
budget total obligatoire à la création, le montant de convention proposé (2026-2029 de toutes les OPE, lus dans les colonnes de montants),
le Dashboard (attribué par année, lignes OPE rattachant les dépenses, via `CoreOpes.ligneIds` / `yearAmount`) et l'alias `Budget` du Kanban
(le 2026 de toutes les OPE, lu dans les colonnes de montants : jamais `Total_2026` + les OPE 2 à 4, qui compterait deux fois). Les **totaux
de Projets (formules Grist)** sont adaptés aux OPE 2 à 4 par le widget, voir plus bas. **Pas encore** : la page Installation des fonds (lieu et
zone) reste sur l'OPE 1 (le To Do, lui, lit les structures de toutes les OPE).

**Description rapide du projet : obligatoire, premier onglet** (demande d'Antoine du 03/12/2026 ; le 01/12 elle n'était exigée qu'avec la convention de reversement, dans l'onglet « Convention » : ce lien est défait). Colonne `Projets.Description_rapide_projet` (choisie par Antoine le 01/12 : aucune colonne ne s'appelle « statut de description », c'est la seule « description du projet » saisie à la main ; la formule `visas_corps` la reprend dans le mail de visa de la convention). Dans l'onglet « Général » de la modale projet, juste sous le type de projet : un champ texte `#cp-Description_rapide_projet` (conteneur `#cp-description-wrap`, libellé « Description rapide du projet * », bulle d'aide si la colonne a une description), **toujours affiché**, que « Convention de reversement » soit cochée ou non. Comme les autres champs obligatoires, il n'est **exigé qu'à la création** (`validateRequiredFields()` : « Champs obligatoires manquants : Description rapide du projet », bascule sur l'onglet Général, qui est le premier de la liste) ; en édition, jamais bloquant, mais le bandeau orange le liste. La colonne est écrite par la modale (`collectFields()`, donc dans `MODAL_FIELDS`) ; une description déjà saisie dans Grist est reprise et réécrite telle quelle. Tests : `tests/suite-project-modal-complements.js` (« description rapide du projet : obligatoire, premier onglet… »).

**Email des porteurs 1 à 3 obligatoire** (demande d'Antoine du 03/12/2026). L'email est une donnée de la fiche Annuaire (`Annuaire.Email`), pas du projet : la modale la lit dans `CoreState` (`personWithoutEmail()`, vide ou espaces seuls = absent ; une personne retenue mais illisible pour cet utilisateur n'est jamais bloquante). **À la création**, `validateRequiredFields()` ajoute « Email du porteur N (Prénom NOM) » pour chaque porteur 1 à 3 retenu sans email (un porteur 2 ou 3 laissé vide n'est pas concerné ; VP porteur et Accompagnateur ne sont pas des porteurs) ; le message ajoute « Pour un email : bouton « Compléter » à côté du porteur » et la modale bascule sur l'onglet Porteurs. **Moyen de compléter** : une pastille orange « Email manquant · Compléter » (`[data-email-missing]`, classe `.cp-email-missing`) se glisse à droite de la ligne du libellé du porteur concerné — aucune hauteur prise, rien sans problème — et suit le champ (choix, croix, frappe, fiche enregistrée) ; un clic ouvre la fiche de la personne en modification avec l'email exigé et le curseur dedans. **En édition**, jamais bloquant (règle des champs obligatoires, [carte de décision du 03/12/2026]) : le bandeau orange liste l'email manquant et la pastille s'affiche. **Modale personne** (`person-modal.js`) : option `emailRequired` (transmise par `PersonCreate.create/open` et par `openCreatePersonModal / openEditPersonModal`) ; seule la modale projet la pose, pour les champs Porteur 1 à 3 (création « + Créer une personne » comme clic sur un porteur déjà choisi) : libellé « Email * », refus « L'email est obligatoire pour un porteur de projet. » sans écriture, retour sur l'onglet Identité. Partout ailleurs (Annuaire, Instances, Administratif, To Do, VP porteur, Accompagnateur) l'email reste facultatif, **et dans la modale projet en MODIFICATION** (07/12/2026, `porteurEmailRequired()` : exigé seulement quand le projet est en création ; le bouton « Compléter » ouvre alors la fiche avec le curseur dans l'email, option `focusEmail`, sans l'exiger). Le champ d'origine n'est rempli qu'**après** la mise à jour de `CoreState.Annuaire` (la pastille relit la fiche enregistrée). Tests : `tests/suite-project-modal-email-porteur.js`, `tests/suite-project-modal-edition-jamais-bloquante.js`.

**Validations de la modale projet : bloquantes à la création, JAMAIS en modification** (règle d'Antoine répétée, 07/12/2026 : « en modif c'est juste en orange », après un message rouge « Le budget de Fonctionnement … doit couvrir … la convention » qui retenait l'enregistrement d'un projet existant). Inventaire : (1) champs obligatoires (`validateRequiredFields()` : Programme, Projet, Acronyme, Type, Description, Porteur 1, email des porteurs, VP porteur, Accompagnateur, Instance, Date limite, Action ligne OPE, budget total ≠ 0 ; avec la convention : un partenaire et un montant ≠ 0) ; (2) le Fonctionnement de toutes les OPE réunies couvre la convention de reversement (`conventionFonctionnementIssue()`) ; (3) une date à moitié tapée (`invalidDateFields()`). **Elles passent toutes par `collectIssues()`** et `blockingIssue()` : à la création, la première sorte rencontrée (obligatoires, puis convention, puis dates) retient l'enregistrement, en rouge, avec bascule sur l'onglet concerné ; en modification, `blockingIssue()` répond toujours « rien » et `renderMissingBanner()` écrit le bandeau **orange** `#cp-project-warning` (une ligne par sorte : champs manquants / « Le budget de Fonctionnement … ne couvre pas l'intégralité… » / « Date non enregistrée »), recalculé à l'ouverture et à chaque clic sur « Enregistrer ». Une date à moitié tapée n'est **pas écrite** en modification (la date de la fiche reste ; l'écrire à `null` l'effacerait). Signalements en direct : la ligne de contrôle du Budget (`.cp-conv`) est `warn` (orange, sans « refusé ») en modification et `ko` (rouge) à la création ; le champ date fausse est orange en modification (`#cp-project-modal[data-mode="edit"]`), rouge à la création. Reste rouge en modification : la confirmation d'une suppression d'OPE (`.cp-ope-confirm`) et l'échec réel d'écriture de Grist (`showErrorBox`, ce n'est pas une validation). **Toute nouvelle validation s'ajoute dans `collectIssues()` + `blockingIssue()`** (jamais directement dans `saveProject()`), avec une ligne dans `FAULTS` de `tests/suite-project-modal-edition-jamais-bloquante.js` (enregistrement seul, tout ensemble, balayage des couleurs calculées de tous les onglets).

**Bailleur de l'OPE** (demande d'Antoine du 26/11/2026, onglet « Budget et OPE ») : un champ **Bailleur** par carte OPE, en puces `InnovationS` (par défaut) /
`Idex`. **Aucune colonne existante ne convenait** : `Financeur` n'existe que dans le journal d'import UB Invest (`Import_Financements`, texte brut de l'export,
une ligne par OPE et financeur), et `Part_Idex` est une case au niveau du projet. Colonnes **Choice** `Bailleur` (OPE 1), `Bailleur_2/_3/_4`, liste
`["InnovationS","Idex"]` dans les options de la colonne, bulle d'aide posée en description, **créées par le widget** (`CoreOpes.bailleurDefinition`) :
`Bailleur_2/_3/_4` avec les autres colonnes de l'OPE (`ensureOpeColumns`, qui ajoute aussi `Bailleur_n` aux OPE créées avant), `Bailleur` à l'enregistrement
de tout projet qui ne l'a pas encore (`ensureBailleurColumn`, une fois, au mieux). **Sans droit de structure** : le projet s'enregistre quand même, le bailleur n'est
simplement pas écrit (jamais une colonne absente : Grist refuserait tout l'enregistrement) et l'utilisateur est prévenu une fois par session. Une colonne vide
s'affiche `InnovationS` ; une valeur hors liste (ex. `ANR`) est conservée comme puce supplémentaire et réécrite telle quelle. Le bailleur seul ne fait pas une
OPE (`CoreOpes.hasData`). Variables Publipostage+ : `Bailleur` est dans `MODAL_FIELDS`.

**Totaux de Projets adaptés aux OPE 2 à 4 et à l'année 2029** (26/11/2026, `js/core/ope-totals.js`) : `Total_2026`, `Total_2027`, `Total_2028`,
`Total_2029`, `Total_Fonctionnement`, `Total_investissement`, `Total_Personnel` et `Montant_attribue_Total` (8 colonnes calculées) ne sommaient que
l'OPE 1 et s'arrêtaient à 2028 (`Total_2029` rendait `None`) ; ils alimentent la page Installation des fonds, `Export_VP.Montant`, les notifications
et les publipostages. À **chaque enregistrement de projet** (classique ou à plusieurs OPE) et à chaque import, le widget réécrit ces 8 formules pour y
ajouter **2029** (si les colonnes `c2029_*` existent) et les **OPE 2 à 4** dont les colonnes existent. Garde-fous :
- **la formule d'origine est gardée telle quelle en commentaire**, dans un bloc délimité (`# >>> Widget InnovationS : OPE 1 à n[, 2029 inclus]` …
  `# <<<`, chaque ligne d'origine préfixée `#| `). **Pour revenir en arrière** : dans Grist, remplacer la formule par ces lignes sans leur préfixe
  `#| `. Le début du bloc donne le dernier rang additionné ;
- seules les formules **reconnues** sont réécrites : celles qui ne lisent que les colonnes d'OPE 1 attendues avec le vocabulaire d'origine
  (somme, « vide à 0 » ; `return None` pour `Total_2029`). Une formule personnalisée n'est jamais touchée : un message la nomme ;
- les modifications partent dans **un seul envoi** à Grist (tout ou rien) ; seule la formule change (ni type, ni nom, ni options d'affichage) ;
- les termes ajoutés sont `(colonne or 0)` : une OPE vide ne casse pas la somme ; le « vide à 0 » d'origine est conservé (sauf `Montant_attribue_Total`) ;
- rejouable : une formule déjà adaptée n'est pas réécrite ; une OPE 3 ajoutée plus tard étend « OPE 1 à 2 » en « OPE 1 à 3 » à partir de la formule
  d'origine gardée ; une formule marquée puis **modifiée à la main** n'est plus touchée ;
- jamais bloquant : un refus de Grist (droit de structure) n'empêche pas l'enregistrement, il est dit une seule fois par session.

**Totaux par OPE et totaux croisés du projet (colonnes dédiées aux courriers de notification, 26/11/2026)** : pour remplir les tableaux d'un modèle
Publipostage+, le widget crée des colonnes **calculées** (Numeric, formule, bulle d'aide, **jamais écrites**) :

*Par OPE* (pour chaque OPE existante de 1 à 4 : 8 colonnes, additionnent les montants de cette OPE seulement ; l'OPE 1 lit les colonnes d'origine, les
OPE 2 à 4 leurs colonnes `_2/_3/_4`) :

| Case du tableau d'une OPE | Colonne (OPE n) |
|---|---|
| « Total Projet » de la ligne Fonctionnement / Investissement / Personnel | `Total_Fonctionnement_OPE_n`, `Total_Investissement_OPE_n`, `Total_Personnel_OPE_n` |
| ligne « Total » sous chaque année 2026 / 2027 / 2028 / 2029 | `Total_2026_OPE_n`, `Total_2027_OPE_n`, `Total_2028_OPE_n`, `Total_2029_OPE_n` |
| case en bas à droite (total de l'OPE) | `Total_OPE_n` |

*Croisées, pour tout le projet* (tableau « budget total attribué » : toutes les OPE réunies, 12 colonnes `Total_<masse>_<année>`, formule = somme des OPE 1 à n
existantes) :

| Ligne \ Année | 2026 | 2027 | 2028 | 2029 | « Total Projet » |
|---|---|---|---|---|---|
| Fonctionnement | `Total_Fonctionnement_2026` | `Total_Fonctionnement_2027` | `Total_Fonctionnement_2028` | `Total_Fonctionnement_2029` | `Total_Fonctionnement` |
| Investissement | `Total_Investissement_2026` | `Total_Investissement_2027` | `Total_Investissement_2028` | `Total_Investissement_2029` | `Total_investissement` (i minuscule : nom d'origine) |
| Personnel | `Total_Personnel_2026` | `Total_Personnel_2027` | `Total_Personnel_2028` | `Total_Personnel_2029` | `Total_Personnel` |
| **Total** | `Total_2026` | `Total_2027` | `Total_2028` | `Total_2029` | `Montant_attribue_Total` |

Règles communes : formule « vide à 0 » (une case sans montant reste vide dans le courrier, comme `Total_2026`) ; en-tête de la formule = marqueur du widget
(`# Colonne calculée par le widget (OPE 1 à n, 2029 inclus)`) ; créées en **un seul envoi**, avant la réécriture des formules d'origine ; jamais recréées ;
quand une OPE (ou 2029) s'ajoute, les colonnes **croisées** et les totaux par OPE déjà créés sont **réécrits** (`CoreOpeTotals.ownedPlan`), seulement s'ils
portent encore une formule du widget (état actuel ou antérieur, y compris la première version sans « vide à 0 ») : **une formule modifiée à la main n'est jamais
touchée** (elle est signalée). Si Grist refuse la création (droit de structure), les formules d'origine ne sont pas réécrites non plus (tout ou rien). Sans
les colonnes `c2029_*` d'OPE 1 : pas de colonne 2029 (7 par OPE, 9 croisées). Tout passe par `CoreOpes.ownedSpecs()` (une spec par colonne).

**Quand le message s'affiche (27/11/2026, retour d'Antoine : « pas à chaque fois »).** À l'enregistrement d'un projet, le message du widget n'apparaît que si une colonne
vient d'être **créée, adaptée ou mise à jour** (`CoreOpeTotals.adaptAndNotify`). Une formule modifiée à la main (« Non modifiés : … ») n'est ajoutée au message que
quand d'autres colonnes viennent d'être créées ou adaptées ; seule, elle ne déclenche plus rien (une ligne dans la console du navigateur), alors qu'elle restait
affichée en rouge à la première sauvegarde de chaque session. Une seule vérification par session (les enregistrements suivants ne relisent rien) ; le refus de Grist
(« Totaux de Projets non adaptés », « Colonne Bailleur non créée ») reste affiché, une fois par session.

**`c2026_M10_Fonctionnement` n'est pas le total du projet** quand il y a plusieurs OPE : c'est le montant de l'OPE 1 ; les OPE 2 à 4 ont leurs colonnes
`_2/_3/_4`. Pour un projet classique (une seule OPE), c'est à la fois l'OPE 1 et le total du projet. Les totaux du projet sont dans `Total_*` et
`Montant_attribue_Total` (formules adaptées ci-dessus) ; un modèle qui lit directement `c2026_*` comme total projet ne verrait que l'OPE 1.

**Co-financements** (`Part_Idex`, `Part_recette_RNA_PREMAT_MAT`, `Commentaire_budget`) : le type de ces
colonnes n'est pas imposé, la modale s'y adapte (`Bool` : interrupteur Oui/Non ; `Numeric`/`Int` : montant ;
`Choice` : liste de choix de Grist ; `Text` : texte). Une colonne absente de `Projets` n'est jamais écrite (le champ
l'indique, et le volet disparaît si les trois manquent) ; une colonne calculée (formule) ou d'un autre type reste en
lecture seule ; une colonne encore « vide » (type `Any`, sans valeur) n'est écrite qu'une fois le champ modifié, pour ne
pas figer son type par un simple enregistrement.

L'export ne publie pas la liste des valeurs des colonnes `Choice` ; les listes proposées
par l'interface (`TYPE_OPTIONS`, `OPE_OPTIONS`, statuts opérationnels) sont donc
maintenues dans `project-modal.js` et ne sont pas validées contre Grist.

#### Reversement par OPE : qui reçoit quoi (07/12/2026)

Demande d'Antoine : « quand il y a une convention de reversement, indiquer sous « Installée chez » le % du montant reversé au partenaire et le ou les partenaires ;
avec plusieurs OPE, ne faut-il pas dire qui a quelle OPE ? je ne crois pas qu'on stocke cette info ». **Vérifié : non.** Dans `Projets`, les partenaires de la convention
(`Partenaire_s_convention_reversement`, liste d'`Etablissements`), leurs montants (`Convention_montant_partenaire_1/2`) et leurs statuts de signature
(`convention_statut_partenaire_1/2`) ne se reconnaissent que **par la position** (partenaire 1, partenaire 2), sans lien avec les OPE. Seule `Lignes_OPE.Reverse_a` nomme un
partenaire sur une ligne, mais c'est une **Structure** (pas un Établissement), écrite par l'import seulement (voir « Reversé à » ci-dessous), et la modale projet ne la lit pas.

**Stockage (aucune table, des colonnes, SUR LA LIGNE OPE)** : retour d'Antoine (07/12, 14h) : « c'est la table des OPE qu'il faut : une colonne reversé à, et plusieurs colonnes si plusieurs cas ».
Colonnes de **`Lignes_OPE`**, créées par le widget (`saveReversement`, `CoreGrist.ensureColumns`, Description pour la bulle « ? ») :
- `Reverse_a_partenaire` et `Reverse_a_partenaire_2` : **Ref → `Etablissements`** (colonne affichée `Acronyme`, jamais du texte), l'établissement à qui l'OPE est reversée, **toujours un partenaire de la
  convention du projet** (`Projets.Partenaire_s_convention_reversement`), pas la Structure de `Reverse_a` ; deux au plus (comme les deux montants de la convention). `Reverse_a` (Structure) reste
  telle quelle : l'import continue de l'écrire, la page OPE, l'import et la fenêtre d'une ligne la lisent toujours.
- **Tranches de versement** (rien n'existait : seule la pop-up 70/30 de la modale) : `Reversement_tranche_1_montant` (Numeric) et `_date` (Date), `Reversement_tranche_2_montant` et `_date`. Une
  convention de plus de 20 000 € se verse en deux fois, 70 % puis 30 % ; au plus 20 000 €, en une fois (tranche 1 seule, 100 %). Le montant est **proposé** par la règle (part × ce que l'OPE reverse) ;
  il n'est stocké que s'il a été corrigé ou si la date de versement est saisie (c'est alors le montant versé, figé) ; la date vide = « à verser ».
- Ces colonnes sont **à part des montants de l'import UB Invest** (`Montant_attribue`, `Attribue_*`, `Consomme_AE`, `totalCPConsomme`, `Disponible_*`), que seul l'import écrit.
**Rien n'est plus écrit dans `Projets`** (les colonnes `Partenaire_s_reversement_OPE*` de la première version, non validée, sont abandonnées : plus lues, plus écrites, plus dans `MODAL_FIELDS` ; si Antoine en a créé dans Grist, il peut les supprimer).

**Cas** : une OPE = un partenaire par défaut (partenaire 1 → OPE 1, partenaire 2 → OPE 2), **proposé en bleu** (« Proposé : à enregistrer ») tant que rien n'est affecté et qu'il y a autant de partenaires
que d'OPE ; il s'inscrit sur les lignes à l'enregistrement. **Une OPE, deux partenaires** : les deux colonnes de la ligne (puce d'un autre partenaire sur la même OPE). **Un partenaire, deux OPE** : le
même établissement sur deux lignes, par la manip dédiée « + Partager avec une autre OPE » (puces à bascule, « Une seule OPE » pour revenir). Avec une seule OPE, tous les partenaires de la convention en
relèvent (inscrits sur la ligne, jusqu'à deux). **Sans ligne OPE choisie** rien ne s'inscrit (bandeau orange « Non enregistré · Choisir ») ; une ligne dont rien ne change n'est pas réécrite ; les colonnes ne
sont créées que si une valeur est à écrire ; convention décochée : rien n'est écrit ni créé, ce qui est déjà sur les lignes reste. **Limite connue** : une ligne OPE partagée entre plusieurs projets garde
le dernier enregistrement. Le projet est enregistré d'abord, le reversement ensuite : un refus de Grist (structure, ligne protégée) ne défait jamais le projet (message une fois par session).

**Le % n'est jamais saisi ni stocké** (`js/core/ope-reversement.js`, `OpeReversement.compute`) : il se calcule, partenaire par partenaire, **montant du partenaire ÷ total de l'OPE**
(toutes natures, toutes années ; « — » sans montant, « < 1 % » plutôt que 0). Une seule OPE : tous les partenaires de la convention en relèvent, rien à affecter. Plusieurs OPE :
un partenaire relève des OPE où il est affecté ; **un partenaire affecté à plusieurs OPE voit son montant réparti au prorata de leur Fonctionnement** (à parts égales si ce Fonctionnement
est nul), signalé par « ≈ » ; un partenaire sans OPE est « à affecter » (orange, il n'est compté nulle part). Un % supérieur à 100 % est orange (« dépasse l'OPE »).
Seuls les deux premiers partenaires ont un montant (`Convention_montant_partenaire_1/2`) : un troisième compte pour 0.

**Où c'est dans la modale** : sous « Installée chez » de chaque carte OPE, un bandeau d'une ligne (« Reversée à » · partenaires avec leur montant · % reversé), seulement quand « Convention de
reversement » est cochée ; « Aucun partenaire » + **Choisir** et « Partenaire à affecter » + **Affecter** (orange) ouvrent l'onglet Convention sur le champ à régler (il clignote un instant). Dessous,
le **bloc des tranches** (une ligne par tranche : « Tranche 1 · 70 % », montant proposé — bleu quand il est corrigé —, « Versée le » jj/mm/aaaa, « à verser » / « versée » ; orange si les tranches ne
couvrent pas ce que l'OPE reverse) : environ 80 px de plus par carte. Dans l'onglet **Convention**, le libellé de chaque montant nomme son partenaire (« Montant partenaire 1 · UBX ») et, **dès deux OPE**,
« OPE reversée » : une puce par OPE (à choix unique, à la couleur de la carte) + « + Partager avec une autre OPE ». Une OPE laissée vide n'est pas enregistrée (comme avant).

**Lecture par les autres pages** (page OPE du fil « Étiqueter les OPE par type », colonne « Reversé à ») : **une seule fonction, `OpeReversement.targetsOf(ligne[, tables])`**, qui ignore le stockage et
rend `[{ id, table: 'Etablissements'|'Structures', name, source: 'affecte'|'reverse_a', percent? }]` (`[]` si la ligne ne dit rien). **Elle ne lit que la LIGNE** (08/12/2026, Antoine : « faut aller chercher sur la table OPE, pas Projet ici » : un projet à deux OPE et deux partenaires affichait « BSA, Sciences Po » sur chacune, car les partenaires de la convention sont ceux de TOUTES ses OPE ; l'ancien repli `convention`, valable pour un projet à un seul rang, a été retiré). Ordre : 1) les établissements inscrits **sur la ligne** (`Reverse_a_partenaire[_2]`, source `affecte`) ; 2) à défaut, `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import, `reverse_a`). `percent` n'est donné que pour un seul projet. Une ligne sans partenaire inscrit n'a pas de destinataire : la page OPE affiche l'état orange **« Partenaire non affecté »** (bouton qui ouvre la fiche du projet porteur, onglet Convention, ou Budget si la convention n'est pas cochée ; sans projet : un tiret expliqué).
Tests : `tests/suite-ope-reversement.js` (calcul, lecture), `tests/suite-project-modal-reversement.js` (bandeau, affectation, enregistrement, colonnes, mise en page à 1 100 px).

### Colonnes lues seulement

| Colonne | Type | Usage |
| --- | --- | --- |
| `Statut_Macro` | Formule | classement du projet dans les colonnes du Kanban |
| `Conventions_statut` | Choice | règle « convention non signée » du Kanban |
| `Statut_Financier` | Choice | sous-statut affiché sur la carte |
| `Programme_Axe_InnovationS` | Formule | repli du filtre Programme |
| `Periode` | Formule | champ en lecture seule de l'onglet Instance et dates |
| `Ligne_OPE_installe_chez` | Formule | champ en lecture seule de chaque carte OPE (onglet Budget et OPE) ; le widget le recalcule lui-même depuis la ligne choisie |
| `Montant_attribue_Total` | Formule | totaux adaptés aux OPE 2 à 4 par le widget (voir « Totaux de Projets adaptés ») ; lu par la page Installation des fonds, `Export_VP`, les notifications. Le montant de convention proposé, lui, se calcule depuis les colonnes de montants |
| `Total_2026` | Formule | repli de l'alias `Budget` construit par `mapProjects()` (qui lit d'abord les colonnes de montants 2026 de toutes les OPE) ; adaptée comme `Montant_attribue_Total` |
| `Montant_annuel_charge_attribue` | Numeric | repli de cet alias `Budget` |
| `Description_rapide_projet` | Text | vue projet de secours (`app.js`) ; **champ « Description rapide du projet » de l'onglet Général de la modale projet, obligatoire à la création** (voir ci-dessus) ; reprise par la formule `visas_corps` (mail de demande de visa de la convention) |
| `Convention_de_reversement_le_cas_echeant` | Attachments | présence testée pour le badge « Convention » ; liste de fichiers de la fiche projet. **Écrite** (hors fiche projet) par l'onglet Conventions de la page Administratif : section 10 des écarts |

`mapProjects()` lit aussi `project.Progression`, colonne qui **n'existe dans aucune des
huit tables** : l'alias `Progression` vaut donc toujours `0`. Il n'est utilisé nulle part
dans le rendu actuel.

Sur les 70 colonnes de données de `Projets`, 39 sont écrites ou lues par le widget ; les
autres (notifications, visas, prolongations, historique 2023‑2025, pièces jointes…)
restent gérées uniquement dans Grist.

## Annuaire

Écrite par la fiche Personne (`AddRecord` / `UpdateRecord`).

| Colonne | Type | Lu | Écrit |
| --- | --- | :-: | :-: |
| `NOM` | Text | ✓ | ✓ |
| `Prenom` | Text | ✓ | ✓ |
| `Email` | Text | ✓ | ✓ |
| `Telephone` | Text | ✓ | ✓ |
| `Poste2` | Reference → `Postes2` | ✓ | ✓ |
| `nom_et_Prenom` | Formule | ✓ | — |
| `Type` | ChoiceList (BIATSS, C, EC, Doctorant.e, Fonction) | ✓ (page Annuaire) | — |
| `Communaute_metier` | ChoiceList | ✓ (page Annuaire) | — |
| `Accompagnateur_de_l_innovation_` | Bool | ✓ (page Annuaire) | — |
| `email_Assitant_e_le_cas_echeant` | Reference → `Annuaire` | ✓ (page Annuaire) | — |
| `Poste_secondaire` | Reference → `Postes2` | ✓ (page Annuaire) | — |
| `Matricule_le_cas_echeant_` | Text | ✓ (page Annuaire) | — |

`nom_et_Prenom` est l'étiquette privilégiée partout (Kanban, champs de recherche de
personne) ; `Prenom` + `NOM` ne servent que de repli quand la formule est vide.
Les colonnes `Poste_secondaire`, `Type`, `Communaute_metier`, `Accompagnateur_de_l_innovation_`,
`email_Assitant_e_le_cas_echeant` et `Matricule_le_cas_echeant_` ne sont que **lues** (page Annuaire, 17/11/2026) :
aucune modale ne les écrit, contrairement à ce qu'annonçait le brief de `docs/SPEC.mdd` pour `Poste_secondaire`.
Les autres colonnes de l'`Annuaire` ne sont pas touchées.

## Postes2

Écrite par la fiche Poste, en modale autonome comme en création à la volée depuis la
fiche Personne.

| Colonne | Type | Lu | Écrit |
| --- | --- | :-: | :-: |
| `Titre` | Text | ✓ | ✓ |
| `Precisions_Poste` | Text | ✓ | ✓ |
| `Structure2` | Reference → `Structures` | ✓ | ✓ |
| `Employeur_tutelle` | Reference → `Etablissements` | ✓ | ✓ |
| `Nom_du_poste` | Formule | ✓ | — |
| `ID2` | Formule | ✓ | — |
| `grade` | Choice (VP, Directeur.trice etablissement, Agent, Direction service, assitant.e, DU) | ✓ (pages Instances et Annuaire) | — |
| `type_de_contrat` | Choice | ✓ (page Annuaire) | — |
| `Date_de_fin` | Date | ✓ (page Annuaire) | — |
| `Type_de_poste` | Choice | ✓ (page Annuaire) | — |

`grade` (ajoutée par Antoine le 12/11/2026) n'est lue que par la page Instances : voir « Grade du poste » plus bas.

`Nom_du_poste` est relu depuis Grist après enregistrement ; le widget n'en recalcule un
aperçu localement (`calculatedPosteName()`) que tant que l'enregistrement n'a pas eu
lieu, ou si la relecture échoue. `ID2` sert uniquement à estimer l'identifiant du
prochain poste pour cet aperçu.

`Mission_Principale`, cité par `docs/SPEC.mdd` comme colonne utile, n'est pas utilisé
par le code actuel.

## Structures

Lecture, et écriture par la seule modale « Créer / modifier une structure »
(`js/components/structure-modal.js`, 30/11/2026) : `Acronyme`, `Nom_Complet`, `Type`,
`Directon_Structure_mere` et les cinq colonnes de tutelle. Jamais les formules.
Un acronyme déjà pris est refusé ; la tutelle gestionnaire est exigée à la création seulement.

| Colonne | Type | Usage |
| --- | --- | --- |
| `Acronyme` | Text | étiquette de la structure, et des tutelles dans le nom de poste calculé (écrite) |
| `Nom_Complet` | Text | repli d'étiquette (écrite) |
| `Type` | Choice | type de la structure ; choix lus dans Grist (écrite) |
| `Directon_Structure_mere` | Reference → `Structures` | acronyme de la direction dans le nom de poste calculé (orthographe réelle, sans `i`) (écrite) |
| `Toutes_les_tutelles` | Formule (ReferenceList → `Etablissements`) | liste des employeurs proposés pour un poste (jamais écrite) |
| `Etablissement_Tutuelle_gestionaire` | Reference → `Etablissements` | tutelle présélectionnée, et complément de la liste ci-dessus (écrite) |
| `Co_tutuelle_1_Principale`, `Co_tutuelle_2_principales`, `Tutuelle_Secondaire_1`, `Tutuelle_Secondaire_2` | Reference → `Etablissements` | autres tutelles, volet replié « Autres tutelles » (écrites) |

Le filtrage des employeurs repose sur la formule `Toutes_les_tutelles`. Les cinq colonnes
de tutelle ne sont lues une à une par le widget que par la modale Structure ; elles
alimentent la formule côté Grist. Après une écriture, la modale relit la ligne dans Grist
(à défaut, elle refait la liste des tutelles côté widget pour que la modale Poste propose
tout de suite les employeurs). Les fixtures de test les fournissent pour rester fidèles au
schéma.

## Programmes

Lecture seule : `Programme` (Text) uniquement, comme étiquette du programme dans la
modale projet, sur la carte Kanban et dans le filtre Programme.

## Etablissements

Lecture seule : `Acronyme` (Text) puis `Nom_complet` (Text, minuscule au `c`) en repli.

Le sélecteur de partenaires de convention essaie d'abord une clé `acronyme` en
minuscules, qui n'existe pas dans le schéma ; `Acronyme` prend le relais et l'affichage
est correct.

## Suivi_Instance

Lecture seule.

| Colonne | Type | Usage |
| --- | --- | --- |
| `Nom` | Formule | étiquette de l'instance (modale projet, filtre Kanban) |
| `Instance` | Reference → `Instances` | repli d'étiquette, sans effet : `Instances` n'est pas chargée |
| `date` | Date | prochain / dernier CTO du filtre Instance du Kanban ; instance la plus proche du pré-remplissage de la modale projet |

Le code essaie aussi une clé `name` en minuscules, absente du schéma.

**Listes de filtre à cases (24 novembre 2026).** Les champs Programme / Instance (Projets, Administratif, Installation des fonds), Programme / Statut
(Dashboard) et Employeur / Structure / Type (Annuaire) sont un seul composant, `js/components/filter-combo.js` (`FilterCombo.attach`) : ce sont de vrais champs
de recherche. Taper réduit la liste aux libellés qui contiennent le texte (sans casse ni accents, « Aucun résultat » sinon), ↑/↓ choisissent une proposition,
Entrée la coche (pendant la frappe la première est déjà surlignée), Échap efface la recherche puis ferme la liste, un clic dans le champ la rouvre ; au blur le
champ retrouve le résumé de la sélection. Seule la sélection cochée est retenue par utilisateur (`Filtre_programme`, `Filtre_instance`,
`Annu_filtre_*`…), jamais le texte tapé. Un filtre coché surligne son champ (classe `is-active`) et sa liste complète se lit au survol (`title`). Une valeur
retenue qui a disparu des données reste proposée, donc décochable. Chaque page garde ses données et sa persistance : le composant ne reçoit que
`options()`, `getSelected()`, `setSelected()` et, au besoin, `pinned()`.

**Filtres partagés entre Projets, Administratif et Installation des fonds (23 décembre 2026).** Le programme, l'instance et la recherche choisis sur une de ces trois pages
sont déjà posés sur les deux autres (`js/core/shared-filters.js`, `CoreSharedFilters`) : un seul exemplaire dans `Preferences_Widget` (`Filtre_programme`, `Filtre_instance`,
`Filtre_recherche`), et la même recherche trouve la même chose partout (acronyme, titre, type). Les anciennes colonnes `Admin_filtre_*` et `Install_filtre_*` ne sont plus lues
ni écrites ; elles restent dans le document. Chaque page garde ses réglages à elle (Bailleur, DIESE / AUTRE, volets). La Finance n'est pas concernée : ses filtres changent des montants.
Une page cachée n'est pas redessinée à chaque lettre : elle est marquée à refaire (`markViewsStale`, `js/app.js`) et l'est à son ouverture.

**Kanban Projets, en plus.** Le filtre Instance place toujours en tête le **prochain CTO** (aujourd'hui compris) et le **dernier CTO**, avec une pastille,
**même si aucun projet ne leur est rattaché** : sont des CTO les séances de `Suivi_Instance` dont le préfixe du `Nom` (avant le « # ») est « CTO Innovation » ou
« CTO FARE » (`ProjectModal.isCtoSeance`, même règle que le pré-remplissage) ; une séance CTO sans `date` n'est jamais épinglée. Le reste de la liste va de
la séance la plus récente à la plus ancienne (les séances sans date à la fin, par ordre alphabétique). La recherche porte sur l'acronyme **et** le titre
(`Projet`). « Réinitialiser » est une icône visible seulement quand un filtre est actif ; une colonne vide à cause d'un filtre dit « Aucun projet pour ces filtres ».

**Kanban Projets, filtre Bailleur (26 novembre 2026).** Un champ discret (140 px) du même bandeau, entre Instance et la recherche, aucune nouvelle ligne. Les
**deux bailleurs, InnovationS et Idex, sont cochés d'origine** : le champ affiche alors « Tous les bailleurs » comme un filtre vide (pas de surlignage, rien
n'est masqué, rien n'est retenu). Un projet reste visible dès qu'**une de ses OPE** est financée par un bailleur coché (`CoreOpes.bailleurs` : celui de chaque
OPE qui existe vraiment, l'OPE 1 comprise ; une OPE sans bailleur vaut InnovationS ; une OPE ajoutée puis vidée ne compte pas). Décocher InnovationS ne laisse
donc que les projets financés (au moins en partie) par Idex ; décocher Idex ne masque que ceux financés uniquement par Idex. Tout décocher, tout recocher,
« Tous les bailleurs » ou « Réinitialiser » revient au défaut. Un bailleur hors liste trouvé dans les données (saisi à la main dans Grist) est proposé en plus,
coché d'origine. Retenu par utilisateur dans `Preferences_Widget.Filtre_bailleur` (Text, `Idex` ou `InnovationS` ; vide = les deux), **colonne créée par le widget**
au premier chargement des préférences qui la manque (`ensureBailleurPref`, au mieux) : sans droit de structure le filtre marche mais n'est pas retenu, et la
colonne n'est jamais écrite tant que Grist ne la connaît pas (un champ inconnu ferait rejeter toute l'écriture des préférences). Non validé dans un vrai Grist.
Le Dashboard n'est pas concerné (autre fil).

**Page Instances (9 novembre 2026).** Une ligne de `Suivi_Instance` = une séance de la page
« par instance » (`js/pages/page-instances.js`). Colonnes lues : `Instance`, `Numero` (Text),
`date` (Date), `Heure` (DateTime, Europe/Paris), `Salle` (Reference → `Lieux`). Le widget écrit
`date`, `Heure` et `Salle`, et crée les colonnes suivantes à la première ouverture de la page :
`Mail_invitation_le` (Date), `CR_V0_le` (Date), `CR_V0_par` (→ `Annuaire`), `CR_PDF`
(Attachments : version PDF du compte rendu, exportée à la main depuis GFS une fois le texte relu),
`Mail_CR_le` (Date), `Duree_min` (Int, 07/12/2026 : durée propre à la séance, voir « Heure de fin d'une séance »), `Commentaire_cellule_op` (Text, 07/12/2026 : commentaire général de la cellule op, voir « Étape Cellule op »). Le 07/12/2026 la création automatique a été suspendue quelques heures puis **rétablie le 08/12** (voir « Interrupteur de la création de structure » plus bas). Depuis le 10/11/2026, `CR_lien_type` et `CR_lien` ne sont plus lues ni créées
(le compte rendu se rédige dans GFS, intégré à la page) ; si elles existent déjà dans le document,
elles sont simplement ignorées. Voir la section « Page Instances » plus bas.

## Page Instances

Tables et colonnes créées par le widget à la première ouverture de la page (`ensureTable` /
`ensureColumns`, droit d'édition requis). Les colonnes formule ne sont **jamais** écrites ; les
références sont écrites en identifiants (`['L', …]` pour les RefList) ; les dates en secondes UTC.

| Table | Colonnes |
| --- | --- |
| `Instances` (ajouts) | `Heure_debut` (Text, HH:MM), `Duree_min` (Int), `Etapes_actives` (ChoiceList, vide = toutes), `Relecteurs_CR` / `Invites_permanents` (RefList → `Annuaire`), `Modele_invitation` / `Modele_invitation_specifique` / `Modele_CR` / `Modele_notification` / `Modele_courrier_notification` (**références** vers la table des modèles de Publipostage+ depuis le 30/11/2026, voir « Références plutôt que texte » ; Text tant que cette table n'existe pas) — chacune avec une description (bulles d'aide du paramétrage) |
| `Instance_Points` | `Seance` (→ `Suivi_Instance`), `Ordre`, `Titre`, `Nature` (Validation / Discussion / Information), `Duree_min`, `Projets` (RefList → `Projets`), `Invites` (RefList → `Instance_Invites`), `Presentateurs` (RefList → `Annuaire` : qui présente le point, indépendant des invités ; ajoutée à la table existante par `ensureColumns`), `Parent` (Ref → `Instance_Points`, vide pour un point ; ajoutée par `ensureColumns` : fait de la ligne un sous-point), `Lie_a` (Ref → `Instance_Points`, colonne affichée `Titre`, ajoutée par `ensureColumns` : « ce point fait suite à celui-là », lien posé à la main entre deux séances, écrit sur le point le plus RÉCENT — voir « Lier à un autre point »), `Notes` (Text, ajoutée par `ensureColumns` : notes à la main sur le point, texte libre — voir « Notes à la main sur un point »), `En_option` (Bool, ajoutée par `ensureColumns` : point en option, sans horaire ni durée, affiché en bas — voir « Glisser entre niveaux et points en option »), `Notes_cellule_op` (Text, ajoutée par `ensureColumns` : commentaires de la cellule op sur le point — voir « Étape Cellule op »), `Grands_programmes` (RefList → `Grands_Programmes`, colonne affichée `Nom`, créée par le widget SEULEMENT quand la table `Grands_Programmes` existe : grand(s) programme(s) du point — voir « Grands programmes d'un point »), `Lien_type`, `Lien` |
| `Instance_Invites` | `Seance`, `Personne` (→ `Annuaire`), `Origine` (Liste permanente / Ajouté sur un point), `Ecrit_le`, `Passage_envoye_le`, `Passage_envoye_heure`, `Reponse` (À confirmer / Viendra / Excusé(e)), `Dispo_de`, `Dispo_a`, `Commentaire`, `Appel` (Présent(e) / Absent(e)) |
| `Instance_Relectures` | `Seance`, `Personne`, `Statut` (Modifs demandées / Validée ; pas de ligne = à relire), `Relu_le` |
| `Instance_Validations` | `Seance`, `Etape`, `Date`, `Par` (→ `Annuaire`) — une ligne par étape validée (les étapes « Mail d'invitation » et « Envoi du CR » se valident par leur date dans `Suivi_Instance`) |
| `Export_VP` | table plate lue par Sync+ vers l'outil de signature du VP (`signature/`). Écrites par le widget : `Seance`, `Projet`, `A_envoyer`, `Mis_a_dispo_le`, `Mis_a_dispo_par`. Formules : `Instance`, `Date_instance`, `Acronyme`, `Porteur`, `Labo_porteur`, `Montant`. `PDF_notification` (Attachments) : à alimenter côté Grist. Retour de Sync+ : `Signee`, `Signee_le`, `PDF_signe` |

Le bouton « Mettre à disposition du VP » n'est jamais automatique : il demande confirmation puis
écrit `Export_VP` ; il **ne modifie pas** `Notifications.notifications_Statut`, et le widget
n'ouvre jamais `PDF_signe`. Préférences par utilisateur dans `Preferences_Widget` :
`Inst_instance` (référence vers `Instances` depuis le 30/11/2026), `Inst_seances` (JSON), `Inst_etape`, `Inst_vue_ensemble` (variante de la vue d'ensemble, `C` par défaut ; l'ancienne colonne `Inst_vue` n'est plus lue), `Inst_odj_vue` (`timing` par défaut
ou `type`, ou `programme` depuis le 01/12/2026 : affichage de l'ordre du jour), `Inst_cadre` (JSON : `bandeau`, `cr`, `plein`, `hauteur` — voir
ci-dessous). Les deux dernières colonnes sont ajoutées à la table existante par `ensureColumns`.

**Composition des instances (10/11/2026).** Les invités par défaut d'une instance viennent de la table
« Composition instances » du document (en lecture seule, jamais modifiée par le widget). La table est retrouvée par son
nom (casse et ponctuation ignorées : `Composition_instances`, `COMPOSITION_INSTANCES`…) ; ses colonnes sont
retrouvées par leurs **types** (métadonnées Grist) puis leurs valeurs : une colonne qui désigne une instance (référence
vers `Instances`, ou texte portant le nom de l'instance) et une colonne qui désigne une personne (référence vers
`Annuaire`, liste de références, nom ou e-mail), le nom de la colonne départageant les cas ambigus. **Un numéro n'est
jamais lu comme une instance sans que la colonne soit une référence vers `Instances`** (une référence vers une autre table
est lue par le libellé de sa ligne ; un nombre ordinaire est ignoré) : sinon les numéros d'une autre table donnaient
les invités d'une instance à une autre (bug du 10/11, COPIL / Comité innovation). Un texte qui nomme deux instances
(« COPIL du comité innovation ») est ambigu, donc ignoré. Une ligne par membre ; une liste de personnes ou d'instances
sur une même ligne est acceptée. À l'étape Invités, **la corbeille retire n'importe quel invité de la séance** (liste
permanente comprise ; la liste permanente de l'instance n'est pas modifiée). Usage : (1) une **nouvelle séance** reprend la liste permanente + la composition (sans
doublon, origine « Liste permanente ») ; (2) à l'étape **Invités**, un bandeau propose d'ajouter les membres de la
composition qui ne sont pas invités à la séance ; (3) le **paramétrage** de l'instance affiche la table lue, les
colonnes reconnues avec leur type, le nombre de personnes retenues par instance et les membres (ou la raison pour laquelle rien n'est reconnu). Aucun filtre (membre actif,
suppléant, dates de mandat…) : toutes les lignes de l'instance comptent.

**Compte rendu validé automatiquement (10/11/2026).** Dès que la V0 est rédigée et que tous les relecteurs de
l'instance ont validé, l'étape Compte rendu se valide d'elle-même (ligne `Instance_Validations`, date du jour,
« Par » = la personne qui a fait le dernier geste). Seul ce dernier geste (V0 cochée ou dernier relecteur validé)
déclenche la validation : « Rouvrir l'étape » n'est jamais défait tout seul, et sans relecteur défini la V0 seule ne
valide pas (le bouton ✓ reste disponible). Une demande de modifications bloque la validation automatique.

**Ordre du jour : clavier et alignement (10/11/2026).** Les menus de recherche (projets, présentateurs, invités,
relecteurs…) se parcourent aux flèches (↓/↑, en boucle), Entrée choisit la ligne surlignée (à défaut le premier
résultat d'une recherche), Échap referme. La largeur du titre d'un point est fixe (proportionnelle à la liste) :
ajouter un projet, un présentateur ou un invité ne décale que ce qui est à sa droite, jamais vers la gauche.

**Place pour GFS (10/11/2026).** Étape Compte rendu : le bandeau du haut se replie (heure et salle
masquées), la carte relecteurs/téléchargement se replie en « V0 rédigée · 1/2 validé » + icône de
téléchargement dans l'en-tête de l'étape, la hauteur de GFS a trois tailles (écran, 1,5 fois, 2,5 fois :
le défilement de la page déplie alors GFS) et « Plein cadre » masque l'en-tête de l'appli et tous les
panneaux (GFS = hauteur de l'écran moins une barre de 46 px ; Échap ou le bouton pour revenir). Le plein
cadre ne s'applique que sur l'étape Compte rendu et tant que la page Instances est affichée ; l'iframe
de GFS n'est jamais recréée.

**Ordre du jour (10/11/2026).** Vue *Timing* : ordre de passage. Couleurs (12/11/2026, plus de
couleur par heure) : par priorité, la validation ressort franchement (bleu franc, fond teinté), la discussion
reste discrète (lavande pâle, 12/11 : le violet plein ressortait trop), l'information garde la
couleur par défaut, dans les deux vues. Vue *Par type* : tous les points (jamais un filtre), regroupés pour
validation, puis discussion, puis information ; l'ordre de passage n'est pas modifiable dans cette vue.
Le titre d'un point s'affiche toujours en entier (zone de texte qui grandit, dans sa propre colonne :
c'est lui qui prend des lignes, jamais le reste) et **prend tout l'espace libre**. **Un point tient
toujours sur une seule ligne** : la liste est une grille dont les colonnes sont communes à toutes les
lignes ; la colonne de droite (projets, présentateurs, invités, dossier) fait la largeur de la ligne la
plus chargée (au moins 300 px, au plus 45 % de la liste), le titre reçoit le reste. Tant qu'on ajoute
quelqu'un dans la réserve de 300 px, rien ne bouge ; au-delà, seule cette colonne s'élargit (le titre
cède la place pour toutes les lignes, colonnes alignées). Les noms de personnes passent en initiales
quand la liste est étroite (< 1560 px) ; le nom complet reste dans l'infobulle. Le bouton « Dossier du
point » est une icône seule (le nom du dossier lié est dans l'infobulle).

**Partie gauche d'une ligne compacte (27/11/2026).** Poignée (16 px) et flèches (16 px) sont plus étroites et la
colonne des heures n'est plus figée à 108 px : le début s'affiche en gras, la fin dessous en plus discret
(le tiret reste dans le texte, masqué par le style). Avant, plus de 160 px séparaient le bord de la ligne du titre.

**Étape Invités : états vifs (10/11/2026).** Réponse et appel du jour : pastille pleine, verte
(viendra / présent), rouge (excusé / absent) ou orange (à confirmer), icône blanche. Invitation écrite
et horaire de passage envoyés : pastille verte pleine ; horaire modifié depuis l'envoi : orange ; pas
encore fait : bouton cerclé. Les boutons « dès le début / jusqu'à la fin » du créneau actifs sont bleus
pleins. Couleurs dans la fin de `css/instances.css` (bloc « Étape Invités »).

**Instances présentées (10/11/2026).** Seules les instances dont le nom (colonne `Instances` de la
table `Instances`) est « CTO Innovation » ou « Comité innovation » (casse, accents et ponctuation
ignorés, mots entiers) apparaissent dans la page (boutons du bandeau) ; leurs séances seules sont
chargées. Si aucune instance ne porte l'un de ces noms, tout est affiché plutôt qu'une page vide.
Les règles sont dans `INSTANCE_RULES` (`js/pages/instances-logic.js`). Tant que
`Instances.Etapes_actives` est vide, « Comité innovation » suit 4 étapes (ordre du jour, invités,
mail d'invitation, compte rendu : ni cellule op, ni envoi du CR, ni notifications) ; les étapes écartées
restent visibles, grisées, dans la barre du haut, et absentes de la frise. Un paramétrage enregistré
l'emporte.

**Compte rendu (10/11/2026).** L'étape Compte rendu intègre GFS dans la page, par le même pont Grist
que publipostage+ dans la page Rédaction (`js/core/grist-bridge.js`) : GFS reçoit la ligne de la
séance (`Suivi_Instance`) comme enregistrement sélectionné ; ses réglages sont rangés sous la clé
`gfs` des options de ce widget. Adresse : celle d'une vue GFS déjà présente dans le document
(`_grist_Views_section`), sinon `https://lombre33.github.io/grist-widget-GFS/prototype/`, ou
`?gfs=<url>` sur l'URL du widget. Le bouton « Télécharger le CR » ouvre le **dernier** fichier de la
cellule `Suivi_Instance.CR_PDF` ; quand GFS écrit dans `Suivi_Instance`, la page relit ses tables.
L'onglet « PDF exporté » affiche ce même PDF dans la page.

**PDF du compte rendu : dépôt et lecture (24/11/2026).** L'onglet « PDF exporté » de l'étape Compte rendu
lit le PDF dans la page avec la visionneuse pdf.js (plus d'`iframe` natif, donc pas de bascule vers le
navigateur) ; GFS reste monté en arrière-plan. Quand `Suivi_Instance.CR_PDF` est vide, la zone propose
« Déposer le PDF » (bouton) ou un glisser-déposer sur la page : le fichier est envoyé comme pièce jointe
Grist (`CoreAttachments.upload`) puis ajouté à la cellule `CR_PDF` (`['L', ...ids]`, les pièces déjà
présentes sont conservées). Quand un PDF existe, le bouton devient « Nouvelle version » (ajoute à la
cellule, la page affiche la dernière) et « Télécharger le CR » reste actif. La colonne `CR_PDF`
(Attachments) est créée par le widget si elle manque. Les dépôts en cours sont suivis par séance
(`viewer.uploading`) pour bloquer le double envoi.

**Sous-points de l'ordre du jour (10/11/2026).** Un point peut avoir des sous-points : même table
`Instance_Points`, `Parent` renseigné, mêmes propriétés (titre, nature, durée, projets, présentateurs,
invités, dossier). Un seul niveau : une ligne dont le parent est absent ou est déjà un sous-point reste
un point. Repliés par défaut (bouton à droite du titre, avec le nombre ; état non retenu, seulement
pour la session) ; sous le dernier, une ligne « + Sous-point » et un rappel de durée. `Ordre` des
sous-points = rang parmi leurs frères ; les flèches ne déplacent qu'entre frères (le glisser-déposer, lui, change aussi de niveau : voir « Glisser entre niveaux et points en option »).
Durée (demande d'Antoine) : tant qu'**un** sous-point reste vide (durée 0), le point **garde sa durée**
et les sous-points renseignés s'y découpent (le premier commence avec le point, les autres s'enchaînent) ;
dès que **tous** ont une durée, le point **prend leur total** (champ grisé, la durée saisie n'est jamais
réécrite : elle revient si un sous-point est vidé). Renseignés au-delà de la durée du point avec un
sous-point encore vide : bouton orange et alerte non bloquante. Un sous-point neuf a une durée vide et la
nature de son point ; le curseur arrive dans son titre. Supprimer un point qui en porte demande
confirmation et emporte ses sous-points. Les invités (sujets, premier horaire de passage), les conflits
de disponibilité et les notifications liées comptent aussi les sous-points. Code : `L.dureeOf`,
`L.scheduleWithSubs` (`instances-logic.js`), `pointBlockHtml` (`page-instances.js`), fin de `css/instances.css`.

**Ordre du jour : clavier et glisser-déposer (12/11/2026).** Dans le titre d'un point, **Entrée**
enregistre le titre et ajoute un point juste après (un sous-point sous le même point si l'on édite un
sous-point ; rangs suivants décalés dans la même écriture), le curseur arrive dans le nouveau titre ;
rien si le titre est encore vide (pas de lignes vides en rafale). **Maj+Entrée** ou **Ctrl/Cmd+Entrée** :
retour à la ligne (comme GFS et publipostage+). Dans les autres champs (durée…), Entrée enregistre
seulement. Glisser-déposer : moitié haute d'une ligne = avant, moitié basse = après (le trait de dépôt
l'indique) ; une zone « Déposer ici pour mettre en dernier » apparaît en bas de la liste pendant le
glissement (aucune place perdue sinon). Depuis le 03/12/2026 : voir le paragraphe suivant (le centre
d'une ligne n'est plus « avant / après » : le point en devient un sous-point).
Code : `onEnter`, `addPoint`, `dropTarget`, `applyPlan` (`page-instances.js`).

**Glisser entre niveaux et points en option (Antoine, 03/12/2026).** « Glisser un point pour le passer en
sous-point ou en point classique, et vice versa » et « certains points seront en option : pas de timing,
ils apparaissent en bas ». Toute ligne a sa poignée (sous-points compris). **Sur une ligne de point :** tiers
haut = avant, tiers bas = après (sous ses sous-points), **centre = devient son dernier sous-point** (la ligne
s'entoure et une étiquette « Devient sous-point de ce point » se pose sur son bord, rien ne grandit ; le point
s'ouvre ensuite sur son nouveau sous-point). **Sur une ligne de sous-point :** moitié haute / basse = avant /
après ce sous-point, parmi les sous-points de son point (un sous-point glissé d'un point à l'autre change donc
de parent). **Un sous-point glissé entre deux points devient un point** (Parent remis à zéro, 15 min s'il n'avait
pas de durée). Deux niveaux seulement : un point qui porte des sous-points ne devient pas sous-point, donc **il n'y a pas de « centre »
pour lui** (07/12/2026, choix d'Antoine à la place du trait rouge de refus : la moitié haute d'une ligne = avant, la basse = après ;
sur un sous-point, il se place après son point). Le plan (`L.planPlacement`) refuse toujours `reason: 'subs'` en filet de sécurité.
La durée d'un point qui reçoit ou perd des sous-points suit la règle des sous-points (il prend leur total
quand tous en ont une) ; le message du bas le dit (« … dure maintenant 25 min (avant : 10 min) ») et **annule
d'un clic** (valeurs d'avant relues avant l'écriture). Tout part en une seule écriture groupée.
**Points en option :** colonne `Instance_Points.En_option` (Bool, créée par le widget, bulle d'aide). Un point
en option n'a ni horaire ni durée comptée (début = fin = fin du dernier point chronométré), passe après tous
les autres, ne retarde rien, n'entre ni dans les conflits de disponibilité ni dans l'horaire de passage d'un
invité ; sa durée saisie est conservée (elle revient s'il redevient chronométré). Ses sous-points le suivent
(sans horaire) ; la case n'a aucun effet sur un sous-point. On le met en option par le bouton-icône « Mettre en
option » de la colonne d'actions à droite de la ligne (déplacer, option, supprimer ; aucune largeur ni hauteur de plus : le
titre garde sa place, la carte ne grandit pas — Antoine, 03/12/2026 : la pastille d'abord posée sur le bord haut de la carte gênait), ou en glissant le point sur l'intitulé « En option » (premier des options) ou sur la zone
« Déposer ici pour mettre en option » du bas (dernier) ; il retrouve un horaire par le même bouton (allumé en bleu) ou en le glissant avant un point chronométré. L'intitulé « En option » (avec le nombre de
points) n'existe que lorsqu'un point l'est. Les flèches ne font pas passer un point d'un groupe à l'autre ;
un point neuf s'ajoute à la fin des points chronométrés (Entrée dans le titre d'un point en option : le
nouveau est en option aussi). Vue d'ensemble, Cellule op, invités et Récap affichent « option » à la place de
l'heure (Récap : ligne en pointillés, charge de la séance inchangée). Code : `L.schedule` /
`L.scheduleWithSubs` (options en dernier), `L.planPlacement`, `L.planOption` (logique pure), `toggleOption`,
`applyPlan`, `dropTarget` (`page-instances.js`).
**Glisser-déposer fiabilisé (Antoine, 07/12/2026 : « marche une fois sur deux, rien ne bouge »).** Cause : les 7 px entre deux cartes,
l'air autour de l'intitulé « En option » et la marge de la liste refusaient le dépôt (le navigateur n'envoie « drop » que si le dernier
« dragover » a été annulé), et le repère de la ligne survolée juste avant restait affiché. Règles désormais : **aucune zone morte**, tout
point de la liste (à 12 px près) désigne l'élément le plus proche à la verticale (`nearestDropSlot`) ; lâché dans l'interstice entre deux
cartes, le point s'insère entre elles ; dans le vide au-dessus de « En option », la moitié haute le laisse chronométré, la moitié basse le
met en option ; hors de la liste (plus de 12 px au-delà ou en dehors du volet), pas de dépôt et aucun repère. **Le repère est la vérité** :
un seul repère à la fois, et rien n'est surligné quand le dépôt ne changerait rien (sur soi-même, ou à la place où le point est déjà).
**Pas de rendu en plein glissement** (`dragLive` / `flushDragRender`) : un champ texte modifié juste avant de saisir la poignée repoussait
un rendu de 150 ms qui tombait en plein glissement (poignée remplacée, zones du bas refermées) ; il est refait au lâcher (garde-fou : plus
de nouvelle de la souris pendant 4 s = le rendu reprend). Près du haut ou du bas de la fenêtre, la page défile d'elle-même
(`onAnyDragOver`, aussi pour le Récap). Tests : `tests/suite-instances-glisser-balayage.js` (balayage de toutes les positions, à
plusieurs abscisses, sur `document.elementFromPoint` comme le navigateur).

**Grade du poste (12/11/2026).** `Postes2.grade` (lu seulement ; la fiche Poste ne l'écrit pas) :
`L.gradeKind` ne retient que « VP » (aussi « vice-président ») et « Directeur.trice etablissement »
(accents, casse et ponctuation ignorés) ; Agent, Direction service et assitant.e n'ont aucune couleur.
Un VP ressort en magenta plein (étiquette d'invité sur un point, pastille « VP » dans l'étape Invités ;
pas de bandeau sur la ligne, Antoine 12/11), un.e directeur.trice d'établissement en bleu-vert (pastille « Dir. »). Parmi les invités
**spécifiques** (ceux ajoutés sur un point ; ex-« spéciaux », renommés), les VP passent en premier, puis
les directeur.trice.s d'établissement (voir « Deux listes d'invités » ci-dessous).
Sans colonne `grade` (ou sans valeur), rien n'est coloré. Code : `gradeKind`, `sortGuests`
(`instances-logic.js`), `buildModel` (`instances-data.js`), `gradeClass` (`page-instances.js`), fin de
`css/instances.css`.

**Heure de début du CTO (12/11/2026).** `Suivi_Instance.Heure` est vide dans la plupart des séances
(la page affiche alors l'heure habituelle `Instances.Heure_debut`). Pour « CTO Innovation »
(`INSTANCE_RULES[].heures`, `instances-logic.js`), deux boutons **9h00 / 10h45** dans le bandeau
(à côté de l'heure ; masqués avec lui quand le bandeau est replié) écrivent l'heure choisie dans
`Suivi_Instance.Heure`, sur la date de la séance (message si elle n'a pas de date). Le bouton n'est mis en valeur que
quand l'heure est enregistrée dans la séance ; le sélecteur d'heure existant reste pour une autre
heure. Les autres instances n'ont pas ces boutons. Tout (points, invités, conflits) repart de la
nouvelle heure.
**Heure de début à la main (01/12/2026).** Le menu de l'heure (bandeau, toutes les instances) a, sous la date, un champ
« Heure exacte » pré-rempli avec l'heure affichée (l'heure habituelle de l'instance tant que la séance n'en a pas) :
on y tape n'importe quelle heure (`10:50`, `10h50`, `10.50`, `1050`, `9h` ; `L.parseClock`), elle s'écrit dans
`Suivi_Instance.Heure` comme un choix de la grille (même date, heure de Paris). Heure illisible : message, rien d'écrit,
menu ouvert ; même heure que celle déjà enregistrée : aucune écriture ; séance sans date : message. La grille au quart
d'heure et les boutons 9h00 / 10h45 restent. L'heure habituelle de l'instance (`Instances.Heure_debut`) est inchangée :
elle pré-remplit toujours les nouvelles séances, séance par séance on la modifie à la main.

**Deux listes d'invités (12/11/2026).** L'étape Invités sépare, par défaut et toujours, les **invités
spécifiques** (ajoutés sur un point), en tête sous leur titre violet, des **invités habituels** (liste
permanente, composition) ; les titres de section n'apparaissent que s'il y a des invités spécifiques.
Ordre par défaut dans chaque liste : (spécifiques seulement : VP, puis directeur.trice.s d'établissement)
puis les **excusés**, puis ceux qui **viennent**, puis les **à confirmer** (réponse à l'invitation, pas
l'appel du jour) ; un invité qui change de réponse change donc de rang. Le tri choisi par clic sur un
en-tête (Personne, Réponse, Appel du jour) s'applique ensuite DANS chaque liste, jamais entre les deux.
Code : `L.sortGuests`, `DEFAULT_REPONSE_RANK` (`instances-logic.js`), classes `gsec` (fin de `css/instances.css`).

**VP d'abord dans chaque liste (23/11/2026).** À critère de présence égal (le rang de réponse par défaut, ou le tri choisi
Réponse / Appel du jour), les **VP passent en premier**, puis l'**ordre alphabétique** sur le nom affiché (prénom d'abord), puis
l'ordre d'origine ; vaut pour la liste habituelle comme pour les spécifiques (où les directeur.trice.s viennent juste après les VP).
Le critère de présence reste au-dessus : un excusé passe avant un VP qui vient ; le tri « Personne » reste purement
alphabétique. Le grade vient de `Postes2.grade` : un VP dont le poste n'a pas la valeur « VP » dans cette colonne n'est pas
reconnu (ni pastille, ni tri).

**Durée de l'instance (12/11/2026).** Le sélecteur de durée du paramétrage (`Instances.Duree_min`)
propose tous les quarts d'heure de 30 min à 6 h, puis 7 h et 8 h (`L.DUREES` ; 1 h 45 pour un CTO) ;
une durée déjà enregistrée hors de cette liste reste affichée et cochée. Tant que `Duree_min` est vide,
« CTO Innovation » dure **1 h 45** (`INSTANCE_RULES[].duree`) et les autres instances 3 h ; une durée
enregistrée l'emporte. Le sélecteur d'heure de début, lui, est déjà au quart d'heure.

**Interrupteur de la création de structure (07/12/2026, incident ; rétablie le 08/12).** Antoine a eu « Error accessing document … [MetaTableModel: tableData not yet loaded] » (document inutilisable)
en ouvrant Instances, juste après la création de `Suivi_Instance.Duree_min` ; la création automatique a été coupée le temps de comprendre. **Cause (Antoine, 08/12) : une montée de version de Grist en cours
sur l'instance Dinum, pas le widget.** La création est donc **rétablie** (le widget crée lui-même ce dont il a besoin, règle du 18/11), avec un interrupteur de secours :
`InstancesData.config.autoSchema` (= `DEFAULT_AUTO_SCHEMA`, vrai). Coupé, ouvrir Instances n'écrit aucune structure (ni table, ni colonne, ni conversion, ni `_grist_*`, `Preferences_Widget` comprise) ;
`ensureSchema({ force: true })` reste la création voulue. Quand une colonne manque vraiment (création refusée à un compte sans droit de structure, ou interrupteur coupé), la page dit laquelle créer
à la main plutôt que d'écrire dans le vide (heure de fin : `Duree_min`, Entier ; commentaire général : `Commentaire_cellule_op`, Texte, table `Suivi_Instance`). Garde : `tests/suite-instances-schema-gel.js`.

**Heure de fin d'une séance (07/12/2026, Antoine : « j'ai pu changer l'heure de début, par contre impossible de changer l'heure de fin »).** La fin n'était que
« début + durée habituelle de l'instance », sans écriture possible (seul le paramétrage, qui change TOUTES les séances, y touchait). Désormais le bandeau montre
**début → fin dans une seule pastille, deux boutons** : la fin ouvre son menu (champ « Heure de fin exacte » lu comme l'heure de début par `L.parseClock`, quarts d'heure
après le début jusqu'à 8 h plus tard, « Habituelle · hh:mm » quand la séance a sa propre fin). Elle s'écrit **en durée** dans `Suivi_Instance.Duree_min` (Int, créée par le
widget, bulle d'aide ; `L.durationUntil` = fin − début) : **vide ou 0 = la durée habituelle de l'instance** (`Instances.Duree_min`, 1 h 45 pour un CTO) ; taper ou choisir la fin
habituelle efface la durée propre (jamais une durée propre égale à l'habituelle). Déplacer le début (grille, heure exacte, date) déplace la fin avec lui (durée conservée).
Fin illisible, égale au début ou avant lui : message, rien d'écrit, menu ouvert ; même fin que celle affichée : aucune écriture. Le bouton de fin est bleu quand la fin est propre à
la séance (code couleur : bleu = modifiée). La fin de la séance (`L.seanceDuree`) sert partout : « Fin prévue … après la fin » de l'ordre du jour, plage et boutons « jusqu'à la fin »
des invités, jauge et plage du Récap ; la durée du paramétrage reste celle des **nouvelles** séances et de celles qui n'ont pas la leur. Code : `endMenu` / `writeEnd` de `page-instances.js`,
`seanceDuree` / `durationUntil` de `instances-logic.js`, `dureeSeance` de `instances-data.js`, bloc `.in-tpair` de `css/instances.css`, tests `tests/suite-instances-heure-fin.js`.

**ODJ imprimable (08/12/2026, Antoine : « un bouton qui me sort un joli PDF en impression navigateur avec l'ODJ complet, les timings, les prénoms en entier : juste heures, projet, type, qui présente, qui est invité »).** Bouton « Imprimer l'ODJ » dans la
barre de l'étape « Ordre du jour » (avant « + », aucune ligne de plus ; absent d'une séance sans point). Il ouvre dans un **nouvel onglet** une feuille **A4 paysage** et lance la boîte d'impression du navigateur (« Enregistrer au format PDF ») ; onglet
refusé : la feuille s'imprime depuis un cadre caché de la page. **Aucune écriture dans Grist.** Contenu : en-tête (instance, séance, jour en toutes lettres, horaire de la séance, lieu), puis un tableau à six colonnes **Horaire · Type · Sujet · Projet ·
Présenté par · Invités** (le type juste avant le nom du point, demande d'Antoine du 08/12 ; étiquette colorée comme à l'écran : validation bleu, discussion violet, information gris, et barre de la même couleur à gauche de la ligne), une ligne par point dans l'ordre de passage (quel que soit l'affichage choisi à l'écran), ses sous-points juste dessous, les points en option à part (« En option · sans horaire »). Les noms sont **complets** (jamais d'initiales), les
invités — **seulement ceux du point**, jamais toute la liste de la séance — par ordre alphabétique sans doublon ; une cellule qui déborde passe à la ligne, rien n'est coupé ; aucune ligne n'est scindée entre deux pages et l'en-tête se répète ; **jamais de cellule vide** (un tiret) ; les notes et les commentaires de la cellule op ne
sont jamais imprimés. Le nom de fichier proposé au PDF est « ODJ <instance> n°<séance> - <date> ». Code : `js/pages/instances-print.js` (`buildSheet`, `sheetHtml`, logique pure), `printOdj` / action `odj-print` de `page-instances.js`, tests `tests/suite-instances-print.js`.

**Couleur des lignes d'invités (12/11/2026).** Dans l'étape Invités, la couleur d'une ligne suit la
**présence prévue** (réponse à l'invitation) : fond vert = viendra, rouge = excusé, blanc par défaut
(à confirmer). Un conflit de créneau reste signalé par une barre orange à gauche de la ligne et par
les sujets orange, sans changer cette couleur. Le grade (VP, directeur.trice) ne colore plus la ligne :
seulement sa pastille. Classes `rep-ok` / `rep-no` / `flag` (fin de `css/instances.css`).

**Présentateur = aussi invité (12/11/2026).** Choisir un présentateur sur un point qui n'est PAS dans la liste par
défaut de l'instance (`Instances.Invites_permanents` + composition) l'ajoute aux invités de la séance
(`Instance_Invites`, origine « Ajouté sur un point », donc dans la liste des invités spécifiques) et le relie au
point (`Instance_Points.Invites`). Une personne déjà invitée sur la séance (ajoutée ailleurs) est seulement reliée au
point, sans seconde fiche. Retirer un présentateur ne le retire PAS des invités (il peut être invité sans présenter) ;
le rechoisir ne recrée rien. Le menu « Présenté par » affiche « ajout aux invités » sous les personnes concernées.

**Vue d'ensemble : rail complet par défaut (12/11/2026).** Le fil de jalons de la vue d'ensemble montre par défaut
les 7 étapes (Cellule op ajoutée le 01/12/2026, placée après les Invités le 07/12/2026 ; variante C « Rail complet », choix retenu dans `Preferences_Widget.Inst_vue_ensemble`) ; les variantes A
(fil horizontal) et B (fil vertical) restent proposées et omettent les jalons 1 et 2 (déjà en tuiles). Jalons :
**1 · ODJ validé** (étape Ordre du jour : points, durée, conflits), **2 · Présence invités confirmée** (étape Invités :
`réponses reçues/invités`, viendra · excusés · à confirmer ; la validation reste manuelle), **3 · Mail d'invitation**
(date d'envoi, invitations écrites), puis le jalon **Timing envoyé aux invités** (sans numéro, horloge : horaires de
passage envoyés/à envoyer d'après `Instance_Invites.Passage_envoye_*`, « à renvoyer » quand l'horaire a changé ; un clic
ouvre l'étape Invités où se trouvent les boutons d'envoi), puis 4 · Compte rendu, 5 · Envoi du CR, 6 · Notifications.
L'étape Invités signale (alerte non bloquante) les invités qui n'ont pas encore répondu.

**Étape 3 · Mail d'invitation : la vue de la « Relecture & envoi » (27/11/2026).** L'étape portait GFS (12/11) ; or GFS
garde le dernier fichier ouvert (souvent le compte rendu) et le widget ne peut pas lui dire quel modèle ouvrir : « ce
n'est pas le bon modèle qui se lance ». L'étape reprend donc la vue à deux volets des notifications, sans GFS :
- **à gauche**, un bloc « Invités habituels » (UN mail pour toute la liste permanente et la composition : `Origine` ≠
  `point`, « 1 mail · n destinataires », une pastille « écrit » pour toute la liste, qui pose ou efface `Ecrit_le` de
  chaque habitué) puis, sous « Invités spécifiques » (ajoutés sur un point : un mail chacun), **une ligne par invité**
  avec son premier point, sa pastille « écrit » (`Ecrit_le`) et sa pastille « horaire de passage envoyé »
  (`Passage_envoye_*`, états envoyé / à renvoyer / pas de point) ;
- **à droite**, le mail **lu par Publipostage+ lui-même** (lecture épurée, même iframe pilotée que le courrier des
  notifications : `js/components/pp-reader.js`, un « dock » posé sur le volet), le modèle étant ouvert **par son nom** :
  `Instances.Modele_invitation` pour le bloc des habituels (la ligne présentée est la séance, `Suivi_Instance`),
  `Instances.Modele_invitation_specifique` (colonne créée par le widget, réglée dans le paramétrage de l'instance)
  pour un invité (la ligne présentée est `Instance_Invites`, dont partent les variables). Publipostage+ ne connaît
  qu'une table par chargement : deux iframes au plus (séance, invité) ; passer d'un invité à l'autre n'envoie que la
  ligne (`select by`), revenir aux habituels ne recharge rien. Si la lecture échoue (modèle absent de la liste,
  introuvable, page d'une autre origine), le volet se rabat sur le texte du mail lu par le widget, avec la raison.
- Au-dessus du texte : À / Cc / Cci / Objet (`VisaMail.prepareRow`, la résolution des variables des notifications mais à
  partir d'une ligne quelconque ; la liste habituelle part en copie cachée quand le modèle ne donne aucun destinataire),
  puis « Ouvrir dans ma messagerie » (réglage Zimbra comme pour les notifications), « Copier », « Marquer écrite » et,
  pour un invité, « Marquer l'horaire envoyé ». « Relire » relit modèle et lignes (iframe neuve).
- **« Modifier le modèle » se fait sur place** : Publipostage+ sort de la lecture épurée et passe en Édition, sur le même
  modèle et la même ligne (`PpReader.edit()`), le même bouton « Revenir à la lecture » la rétablit (`PpReader.read()`) ;
  changer d'élément pendant l'édition ramène la lecture.
- La carte du haut garde la date d'envoi (`Suivi_Instance.Mail_invitation_le`, qui valide l'étape), « Envoyé
  aujourd'hui » et les compteurs « mails écrits » / « horaires envoyés ». Plus de plein cadre ni de hauteur de GFS sur
  cette étape (ils restent sur Compte rendu et Envoi du CR). Tests : `tests/suite-instances-invitation.js`. Non validé
  dans un vrai Grist (le proxy de ce projet n'atteint pas Publipostage+).

**Étape 5 · Envoi du CR (24/11/2026).** Comme l'invitation, cette étape héberge GFS (même iframe, mêmes
réglages) : la barre affiche le modèle du mail (`Instances.Modele_CR`, réglé dans les paramètres de
l'instance), l'état, un bouton « PDF du CR » (télécharge le dernier fichier de `CR_PDF`) ou « PDF du CR à
déposer » (renvoie à l'étape Compte rendu › PDF exporté) et, en plein cadre, la date d'envoi
(`Suivi_Instance.Mail_CR_le`, qui valide l'étape) avec « Envoyé aujourd'hui ». Le mail lui-même se rédige et
s'envoie dans GFS, comme l'invitation. Les boutons d'action pleins (`.in-pillbtn`) ont un texte blanc
explicite : sans cela `.in-root button{color:inherit}` les rendait illisibles.

**Choix de l'instance dans la page (16/11/2026).** Le menu déroulant « Instances » de la barre de navigation est
supprimé : « Instances » est un simple bouton qui ouvre la page. Le choix d'instance est dans le bandeau de la page,
à la place de l'ancien badge (même ligne, aucune place verticale en plus) : un bouton radio par **instance principale**
(`principal: true` dans `INSTANCE_RULES` : CTO Innovation, Comité innovation), l'instance affichée en bleu, et une icône
« ⋯ Autres instances » qui ouvre le menu des autres (vide pour l'instant : COPIL et COT seront ajoutées plus tard,
en les déclarant dans `INSTANCE_RULES`). Une instance non principale choisie prend la place d'un bouton. Flèches
gauche/droite = instance voisine (focus conservé). Sans aucune instance principale reconnue (noms différents dans
Grist), les deux premières font les boutons. Le choix reste retenu par utilisateur (`Preferences_Widget.Inst_instance`).
`tests/index.html` reproduit le bouton de la barre : à garder identique à `index.html`.

**Étape Invités : la réponse disparaît après l'appel (17/11/2026).** La colonne « Réponse » (À confirmer / Viendra /
Excusé) n'a plus d'objet une fois l'appel du jour fait : elle disparaît **pour la personne** dont `Instance_Invites.Appel`
est renseigné (case vide, grille alignée), et **toute la colonne** disparaît quand l'appel est fait pour tout le monde
(la grille perd une colonne). La réponse reste lisible au survol des boutons d'appel (« avait répondu : viendra ») et un
**œil** dans l'en-tête « Appel du jour » (visible dès qu'un appel est fait) la réaffiche pour tous, puis la recache
(état de session, non retenu). Effacer un appel (re-clic) ramène la réponse de la personne et la colonne. Conséquences :
la couleur de la ligne suit la présence constatée une fois l'appel fait (présent vert, absent rouge ; avant : la
réponse) ; un tri par réponse enregistré ne s'applique pas tant que la colonne est masquée ; l'appel vaut réponse pour
l'alerte « n'ont pas encore répondu » de l'étape et pour le jalon « Présence invités confirmée » (« x/y confirmés »).

**Étape Notifications : vue « Relecture & envoi » (23/11/2026).** Dans l'en-tête du panneau de l'étape 6, un sélecteur
**Suivi | Relecture & envoi (n)** (n = notifications pas encore transmises ; aucune ligne de plus) ; « Suivi » reste la vue par
défaut, le choix est retenu par utilisateur (`Preferences_Widget.Inst_notif_vue`). La relecture a trois volets : la liste des
projets de la séance à notifier | le **mail** | le **courrier**. **Lecture seule** : le widget n'écrit rien dans `Notifications`
ni dans `Projets` (« Transmise au porteur » se pose à la main dans Grist) ; seuls un toast et les préférences sont écrits.
- **État d'une notification** (`L.notifReviewState`) : « Transmise » si `notifications_Statut` est « 7) » ou plus ; « Signée » si la
  colonne PJ **`Projets.Notifications_Signees`** est remplie (c'est ce critère, pas le statut : « 6) Signée » sans fichier reste
  « À signer ») ; sinon « À signer ». Seules les notifications « À signer » ont une case à cocher.
- **Mail** : modèle de type e-mail de Publipostage+ choisi dans le paramétrage de l'instance (`Instances.Modele_notification`),
  lu par `VisaMail.prepare` (même moteur que l'enveloppe « Demande de visa ») : À, Cc, objet, corps, points à vérifier. Aucune
  pièce jointe n'est prévisualisée : la ligne dit « À glisser manuellement dans l'email depuis Zimbra » (`mailto:` ne joint rien).
  « Ouvrir dans ma messagerie » et « Copier » sont grisés tant que la notification n'est pas signée. Case **Zimbra** (retenue par
  utilisateur, `Inst_messagerie`) : adapte le lien pour Zimbra. Bouton « Relire » : relit `Projets`, `Notifications`, le modèle
  (une notification signée déposée entre-temps passe alors de « À signer » à « Signée »).
- **Courrier** : tant que la notification n'est pas signée, aperçu du modèle de type « document » de Publipostage+ choisi dans
  `Instances.Modele_courrier_notification` (`VisaMail.prepareDocument` : variables remplacées, HTML nettoyé, Shadow DOM ; ce que le
  widget n'évalue pas — conditions, boucles, calculs — est signalé, jamais deviné : le PDF officiel reste celui de Publipostage+).
  **Dès que `Notifications_Signees` est remplie**, le volet n'ouvre plus la version Publipostage+ mais la pièce jointe (visionneuse
  pdf.js du widget, `PdfViewer.mount`, lue avec la preuve d'accès sur la cellule `Projets/Notifications_Signees/<ligne>`) ; le
  volet n'est pas relu à chaque rendu (case cochée, clic).
- **Courrier lu par Publipostage+ lui-même (23/11/2026)** : pour une notification « À signer », le volet n'affiche plus un rendu refait par le widget (variables
  vides, mise en page défaite) mais le **mode « Lecture épurée » de Publipostage+** (`js/components/pp-reader.js`, `PpReader`) : une iframe de Publipostage+ pontée par
  `GristBridge` (comme la page Rédaction), pilotée comme `keepReadMode` — liste des modèles (`#template-select` + évènement `change`), ligne « Lecture épurée »
  du menu puis clic sur « Mode lecture ». Le document est celui que compose Publipostage+ : conditions, textes conditionnels, valeurs calculées, macro-modèles, page,
  marges, logos. **Changer de projet ne recharge rien** : l'iframe vit dans un **dock** (`<div data-region="dock">`) hors du rendu, posé par-dessus le volet
  (`placeDock` : position mesurée, recalée par `ResizeObserver`, redimensionnement, sondage 500 ms), parce qu'un nœud déplacé recharge son iframe et que
  `render()` recrée tout ; seule la **ligne envoyée** change (`bridge.select(ligne, table)`, ~40 ms en local). L'iframe se crée à la première
  notification « À signer » et reste (masquée sur une notification signée : visionneuse PDF) ; elle repart neuve à « Relire » et au retour de « Modifier le modèle »
  (`nonce`). Modèle cherché par son nom (`VisaMail.findModel` → id de ligne), table et ligne par `PageRedaction.resolveLinked` (même choix de table que
  la Rédaction : Notifications puis Projets). **Repli** : si la lecture épurée échoue (page d'une autre origine, modèle absent de la liste de Publipostage+ — échec
  après ~2 s —, délai de 30 s), le volet affiche l'aperçu simplifié du widget (`prepareDocument`) avec la raison en bandeau ; aucun nouvel essai à chaque projet,
  « Relire » réessaie. Le **mail** reste lu par `VisaMail.prepare` (texte brut pour le `mailto:`). À la première ouverture de Publipostage+ sur un poste, son
  écran « Nouveautés » apparaît une fois (même origine : s'il a déjà été fermé ailleurs, il ne revient pas).
- **Largeur sur grand écran (23/11/2026, écran 1900×1080)** : le conteneur de l'appli (`.container`, 1280 px max dans `style.css`) prend toute la largeur tant que la page
  Instances est affichée (`css/instances.css` : `.container:has(#view-instances:not(.hidden)){max-width:2560px}`, sans JavaScript) ; les autres pages gardent 1280 px. Les trois volets
  de la relecture grandissent (liste fixe, mail 1, courrier 1,6) ; sous 1280 px rien ne change, et sur petit écran les volets passent à la ligne (liste + mail, puis le courrier dessous).
- **« Modifier le modèle » (23/11/2026, maquette)** : sur l'en-tête du mail et du courrier (crayon seul tant que le volet fait moins de 640 px, avec son libellé au-delà),
  grisé sans modèle choisi, absent d'une notification signée. Ouvre la page **Rédaction** pour le projet affiché avec le modèle du volet
  (`PageRedaction.open(projet, { modelId, from: 'view-instances', crumb })`) : publipostage+ s'ouvre sur ce modèle **en Édition** (liste + `change`, puis clic sur « Mode édition »
  au besoin ; la personne qui agit reprend la main ; le mode Lecture par défaut n'est pas appliqué). « ← Retour » ramène aux Instances (et non à Administratif), relit
  Publipostage+ (`VisaMail.clearCache`, `renderInstances`) et retire l'iframe de la Rédaction (la prochaine ouverture depuis Administratif repart en Lecture). Le diagnostic de
  la Rédaction a une ligne « Modèle demandé par une autre page ».
- **« Tout générer (n) »** (sous la liste, pour les courriers cochés) ouvre les courriers dans **une page à imprimer, un par feuille**
  (impression ou « Enregistrer en PDF ») : le widget ne pilote pas l'export PDF de Publipostage+. Il n'enregistre ni ne marque rien.
- **Noms de Publipostage+ (23/11/2026)** : l'app passe ses tables et ses colonnes à l'anglais (traducteur `js/schema-columns.js` de son dépôt, qui
  renomme les documents à la première lecture). Le widget lit **les deux jeux de noms, colonne par colonne, l'anglais d'abord** (`visa-mail.js` :
  `MODELS_TABLES`, `LINKS_TABLES`, `readFirst`, `field` ; `page-redaction.js` : `readFirstTable`, `column`) : `Publipostage_Templates` ou
  `Publipostage_Modeles` (`Name`/`Nom`, `Content`/`Contenu`, `TemplateType`/`TypeModele`, `Subject`/`Objet`, `To`/`Destinataires`, `Cc`, `Bcc`/`Cci`,
  `HeaderFooter`) ; `Publipostage_TableLinks` ou `Publipostage_LiensTables` (`TargetTable`/`TableCible`, `TargetColumn`/`ColonneCible`,
  `SourceColumn`/`ColonneSource`, `SourceTable`/`TableSource`, `Mode`). Les valeurs de type (`email`, `document`, `reglages`) ne changent pas. Quand
  aucune table des modèles ne se lit, l'erreur `models-table-missing` porte `detail` : le nom de chaque table essayée et la cause de chaque lecture,
  affichée dans le paramétrage et dans le popover de la demande de visa.
- **Choix des modèles (23/11/2026, correction)** : les quatre modèles du paramétrage de l'instance (invitation, envoi du CR, mail et
  courrier de notification) se choisissent dans une **liste déroulante lue dans la table des modèles de Publipostage+** (`VisaMail.modelOverview` :
  type `email` pour les trois mails, `document` pour le courrier, ligne `reglages` exclue) ; la liste native (`datalist`) ne s'ouvrait pas
  au clic et l'ancienne source (`GFS_Fichiers`, les PDF que GFS garde) ne contient pas de modèles. Un modèle enregistré mais absent de la
  table reste affiché « (introuvable dans Publipostage+) ». Table absente ou aucun modèle de ce type : champ libre, et sous les champs le
  widget dit ce qu'il a vu (« la table des modèles de Publipostage+ n'a pas pu être lue (Publipostage_Templates : … ; Publipostage_Modeles : …) » ou « Aucun modèle de type e-mail trouvé
  (4 modèles lus : document 3, presentation 1) »).
- **Macro-modèles (23/11/2026)** : un modèle de type `macro` (un document assemblé : page de garde, annexes) est proposé pour le **courrier**, rangé
  à part (« Macro-modèles ») dans la liste. Sa colonne `Content` porte du JSON `{ slots: [...] }` (`js/macro-templates.js` de Publipostage+) : une
  position est `fixed` (un modèle, `modeleId` = id de ligne de la table des modèles) ou `conditional` (le modèle de la **première règle**
  `{ column, operator, value, modeleId }` qui convient, sinon `defaultModeleId`) ; `hiddenModeleIds` écarte un modèle ; les fragments sont séparés
  par un saut de page. Règles évaluées par `visa-mail.js` (`compareValues`, port réduit de `js/condition-rules.js`) : `=`, `≠`, `>`, `<`, `≥`, `≤`,
  `contient`, `vide`, `non vide` sur texte, nombre (virgule décimale), date (jj/mm/aaaa ou aaaa-mm-jj), booléen (oui/non), liste (`=` = contient) ;
  colonne nue (fiche Notifications d'abord, puis le projet) ou `Table.Colonne`. **Signalé, jamais deviné** : comparaison à une autre colonne
  (`valueColumn`), annexe qui n'est pas un document, annexe dont le modèle n'existe plus, colonne de règle introuvable (la règle ne convient pas).
- **Page du courrier (23/11/2026)** : la feuille garde la forme de la page du modèle (colonne `Margins` : marges en mm, `orientation`, `format`
  A3 à A6 ou libre ; A4 portrait et marge de 28 pt sans réglage ; un macro-modèle prend ses propres marges) à sa taille réelle (794 px pour l'A4) ;
  un **zoom CSS** l'ajuste à la largeur du volet (`fitSheet`, `ResizeObserver`), donc élargir le volet ne recompose rien. Les éléments en position
  absolue du modèle (logo) restent dans la feuille (`position:relative; overflow:hidden`). Le volet courrier est plus large par défaut.
- **Agrandir le mail ou le courrier (23/11/2026)** : bouton `rev-big` dans l'en-tête de chaque volet ; la classe `in-big-mail` / `in-big-doc` du
  conteneur masque l'autre volet (la liste reste) : **aucun rendu, aucune relecture** (le courrier garde son nœud), la feuille se re-zoome seule.
  Retenu par utilisateur : `Preferences_Widget.Inst_notif_large` (`''`, `mail` ou `doc`).
- **Filtre par programme (27/11/2026)** : un bouton « Programmes » (entonnoir) dans l'en-tête de l'étape, à côté de « Suivi | Relecture & envoi » (aucune ligne
  de plus), montré seulement quand la séance compte plusieurs programmes ou qu'un filtre est actif. Menu à cases (il reste ouvert pour en cocher plusieurs ;
  « Tous les programmes » efface) avec l'effectif de chaque programme ; une fois filtré, le bouton dit le programme (ou « 2 programmes ») et « n/total ».
  Le programme d'un projet est `Projets.Programme` (ou `Programme_Axe_InnovationS`, comme le Kanban) lu dans `Programmes.Programme` ; sans programme :
  « Sans programme ». Le filtre ne touche que la liste de cette vue : le badge du sélecteur, la vue « Suivi » et les données ne changent pas ; « Tout
  générer » et la case « tout cocher » ne concernent que les notifications affichées ; si le projet affiché est masqué, le premier de la liste filtrée
  prend sa place. Un filtre qui ne correspond à rien dans la séance (programme retenu absent) affiche « Aucune notification pour ce programme » et « Tout
  afficher ». Retenu par utilisateur : `Preferences_Widget.Inst_notif_programmes` (Text, tableau JSON de libellés, colonne créée par le widget).
- **Vitesse (23/11/2026)** : changer de projet relisait tout Grist (métadonnées, modèles, tables liées, projets), deux fois (mail et courrier). Avec
  l'option `cache: true` (celle de cette vue), `VisaMail` garde 2 minutes les lectures de tables (réussies ou en échec) et les résultats prêts
  (`peek(kind, args)` les rend sur-le-champ : pas de « Lecture du modèle… » entre deux projets) ; `clearCache()` les jette : bouton « Relire »,
  données du widget rechargées (`renderInstances`), retour sur la fenêtre (`focus`, `visibilitychange`). Les lectures d'une préparation partent en
  parallèle (avant : à la suite), et après l'affichage du projet courant les autres notifications de la séance se préparent en arrière-plan, une à
  la fois (`warmReview`). Sans `cache`, tout se relit comme avant (Administratif, demande de visa).
- Colonnes ajoutées par `ensureColumns` : `Instances.Modele_notification`, `Instances.Modele_courrier_notification`,
  `Preferences_Widget.Inst_notif_vue`, `Preferences_Widget.Inst_messagerie`, `Preferences_Widget.Inst_notif_large`, `Preferences_Widget.Inst_notif_programmes`. Non validé dans un vrai Grist (le proxy de ce projet
  n'atteint ni Publipostage+ ni les pièces jointes). Code : `notifReviewState`, `pickReviewItem` (`instances-logic.js`), `reviewHtml`,
  `ensureMail`, `syncReviewDoc`, `openReader`, `placeDock`, `generateLetters` (`page-instances.js`), `PpReader` (`pp-reader.js`), `findModel`, `prepareDocument`, `listDocumentModels` (`visa-mail.js`),
  `PdfViewer.mount` (`pdf-viewer.js`), bloc « Étape Notifications — vue Relecture & envoi » de `css/instances.css`, tests
  `tests/suite-instances-relecture.js`, `tests/suite-pp-reader.js` (faux Publipostage+ : `?reading=1`, `?models=`), `tests/suite-redaction.js` (ouverture d'un modèle). `node tests/run-headless.js --only=<texte>` ne joue que les suites dont le nom contient ce texte.
- **Récap des instances à venir (30/11/2026)** : 3e segment du choix d'instance du bandeau (« Récap », après CTO Innovation et Comité innovation ; flèches du clavier comprises).
  Il remplace la ligne des étapes par « 6 mois | 12 mois », « Détail | Compact » (**Compact par défaut**, 01/12/2026), « Tri » (Heure | Type | Programme, 01/12/2026), « Passées » et « Séances vides » (aucune ligne de plus ; le bouton « Liens » a disparu, voir plus bas). La page montre, sur une
  grille commune, les séances à venir (aujourd'hui compris, sur l'horizon : même quantième dans 6 ou 12 mois) de CTO Innovation à gauche et de Comité innovation à
  droite, par mois, avec les points déjà inscrits à l'ordre du jour : carte = tuile de date, n°, « Prochaine » (la première à venir de l'instance), plage horaire,
  jauge (somme des durées des points / durée de l'instance, orange au-delà), puce « n/total » des étapes validées, repli ; point = heures empilées, barre et teinte
  de la nature, titre (« Titre du point » en gris s'il est vide), initiales des présentateurs, acronymes des projets, durée ; sous-points indentés. Lecture seule :
  cliquer une séance ou un point l'ouvre à l'étape « Ordre du jour » de son instance (le point est amené à l'écran, son point parent déplié) ; « + Point » d'une séance
  sans point ouvre la séance et y ajoute un point. **Liens AU SURVOL (01/12/2026, 15:31 ; Antoine : « les liens c'était une mauvaise idée, plutôt avoir au survol d'un point on dessine le lien
  et surbrillance du ou des autres points reliés », et le grand vide creusé dans la carte)** : par projet (`Instance_Points.Projets`, points ET sous-points), les passages triés
  par date et heure ; deux passages consécutifs dans deux instances différentes sont reliés (jamais deux passages de la même instance) ; les liens posés à la main s'y ajoutent (trait plein bleu).
  **Plus aucun trait affiché en permanence et plus de points mis face à face** : les cartes n'ont plus de lignes de décalage. Au survol (ou au focus clavier) d'un point qui a des liens, ses traits
  se dessinent (une des 4 voies de la gouttière, ou un trait en face quand les deux lignes coïncident) et les autres points reliés sont en surbrillance ; un sous-point replié accroche ses liens à la ligne de son
  point, une séance repliée à son en-tête. Techniquement : chaque cellule de trait porte `data-ln` (numéro du lien), chaque ligne reliée `data-lns` ; le JS (`onLinkEnter`/`onLinkLeave`) pose
  `in-lkon` / `in-lkhl` sans refaire le rendu. **Sous-points repliés par défaut** : une ligne par point, un petit bouton « n ▸ » (le nombre de sous-points) à sa droite les montre ou les cache (réglage de
  la session, non retenu) ; ils restent comptés dans la séance ; une recherche les montre tels quels. **Tri global** (un seul réglage pour toutes les séances, `Inst_recap.tri`) : Heure (ordre de passage, défaut),
  Type (validation, discussion, information) ou Programme (premier grand programme du point dans l'ordre de la table, sans programme en dernier, avec la pastille du programme sur la ligne ; le bouton n'existe
  que si la table `Grands_Programmes` a des lignes) ; un sous-point suit son point ; sous 1480 px de bandeau les trois boutons n'ont que leur icône. **Pastilles contenues dans la carte** (« des trucs qui dépassent ») :
  2 pastilles de projet au plus en Compact (3 en Détail) puis « +N » (liste complète en infobulle), une pastille longue se raccourcit (points de suspension), et la cellule coupe tout ce qui irait au-delà de la
  carte. Retenu par utilisateur : `Preferences_Widget.Inst_recap` (Text, JSON `{actif, horizon,
  v, dens, passees, vides, tri, q}` ; l'ancien `liens` est ignoré), colonne créée par le widget ; `v` = 2 depuis le 01/12/2026 : une préférence enregistrée sans `v` ne garde pas sa densité « Détail », qui n'était alors pas un choix, et repasse en Compact une seule fois) ; le repli des cartes ne l'est pas. Aucune nouvelle table.
  **Séances passées (01/12/2026)** : le bouton « Passées » ajoute à la grille les séances passées (avant aujourd'hui) des mêmes mois que l'horizon, en arrière (6 mois à venir + 6 mois passés, ou 12 + 12), dans
  l'ordre du temps (le plus ancien en haut). Elles sont en gris clair (`in-past`), « Prochaine » ne change pas, « Séances vides » vaut pour elles aussi (un projet relie une séance passée à
  une séance à venir, au survol). La page s'ouvre sur le mois de la prochaine séance (`data-now`, un seul saut : au clic sur « Passées », au changement d'horizon, à l'ouverture du récap). Éteint : seules les séances à
  venir. Retenu par utilisateur (`Inst_recap.passees`). En recherche, le bouton est grisé et sans effet. Sous 1280 px de bandeau, les boutons « Passées / Séances vides » ne gardent que leur icône.
  **Recherche dans les ODJ passés (01/12/2026)** : champ dans le bandeau du récap (à droite, flexible 140–260 px ; sous 1150 px de bandeau les boutons ne gardent que l'icône, rien ne passe
  à la ligne en plus). Tant qu'il est rempli, la grille ne montre plus les séances à venir mais, de la plus récente à la plus ancienne, les séances PASSÉES (date avant aujourd'hui, la
  séance du jour est exclue) de CTO Innovation (colonne de gauche) et de Comité innovation (colonne de droite) qui ont au moins un point trouvé ; chaque carte garde l'instance, le n°, la date
  et un en-tête « n séances / n points » (les points trouvés seulement). Un point est trouvé si TOUS les mots tapés (sans casse ni accents, dans le désordre) figurent dans son titre,
  l'acronyme, le titre ou le type du projet, les présentateurs ou la nature ; le nom de l'instance n'est pas cherché. Un sous-point trouvé s'affiche avec son point parent en repère estompé
  (non compté, jamais relié). Les liens entre projets s'appliquent aux résultats (au survol) ; « Horizon » et « Séances vides » sont grisés (sans effet). Saisie : seule la grille se
  redessine (le champ garde le curseur) ; croix ou Échap = effacer ; la valeur est retenue à la fin de la saisie (`Inst_recap.q`, 80 caractères au plus ; une valeur illisible est ignorée). Non validé dans un vrai Grist. Code : `js/pages/instances-recap.js`
  (logique pure : `buildCards`, `linkPairs`, `layout`), section « Rendu — récap » de `page-instances.js`, bloc « Récap » de `css/instances.css`, tests `tests/suite-instances-recap.js`.

- **Lier à un autre point (01/12/2026, demande d'Antoine : « les projets ne suffisent pas » pour relier les points d'un ODJ à l'autre ; maquette A validée le jour même, https://claude.ai/artifact/4hDyCs1XR2nUAZFXSuExvF)** :
  un bouton « ⛓ » (dans un petit groupe avec les puces de liens) sur la ligne de chaque point et sous-point de l'ordre du jour (dans le bloc des projets / présentateurs : aucune ligne de plus), entre les invités et le dossier ;
  un seul bouton à l'icône ⛓ plutôt qu'une icône de groupe + un « + » comme dans la maquette : ~35 px de plus par ligne dans la colonne de droite au lieu de ~52, car cette colonne rogne le titre (colonne de droite : 340 px au moins et 49 % de la liste au plus, contre 300 px et 45 % avant ; le test de compacité de la partie gauche de la ligne est mesuré à 1190 px au lieu de 1154). **Donnée** :
  une seule colonne, `Instance_Points.Lie_a` (Ref → `Instance_Points`, affiche le titre, créée par le widget, bulle d'aide) = « ce point FAIT SUITE à celui-là ». Elle est écrite sur le point le plus
  RÉCENT des deux (sens déduit de la date de la séance, puis de son heure, puis de son identifiant) ; « repris dans » se déduit en cherchant les points qui pointent vers un point (aucune colonne
  de plus, rien à tenir à jour des deux côtés). Un point fait suite à UN SEUL point (en choisir un autre remplace le lien) ; plusieurs points peuvent faire suite au même ; deux points d'une même séance
  ne se lient pas ; une référence qui ne mène nulle part (point supprimé) est ignorée ; supprimer un point remet à zéro le `Lie_a` des points qui lui faisaient suite. **Puces** : « ← CTO n°13 »
  (fait suite à) et « → Comité n°22 » (repris dans) se lisent sur les DEUX points (libellé = premier mot de l'instance + n°, nom entier si deux instances commencent par le même mot ; infobulle : titre,
  séance, date) ; un clic sur le nom ouvre la séance liée (point amené à l'écran, point parent déplié) ; la croix retire le lien. **Fenêtre** (bouton « + », sans autocomplétion libre) : titre du point,
  recherche, choix « autres instances | Toutes » (retenu par utilisateur : `Preferences_Widget.Inst_lien_portee`, `other` ou `all`, colonne créée par le widget ; une seule autre instance : son nom),
  **Suggestions** (les 3 meilleurs points des 3 séances les plus proches en date de chaque instance proposée, hors la séance du point ; score = 10 par mot de titre commun — sans accents ni casse, au
  singulier, hors mots courants et intitulés de routine « approbation du compte rendu », « questions diverses » — + 8 par projet commun + bonus de proximité 3/2/1/0 selon le rang de la séance ; au moins
  un mot ou un projet commun ; raisons « titre proche » / « même projet : X », mots communs en évidence), puis **Séances proches** (de la plus ancienne à la plus récente, tous les points) ; la recherche
  (tous les mots, dans le désordre, dans le titre ou les projets du point) parcourt TOUTES les séances des instances proposées, les plus proches en date d'abord (10 au plus, le total est annoncé) ;
  seul le corps de la fenêtre se redessine à chaque lettre (le champ garde le curseur) ; flèches et Entrée comme dans les autres menus ; la fenêtre s'ouvre vers la gauche quand elle dépasserait de l'écran.
  Un clic sur un point candidat pose le lien et ferme la fenêtre ; un clic sur un point déjà lié le retire (la fenêtre reste ouverte) ; le message du bas (« Lié : … — cliquez ici pour annuler ») annule d'un clic
  en réécrivant l'ancienne valeur de `Lie_a` (Ctrl+Z de Grist reste possible). **Récap** : les liens posés à la main s'AJOUTENT aux liens par projet (les deux se tracent) : même gabarit (face à face le même
  mois, sinon une voie de la gouttière), en trait PLEIN bleu (`hand`) alors que le lien par projet est un pointillé gris ; une paire reliée des deux façons n'est tracée qu'une fois, en plein ; un lien entre
  deux points de la même instance n'a pas de gouttière : pas de trait, mais le point porte son repère ⛓ (Détail et Compact) et son infobulle (« Fait suite à … · Repris dans … ») ; le bouton « Liens » éteint tous
  les traits (le repère reste). Rattrapage dans la foulée : les extrémités des liens par la gouttière avaient perdu leur trait vertical (la classe `rcbar0/1` du rendu avait été renommée `rcardar0/1` dans le CSS lors du
  renommage `rcb` → `rcard` du 30/11) ; testé. Non validé dans un vrai Grist. Code : `js/pages/instances-links.js` (logique pure : `index`, `chips`, `pairs`, `toggle`, `suggestions`, `groups`, `search`, `highlight`),
  `instances-data.js` (`Lie_a`, `Inst_lien_portee`), `instances-recap.js` (`linkPairs(cards, hand)`, `layout(cards, { hand })`), section « Lier à un autre point » de `page-instances.js`, blocs « liens POSÉS À LA MAIN » et
  « Lier à un autre point » de `css/instances.css`, tests `tests/suite-instances-links.js`.

- **Notes à la main sur un point (01/12/2026, demande d'Antoine : « sur les points, pouvoir mettre des notes à la main sur chaque ODJ, pas forcément par défaut mais possible via un clic sur une icône »)** :
  une colonne texte `Instance_Points.Notes` (créée par le widget, bulle d'aide ; pas de table en plus) et une icône « note » en bout de la cellule du titre de chaque point et sous-point (à droite de la flèche des sous-points,
  donc alignée d'une ligne à l'autre ; pastille pointillée = pas de note, pleine = une note existe, avec son texte en infobulle ; 22 px, la ligne ne grandit pas). **Repliée par défaut** : un clic ouvre une zone de texte pleine
  largeur juste sous la ligne (curseur dedans, deux lignes au départ, elle grandit avec le texte jusqu'à 280 px puis défile), un second clic la ferme. L'état ouvert/fermé est propre à la session (rien n'est enregistré : à la
  réouverture de la page tout est replié) ; le texte s'écrit à la sortie du champ (Entrée = retour à la ligne, pas de nouveau point comme dans un titre) ; la vider efface la note. Les notes sont internes : elles ne partent ni dans l'invitation,
  ni dans le suivi des invités, ni dans les notifications. Elles font partie du bloc du point (glisser un point sous un point dont la note est ouverte place le trait de dépôt sous la note). Prévu ensuite (maquette à valider, non codé) :
  l'étape « Cellule op » après l'ODJ reprendra ces notes. Non validé dans un vrai Grist. Code : `instances-data.js` (`Notes`), `noteBarHtml` / bouton `notetog` / action `pt-note` / `pt-notes` de `page-instances.js`, bloc « Notes à la main d'un point » de
  `css/instances.css`, tests `tests/suite-instances-notes.js`.

- **Déplacer un point vers une autre séance (01/12/2026, demande d'Antoine : « une fois que j'ai mis un sujet dans une instance, un bouton pour finalement le déplacer sur une autre instance »)** :
  un petit bouton (flèche vers une barre) sur la ligne de chaque POINT de l'ordre du jour, **au-dessus de la corbeille, dans la même colonne** (deux boutons de 15 px, comme les flèches de gauche : la ligne ne grandit pas et le titre n'est pas rogné) ;
  un sous-point n'a pas de bouton, il suit son point. Il ouvre une fenêtre (même gabarit que « Lier à un autre point ») : titre du point, recherche (nom de l'instance, numéro, jour, mois en lettres ou en chiffres, année, jour de la semaine ;
  tous les mots tapés, dans le désordre, sans accents) et les **séances à venir de toutes les instances présentées** (aujourd'hui compris, puis sans date ; la séance du point et les séances passées ne sont jamais proposées), l'instance du point en premier,
  avec l'heure, le nombre de points et le délai. Un clic (ou Entrée sur le premier résultat) déplace le point :
  `Instance_Points.Seance` du point ET de ses sous-points, `Ordre` du point = en dernier de l'ordre du jour d'arrivée (les sous-points gardent leur rang) ; les points restants de la séance de départ sont renumérotés (pas de trou).
  Notes, projets, présentateurs, durée, nature et dossier ne bougent pas (ils appartiennent au point). **Invités du point** (`Instance_Points.Invites` = lignes de `Instance_Invites`, propres à UNE séance) : chacun est retrouvé dans la séance d'arrivée
  (même personne) ou créé comme invité « ajouté sur un point » (écriture à part, avant le point : il faut son numéro) ; ceux « ajoutés sur un point » de la séance de départ que plus aucun autre point ne retient, jamais écrits ni passés, en sont retirés.
  **Liens posés à la main** (`Lie_a`, porté par le point le plus récent) : retirés si les deux points se retrouvent dans la même séance ; réécrits sur l'autre point si l'ordre dans le temps s'inverse ; retirés si ce point fait déjà suite à un
  autre (un seul précédent par point) ; le message du bas dit combien (« 1 lien retiré / inversé »). Tout le reste s'écrit en UN paquet (un Ctrl+Z de Grist le défait d'un coup) ; **le message du bas** (« Déplacé : « … » → CTO Innovation n°16 (lun. 14/12) — cliquez ici
  pour annuler ») **annule d'un clic** : séance, rang, invités (ceux retirés sont recréés avec leur réponse, leurs disponibilités et leur commentaire ; ceux ajoutés à l'arrivée partent s'ils ne servent plus), liens, rangs des points restants.
  Limite connue : les lignes `Export_VP` (notifications mises à disposition du VP) de la séance de départ ne bougent pas avec le point. Non validé dans un vrai Grist. Code : `js/pages/instances-move.js` (logique pure : `targets`, `plan`),
  `movePointTo` / `undoMove` / `moveMenu` de `page-instances.js`, bloc « Déplacer un point » de `css/instances.css`, tests `tests/suite-instances-move.js`.
- **Glisser un point d'une séance à l'autre dans le Récap (03/12/2026, demande d'Antoine : « dans la partie Récap, pouvoir ici aussi glisser déposer les points d'une instance à l'autre, à la fois horizontalement (entre instances) et verticalement (entre dates d'une même instance) »)** :
  c'est le déplacement ci-dessus au geste, sans rien de nouveau dans Grist (mêmes écritures, mêmes invités et liens remis en cohérence, même message d'annulation d'un clic ; `movePointTo` lit désormais la séance de départ dans le plan, car aucune séance n'est ouverte dans le Récap).
  On saisit la ligne d'un POINT (un sous-point suit son point, il ne se glisse pas seul ; chaque ligne est une cellule `draggable` + `data-rcdrag`), on la dépose sur n'importe quelle partie d'une AUTRE séance (en-tête, ligne ou pied : toutes les cellules d'une séance portent `data-rcs`).
  La séance qui recevrait le point se teinte et se cerne en bleu, avec une bulle « Déposer ici : en dernier de l'ordre du jour » à cheval sur son bord haut (aucune place prise) ; le point arrive EN DERNIER (comme avec le bouton « Déplacer »), le rang se règle ensuite dans l'ordre du jour de la séance.
  Une séance PASSÉE ne reçoit plus de point (comme la fenêtre « Déplacer ») : elle se cerne en rouge avec « Séance passée : un point n'y revient pas. » et le dépôt le redit sans rien écrire ; on peut en revanche sortir un point d'une séance passée. Un point en option reste en option. Pas de glissement dans les résultats de recherche. La page défile d'elle-même près du haut et du bas de la fenêtre pendant le glissement.
  Les lignes du Récap sont des `<div role="button" tabindex="0">` (Entrée et Espace les activent) et non plus des `<button>` : Firefox ne démarre pas un glissement depuis un bouton. Non validé dans un vrai Grist (glissement vérifié à la souris dans Chromium). Code : `rcDragStart` / `rcDragOver` / `rcDrop` de `page-instances.js`, bloc « glisser un point d'une séance à l'autre » de `css/instances.css`, tests `tests/suite-instances-recap-dnd.js`.
- **Grands programmes d'un point (01/12/2026, demande d'Antoine : « rattacher chaque point discrètement via une petite bulle qui ne met pas le nom en entier, sinon ça ne rentre pas, à un grand programme ou à deux (PUI et InnovationS), et pouvoir trier de cette manière-là »)** :
  une colonne `Instance_Points.Grands_programmes` (**liste de références** vers la table `Grands_Programmes`, colonne affichée `Nom` : jamais du texte), créée par le widget (`ensureSchema`, bulle d'aide)
  **seulement quand la table `Grands_Programmes` existe** dans le document (une référence vers une table absente ferait refuser toute la création) ; la table est lue avec les autres (`READ_TABLES`)
  et le modèle porte `grands` (`{ id, nom, court, tone }`, ordre de la table) et, par point, `grands` (ses numéros). **Pastille** : une par programme, sur la ligne du point ET du sous-point, **à cheval sur le bord
  haut de la carte, à droite** (elle ne prend ni hauteur ni largeur : mesuré, les cartes et le titre gardent exactement leurs dimensions avec ou sans programmes), 18 px, l'abréviation (`L.programmeShort` :
  tirée du NOM seul — le nom s'il a 5 lettres ou moins : PUI, ACT, IdEx, DReaM —, sinon ses majuscules — InnovationS → IS —, sinon ses 4 premières lettres ; la colonne d'acronymes de la table n'est pas lue : retour d'Antoine du 01/12 16:22, « InnovationS » portait l'étiquette « PUI »)
  avec le nom en entier au survol ; une teinte par programme (ordre de la table, 6 teintes). Un clic sur une pastille ouvre le menu (liste des programmes, multi-sélection, reste ouvert pour en cocher deux ; la pastille d'un menu ouvert passe au-dessus du voile des menus — `.in-pprog.in-open`, z-index 30 —, sinon les clics sur les lignes tombaient sur le voile qui refermait le menu sans rien cocher (retour du 01/12 16:23) ;
  champ de recherche au-delà de 7 programmes) ; sans programme, un petit bouton pointillé « tag » n'apparaît qu'au survol de la ligne (ou au clavier). **Tri** : un troisième bouton « Par programme » dans le bandeau de
  l'ordre du jour (à côté de Timing et Par type, aucune ligne de plus) : les points groupés sous leur PREMIER programme (ordre de la table ; un point à deux programmes n'apparaît qu'une fois, sa seconde pastille reste
  sur la ligne), « sans programme » en dernier, ordre de passage verrouillé comme en vue Par type. Le choix de la vue est retenu par utilisateur (`Preferences_Widget.Inst_odj_vue = programme`) ; sans table de
  programmes (absente ou vide), le bouton disparaît et la vue retombe sur Timing. Le Récap retrouve les points par programme (nom ou abréviation) et le rappelle au survol de la ligne. Déplacer un point vers
  une autre séance garde ses programmes (la ligne est la même). Non validé dans un vrai Grist. Code : `programmeShort` / `groupByProgramme` de `instances-logic.js`, `PROG_COL` / `buildModel` de `instances-data.js`,
  `progGroupHtml` / `progMenu` / `odjVue` de `page-instances.js`, bloc « Grands programmes d'un point » de `css/instances.css`, tests `tests/suite-instances-programmes.js`.
- **Étape « Cellule op » (01/12/2026, demande d'Antoine : « prévoir dans le process d'une instance, juste après l'ODJ, une étape "Cellule op" qui reprend les sujets de l'ODJ et les commentaires déjà inscrits, avec une colonne pour les commentaires de la cellule OPE ; plus tard, pouvoir poser des To Do » ; maquette, option A « trois colonnes », validée le jour même)** :
  une étape de plus dans `L.STEPS`, **n°2 juste après l'ordre du jour** — **depuis le 07/12/2026 elle est n°3, APRÈS les Invités** (Antoine : « dans instance, dans l'ordre invité doit être collé après ODJ et cellule après » ; ordre : ODJ, Invités, Cellule op, Mail d'invitation, CR, Envoi du CR, Notifications) (clé `cellule`, puce « Cellule op », libellé gardé « Cellule op » dans `Instances.Etapes_actives` et `Instance_Validations.Etape`) ; la frise
  passe à 7 étapes (le bandeau garde ses deux lignes, mesuré de 1154 à 1600 px). **Proposée d'office au CTO Innovation, pas au Comité innovation** (règles `INSTANCE_RULES`) ; elle se règle par instance dans le paramétrage
  (« Étapes de cette instance »). **Une instance dont les étapes avaient déjà été enregistrées garde sa liste : la Cellule op y est grisée tant qu'on ne l'active pas** (rien n'est modifié à sa place). Le widget ajoute
  le libellé à la liste de choix de `Etapes_actives` (colonne créée avant elle ; les autres choix restent ; au mieux : un refus de Grist ne bloque rien). **Page** : un tableau à trois colonnes — « Sujet de l'ODJ » (heure,
  titre, nature, grand programme, projets, présentateurs ; une ligne par point ET sous-point, sous-points toujours listés, en retrait), « Notes de l'ODJ » (`Instance_Points.Notes`, **lecture seule** ici : lien « Modifier
  dans l'ODJ » qui rouvre l'ODJ à la hauteur du point, zone de notes ouverte, curseur dedans ; un tiret sans note) et « Commentaires de la cellule op » : **une seconde zone de texte par point**,
  `Instance_Points.Notes_cellule_op` (Text, créée par le widget, bulle d'aide), qui grandit avec le texte, écrite à la sortie du champ (Entrée = retour à la ligne), avec « Enregistré à HH:MM » ; internes, jamais envoyés.
  Sous 760 px de large, les colonnes s'empilent, chaque zone avec son libellé. **Classement des points (01/12/2026, 15:25 : « dans cellule op pouvoir trier mes points par programme »)** : les mêmes trois boutons que l'ordre du jour (Timing | Par type | Par programme ; « Par programme » seulement si la table `Grands_Programmes` a des lignes) dans la barre de l'étape, SANS ligne de plus ; **un seul choix pour les deux étapes**, retenu par utilisateur (`Inst_odj_vue`). Par type ou par programme, les lignes sont groupées sous un intitulé sur toute la largeur, chaque point suivi de ses sous-points ; l'heure d'un point ne change pas. Ligne de résumé dans le bandeau de l'étape (« N lignes · N avec notes de l'ODJ · N commentaires de la cellule op », `L.celluleStats`),
  jalon « Cellule op » dans le rail de la vue d'ensemble. **Validation** comme l'ODJ (ligne `Instance_Validations`, date du jour et personne ; « Rouvrir » la supprime) ; seule condition bloquante : au moins un point
  à l'ordre du jour (une cellule op sans commentaire est valable). **Les To Do ne sont pas codés** : le point (`Instance_Points.id`) est la clé de chaque ligne, un futur To Do s'y rattachera. Non validé dans un vrai
  Grist. Code : `celluleHtml` / `'co-cmt'` / `'co-edit'` de `page-instances.js`, `STEPS` / `stepConditions` / `celluleStats` de `instances-logic.js`, `ensureStepChoices` de `instances-data.js`, bloc « Étape Cellule op » de
  `css/instances.css`, tests `tests/suite-instances-cellule.js`.
  **Commentaire général de la séance (07/12/2026, Antoine : « dans l'onglet cellule OPE, peux-tu rajouter en haut un espace commentaire non lié à un projet ? »)** : un champ
  « Commentaire général » (bulle « ? » : interne, jamais envoyé aux invités) en tête de l'étape, au-dessus du tableau, sur les colonnes « Notes de l'ODJ » et « Commentaires de la
  cellule op » ; il existe aussi quand la séance n'a aucun point. Enregistré à la sortie du champ (« Enregistré à HH:MM ») dans **`Suivi_Instance.Commentaire_cellule_op`** (Text, une
  colonne de la séance : pas de table de plus) ; le décompte de la barre ne compte que les commentaires de points. **Colonne absente : le champ laisse la place à une puce orange « Colonne
  à créer » (table, colonne, type) et rien n'est écrit** (`seanceColumnMissing`). Code : `generalCommentHtml` / `'co-gen'` de `page-instances.js`, `GENERAL_COMMENT_HELP` de
  `instances-data.js`, `HelpTooltip.markup(table, col, texteDeRepli)`, tests `tests/suite-instances-cellule-general.js`.

## Lignes_OPE

Table renommée côté Grist par Antoine (confirmé le 22/10/2026) ; s'appelait
`EcritureComptables` jusque-là, d'où le nom encore utilisé dans les entrées de
`VERSION.md` antérieures à cette date.

`N_OPE` (Text) : étiquette de la ligne OPE dans la modale projet. `installe_chez`
(Reference → `Structures`) : lue par la page Installation des fonds pour ranger un
projet dans la colonne DIESE / Ailleurs. Ces deux colonnes sont les seules que le widget
écrit : à la création (`AddRecord`, champ « Ligne OPE » de la modale projet) et à la
modification (`UpdateRecord`, clic sur le nom de l'OPE d'une carte de la page Installation
des fonds, ou clic sur le champ « Ligne OPE » déjà renseigné de la modale projet : même modale).
`N_OPE` peut être vide (12/11/2026) : une ligne dont on sait seulement la structure où elle
sera ouverte (`installe_chez`) est acceptée ; le widget l'affiche « N° à venir · structure »
(`CoreUtils.opeLabel`), avec les mêmes mots sur la page Installation (« OPE-2026-001 · structure »). `totalCPConsomme` et la formule `N_OPE_LibelleOperation` ne sont pas
lues par le widget ; `Projets.Ligne_OPE_installe_chez` (formule) sert encore à l'onglet
Installation de la page To Do.

**Données de l'import UB Invest dans la modale** (01/12/2026, Antoine : « la modale OPE affiche les éléments nouvellement créés dans la table OPE », puis « sous forme d'un tableau et modale plus large ») : en modification (pas à
la création), la modale s'élargit (classe `cp-ope-wide`, 760 px ; « Installée chez » et « Type » côte à côte) et montre sous le type un bloc **« Données de l'import UB Invest », en lecture seule** (`js/components/ope-modal.js`,
`UB_META`, `UB_AMOUNTS`, `UB_YEARS`) : une liste (libellé de l'opération, bailleur par ses noms lus dans `Grands_Programmes`, reversé à par l'acronyme de la structure, date de fin de l'OPE, « Données UB Invest au »), un
**tableau AE / CP × attribué, consommé, disponible** (attribué CP = « — » : UB Invest ne donne que l'attribué en AE) et un **tableau de l'attribué par année** (2022 à 2026). Seules les colonnes **présentes dans la table** sont
montrées (une colonne que l'import n'a pas encore créée donne une cellule « — » dans un tableau, rien dans la liste ; une colonne créée mais vide s'affiche « — ») ; rien n'est un champ de saisie, l'enregistrement n'écrit toujours
que `N_OPE` et `installe_chez`. La description de la colonne est la bulle de survol de la cellule (bulle « ? » sur les libellés de la liste). Autre colonne importée plus tard : l'ajouter à `UB_META` / `UB_AMOUNTS` / `UB_YEARS`.

**Budget saisi dans la fiche projet, repris dans la modale OPE (08/12/2026, Antoine : « quand on a l'info via la modale projet, ça serait bien que la modale OPE reprenne le tableau de répartition des masses par années »)** : sous les tableaux d'UB Invest, le bloc `[data-ope-budget]` (`budgetSection`, `js/components/ope-modal.js`) montre, **en lecture seule**, le tableau Fonctionnement / Investissement / Personnel × années (+ Total) de **chaque projet qui porte la ligne** ; sans projet porteur (création, ligne orpheline) le bloc n'existe pas. La lecture est **`CoreOpes.typedShare(projet, idLigne)`** (`js/core/project-opes.js`), **la même fonction que la part du projet dans le contrôle de gestion** (`typedShareOf` de `structure-compare-logic.js` l'appelle : une seule règle, test d'espion dans les deux suites) : somme des colonnes `c{année}_{M10_Fonctionnement|M20_Investissement|M30_Personnel}[_rang]` des seuls **rangs qui portent la ligne** (OPE 2 = colonnes `_2`), toutes années confondues ; un rang qui porte plusieurs lignes n'est pas découpable (`divisible: false`, le bloc le dit et ne compare rien). Une OPE partagée montre la part de chaque projet, chacun avec « Modifier dans la fiche projet » (`ProjectModal.open(projet, { tab: 'budget' })` ; la modale se ferme, ou reste ouverte avec un message si des changements ne sont pas enregistrés). Ouverte depuis la fiche d'un projet (`options.projectId`, passé par le clic sur l'OPE choisie), seule la part de CE projet est montrée, sans lien. Budget non saisi : ligne grise « Budget non saisi dans la fiche projet » + bouton « Ouvrir la fiche projet ». **Écart avec l'attribué d'UB Invest** : une ligne orange EN HAUT du bloc (« Écart avec l'attribué UB Invest : −6 500 € », « Total des projets : … · » s'il y en a plusieurs) et la case Total en orange ; seulement quand la comparaison a un sens (l'import a donné un attribué, tous les projets qui portent la ligne sont montrés et découpables) ; plusieurs projets qui s'accordent = une ligne grise « Total des projets : … égal à l'attribué UB Invest ». Tests : `tests/suite-ope-modal.js` (« Modale ligne OPE — budget saisi dans la fiche projet », mondes tirés au hasard, mutation vérifiée), `tests/suite-structure-compare.js` (espion de `typedShare`).
La modale s'ouvre aussi d'un clic sur le N° OPE dans le Dashboard.
**OPE co-financée : attribué par financeur** (04/12/2026, Antoine : « 113 100 € de 2022 ça paraît bizarre qu'il y ait des fonds InnovationS en 2022, c'est peut-être un autre financeur ? il faut prendre ça en compte ») : la ligne OPE additionne
**toutes** les lignes de l'export (financeur × ligne budgétaire) : `Montant_attribue` et `Attribue_2022…2026` mélangent donc les financeurs d'une OPE co-financée. Le détail est relu dans `Import_Financements` (dernières versions des envois valides,
`DashboardLogic.exportLines` puis `financeurSplit` : par N° OPE et par financeur) et la modale montre, **quand plusieurs financeurs apportent de l'argent**, un tableau « Attribué par financeur » (InnovationS d'abord, une colonne par année portant
un montant) sous les deux autres. Le consommé et le disponible valent pour toute l'OPE et ne se répartissent pas par financeur : les pourcentages restent ceux de l'OPE entière. Table illisible ou un seul financeur : rien n'est ajouté.

## Administratif regroupé (23/12/2026)

Une seule entrée « Administratif » dans l'en-tête (maquette « Étapes 1 et 2 » validée par Antoine). La barre des trois pages commence par la même rangée : **Notifications | Conventions | Installation**,
puis **Équipe | Moi**. Rien n'a été réécrit dans les pages elles-mêmes : `view-administratif` (équipe), `view-installation-fonds` (équipe) et `view-todo` (moi, l'ancienne page To Do) restent trois pages,
réunies par `js/core/admin-group.js` (`AdminGroup`). L'étape reste la même quand on passe d'Équipe à Moi, et l'inverse. Les boutons qui changent de page portent `data-group-go` (résolus à part pour le
clic molette, comme `data-subnav`). L'en-tête ramène à la dernière des trois pages regardée (retenue dans le navigateur, rien n'est écrit dans Grist). Pour ouvrir une page précise du groupe depuis le code :
`SuiviApp.goToView(vue)`, jamais un clic simulé sur l'entrée de l'en-tête. Tests : `tests/suite-admin-group.js`.

## Installation des fonds (12/11/2026)

Page en **frise de jalons**, deux zones empilées : **Création** puis **Prolongation/réabondement**, et une bascule
**DIESE / AUTRE** (« OU » non exclusif, au moins un lieu reste actif) dans le bandeau de filtres.

- **Lieu** d'un projet : DIESE si `Lignes_OPE.installe_chez` est la structure d'acronyme `DIESE` ; tout le reste (autre
  structure, aucune ligne OPE) = AUTRE. **Zone** : déduite de `Projets.Action_Ligne_OPE_a_faire` (« Prolongation de ligne »
  et « re-Abondement de ligne » -> Prolongation ; tout le reste, y compris vide et « à determiner » -> Création).
  Jamais modifiée par la page (la carte affiche l'action, le glisser inter-zones est refusé).
- **Jalon** : `Projets.Jalon_installation_fonds`, Choice créée par le widget au premier lancement (`ensureColumns`), six
  valeurs : `1) Création / prolongation de ligne`, `2) En attente DF (ou OPE sur UBInvest)`, `3) OPE disponible UB Invest`,
  `4) Projet en cours`, `5) Reliquats à traiter`, `6) Projet clôturé (reliquat inclus)`. Les trois premiers sont visibles ;
  les trois derniers sont derrière le petit « + » de chaque zone (déplié = `Preferences_Widget.Install_plus`). Libellés
  affichés propres à la zone (Prolongation : « Prolongation/réattribution », « En attente DF »). Valeur vide ou inconnue =
  1er jalon. Changement par glisser-déposer ou par le menu de la carte.
- **Reprise de l'ancienne colonne** `Statut_installation_fonds` (jamais modifiée ni supprimée) : `1) En attente
  ouverture`/`1) En attente DR` -> 1, `2) Ouverture demandée à la DF` -> 2, `3) Installé` -> 3, `4) Reliquat à traiter` -> 5,
  `5) Clôturer` -> 6. La page la lit tant que `Jalon_installation_fonds` est vide ; au chargement le widget recopie ces
  valeurs dans la nouvelle colonne (une écriture groupée, une seule fois) et complète la liste de choix de la colonne
  (`CoreGrist.ensureChoices`, couleurs conservées). La page To Do (onglet Installation) lit la même colonne.
- **Rouge** : un projet au jalon 3 (« OPE disponible UB Invest ») dont la ligne OPE n'est pas complète (numéro **et**
  structure) est affiché en rouge (carte, pastille OPE, rond du jalon), avec « OPE à compléter ».
- **Préférences** (`Preferences_Widget`, 2 colonnes `Install_*` auto-créées) : `Install_lieux` (lieux actifs),
  `Install_plus` (zones dépliées). Programme, instance et recherche sont communs avec Projets et Administratif (`Filtre_*`).
  Les anciennes colonnes des volets (`Install_vue`, `Install_repliees`, `Install_masquees`) ne sont plus lues.
- Un clic sur « Convention » ouvre la modale projet sur l'onglet Convention (`ProjectModal.open(record, {tab:'conventions'})`).

## Page Annuaire (17/11/2026)

Septième bouton de la barre. Deux onglets dans un bandeau d'une seule ligne : **Personnes** et **Postes** (le nombre est affiché,
« filtrées/total » quand un filtre est actif). **V1 en lecture seule** : aucun champ n'est écrit par la page ; créer et modifier
passent par les modales Personne et Poste existantes (`openCreatePersonModal` / `openEditPersonModal`, `openCreatePosteModal` /
`openEditPosteModal`), inchangées. Code : `js/pages/page-annuaire.js`, `css/annuaire.css`, tests `tests/suite-annuaire.js`.

- **Personnes** : trois présentations (liste, par structure avec groupes repliables, cartes). Colonnes de la liste : Nom (★ =
  accompagnateur de l'innovation), Poste, Structure (+ direction), Employeur, Type, Contact (+ copier l'e-mail), Projets, alerte,
  modifier. En-têtes Nom / Structure / Employeur triables. Un clic sur le nom ouvre la **fiche latérale** (coordonnées, assistant·e,
  matricule, schéma Tutelle > Direction > Structure > Poste, poste secondaire, contrat, employeur, projets par rôle, étiquettes,
  alertes) ; Échap, la croix ou le voile la ferment, changer de page aussi.
- **Chaîne de rattachement** : poste = `Annuaire.Poste2` ; structure = `Postes2.Structure2` ; direction =
  `Structures.Directon_Structure_mere` ; tutelle = `Structures.Etablissement_Tutuelle_gestionaire` ; **employeur** =
  `Postes2.Employeur_tutelle` (peut différer de la tutelle de la structure : chercheur CNRS dans une structure UB). À confirmer par
  Antoine : « Employeur » = employeur du poste.
- **Projets d'une personne** : `Porteur_1/2/3`, `VP_porteur_signataire_notif` (VP porteur), `Accompagnateur`. Comptés une seule fois
  (porteuse **et** accompagnatrice d'un même projet = 1). Chaque puce de la fiche ouvre la modale projet
  (`ProjectModal.open(ligne du projet)`) ; la fiche reste dessous.
- **À vérifier** (bouton + compteur) : personnes — nom en doublon, e-mail en doublon (accents et casse ignorés), e-mail manquant,
  aucun poste ; la fiche relie vers l'autre fiche du doublon. Postes — vacant (aucune personne en poste principal **ou**
  secondaire) ou contrat qui se termine dans moins de 90 jours (déjà terminé compris, `Postes2.Date_de_fin`).
- **Filtre Type** : les choix sont lus dans Grist (`CoreGrist.columnChoices('Annuaire', 'Type')`, ordre de Grist), complétés par
  les valeurs présentes dans les données ; jamais une liste en dur. Valeurs réelles (17/11/2026) : BIATSS, C, EC, Doctorant.e,
  Fonction. Le filtre Type n'existe que sur l'onglet Personnes ; employeur et structure (listes à sélection multiple, choix =
  valeurs des postes) servent aux deux onglets.
- **Préférences** (`Preferences_Widget`, 9 colonnes `Annu_*` auto-créées) : `Annu_onglet`, `Annu_vue`, `Annu_recherche`,
  `Annu_filtre_employeur`, `Annu_filtre_structure`, `Annu_filtre_type` (listes via `CoreUtils.encodeList/decodeList` : un libellé
  peut contenir une virgule), `Annu_a_verifier` (`1` ou vide), `Annu_tri` (`clé:sens`, ex. `nom:1`), `Annu_repliees` (groupes
  repliés). Recherche écrite une seule fois après la frappe (600 ms, ou à la mise en arrière-plan de la page).
- **Mise à jour après une modale** : les modales Personne et Poste envoient l'évènement `directory-changed` (`{table, id, created}`)
  après l'enregistrement ; la page relit `Annuaire` et `Postes2` dans Grist (le nom calculé `nom_et_Prenom` et le nom de poste
  sont des formules), redessine, et ouvre la fiche d'une personne créée depuis la page. Les autres pages profitent de la relecture.
- **Bulles d'aide** : en-têtes de colonnes et libellés de la fiche (`HelpTooltip.markup`) pour les colonnes qui ont une
  Description dans Grist ; aucune icône sinon.
- Pas dans la V1 : photos (`Annuaire.photos`), `Actions_PUI`, suppression de personne, champs d'étiquettes éditables.

## Page Dashboard (18/11/2026)

Premier bouton de la barre. Maquette validée le 10/11/2026 (Artifact Design), mise en œuvre le 18/11/2026. « Bilan » 2022-2030 (2027-2030 décochées par défaut) pour
l'instant. Code : `js/pages/dashboard-logic.js` (règles de calcul, pures), `js/pages/page-dashboard.js` (rendu, interactions,
préférences), `css/dashboard.css`, tests `tests/suite-dashboard.js`.

- **Page** : bandeau d'une seule ligne (années en pastilles, Programme et Statut à cases multiples, recherche de projet, mesure CP/AE,
  icône « Réinitialiser » visible seulement quand un filtre est actif, bouton « Graphiques »). En dessous : total attribué / consommé,
  deux graphiques à détail progressif (années > programmes > projets et l'inverse, un clic sur une barre filtre, le fil d'Ariane
  remonte), puis un **volet par programme** (replié par défaut) qui contient ses projets (attribué, consommé, **statut modifiable**),
  puis, sous chaque projet, un volet **Dépenses** (replié par défaut) avec les lignes de l'export FD02.
- **Attribué par année** : `Projets.cAAAA_M10_Fonctionnement + cAAAA_M20_Investissement + cAAAA_M30_Personnel` (AAAA = 2023…2026).
  Jamais `Montant_attribue_Total` (il ne somme que 2026-2028) ni `Total_AAAA` (formules qui renvoient « » à 0). **À revoir** : pour les
  projets de l'historique importé, ces colonnes resteront vides ; l'attribué viendra des `Lignes_OPE` (`Attribue_AAAA`), voir l'outil de
  fusion. Tout passe par la seule fonction `buildDataset` (dashboard-logic.js) : changer de source ne touche qu'elle.
- **Consommé par année** : table `Depenses_OPE` (export FD02 « Consommation détaillée des AE », une ligne par objet de gestion),
  **créée à la première ouverture de la page si elle manque** (`CoreGrist.ensureTable`, 25 colonnes : `Exercice` Int, `Code_operation`,
  `CRB`, `SO`, `Sous_SO`, `Nature_depense`, `Code_analytique`, `Reference_externe_operation`, `Destination`, `Libelle_destination`,
  `Num_EJ`, `Type_objet`, `Libelle_objet`, `Date_creation`, `Fournisseur`, `Etat`, `Date_validation`, `EJ_montant_budgetaire`,
  `Montant_budgetaire_SF`, `AE_consomme_hors_virement`, `AE_consomme_sur_virement`, `AE_consomme`, `CP_consomme`, `Domaine`,
  `Donnees_au`). **Le widget ne l'écrit jamais** (alimentée par l'import). Une dépense est rattachée à un projet quand son
  `Code_operation` (espaces et casse ignorés) est le `N_OPE` d'une ligne OPE du projet (`Projets.Ligne_OPE`). CP = `CP_consomme`,
  AE = `AE_consomme` ; le choix est retenu par utilisateur (CP par défaut).
- **« Sans année »** : `Lignes_OPE.totalCPConsomme` (un seul cumul par ligne OPE) moins les CP déjà détaillés dans `Depenses_OPE`, quand
  il est positif. CP seulement (pas de total AE). Sert de repli tant que le détail n'est pas importé : sans lui, un projet afficherait 0.
  Jamais signalé comme un dépassement (il est cumulé depuis l'origine, l'attribué est daté de 2022 à 2030).
- **Sans projet rattaché** : volet à part pour les dépenses dont le code opération ne correspond à aucune ligne OPE de projet (visible
  seulement sans filtre de projet). **Hors 2022-2030** : un exercice en dehors n'est compté nulle part, une note en bas de page le signale
  avec son montant. Une ligne OPE portée par deux projets : ses dépenses vont au premier (jamais comptées deux fois).
- **Pastille « écart »** (18/11/2026, demandée par Antoine via le fil de fusion de l'historique) : sur un projet, elle signale que le
  consommé de ses lignes OPE (`Lignes_OPE.totalCPConsomme`, et `Consomme_AE` quand cette colonne existe) ne correspond pas à la somme du
  détail `Depenses_OPE` de ces mêmes lignes. Même règle que le contrôle des totaux de l'outil d'import historique
  (`ImportHistoriqueLogic.checkTotals`) : tolérance 0,50 € (`DashboardLogic.GAP_TOLERANCE`), **tous exercices confondus** (donc
  indépendante des années et de la mesure choisies), et un projet dont aucune ligne OPE n'a de détail est **« sans détail »** plutôt
  qu'en écart chiffré (sauf s'il n'a rien consommé). Rien n'est signalé tant que `Depenses_OPE` est vide. Un clic sur la pastille ouvre
  le volet Dépenses, qui explique l'écart (ligne OPE, détail, différence, ligne par ligne s'il y en a plusieurs) ; le nombre de projets
  concernés est rappelé en bas de page. Une ligne OPE portée par deux projets n'est évaluée que par le premier. Lecture seule : rien
  n'est écrit dans Grist.
- **Écrit dans Grist** : seulement `Projets.Statut_operationnel_projet` (liste déroulante d'un projet : écriture optimiste, rétablie
  avec un message si Grist refuse ; `Statut_Macro` est une formule, donc non modifiable ; relecture groupée des autres pages 2,5 s
  après) et la ligne de préférences de l'utilisateur.
- **Préférences** (`Preferences_Widget`, colonnes `Dash_*` auto-créées) : `Dash_annees` (années cochées, vide = toutes ; `0` = « Sans
  année »), `Dash_programmes`, `Dash_statuts` (listes via `CoreUtils.encodeList/decodeList`), `Dash_recherche`, `Dash_mesure` (`CP`/`AE`),
  `Dash_graphiques` (`1` = graphiques ouverts ; repliés par défaut depuis le 18/11/2026), `Dash_moteur` (`maison` = graphiques faits main, sinon Grist-BI), `Dash_bailleurs`, `Dash_regroupement`, `Dash_reattributions`, `Dash_horizon`. Les volets ouverts ne sont jamais retenus (repliés à chaque ouverture).
- **Lecture paresseuse** : `Depenses_OPE` n'est lue qu'à l'ouverture de la page (pas au démarrage du widget) et relue à chaque retour sur
  l'onglet si la dernière lecture a plus d'une minute (l'import se fait ailleurs). Une table illisible est signalée en bas de page sans
  bloquer le reste.
- **Bulles d'aide** : en-tête « Statut du projet » (`HelpTooltip.markup('Projets', 'Statut_operationnel_projet')`) quand la colonne a une
  Description dans Grist.
- **Graphiques Grist-BI** (24/11/2026, **non validés dans un vrai Grist**) : par défaut, « Graphiques » ouvre une iframe de Grist-BI
  (`https://lombre33.github.io/Grist-BI/`, `?gristbi=<adresse>` pour une autre) au lieu des graphiques faits main. Grist-BI ne voit **pas** le
  vrai document : le pont (`core/grist-bridge.js`) lui présente un **document virtuel** (`core/virtual-doc.js`) qui contient `Dashboard_Financier`
  (table plate en lecture seule, `DashboardLogic.biRows` : une ligne `Attribué` et une ligne `Consommé` par projet et par année, `Sans année`
  comprise ; colonnes `Programme`, `Projet`, `Statut`, `Annee`, `Mesure`, `Montant`, `Attribue`, `Consomme`, `Reste` signé ; mêmes filtres que
  la page : années, programmes, statuts, recherche, CP/AE) et ses tables internes `BI_Dashboard_*`, **enregistrées dans les options du widget**
  (clé `dashboardBiDoc`) : rien n'est créé dans le vrai document, aucune autre table n'est lisible, `getAccessToken` est refusé, seules des
  tables `BI_*` peuvent être créées. Les quatre graphiques retenus le 18/11 sont préconfigurés (attribué et consommé par année et par programme,
  reste à consommer par programme, treemap du reste par projet) ; « Rétablir les 4 graphiques » (dans le cadre, sous les tuiles) les remet. Un changement de filtre recalcule la table et **recharge**
  Grist-BI (il ne relit pas ses données seul). Replié, l'iframe est retirée. Sans réponse en 12 s, retour aux graphiques faits main avec un
  message et « Réessayer ». Choix « BI | Simple » dans le bandeau (un contrôle compact, graphiques ouverts seulement), retenu par personne (`Dash_moteur`, vide = Grist-BI).
  Vérifié en local avec le **vrai Grist-BI** (copie du dépôt, client `grist-plugin-api` réel, Chromium) : connexion, lecture de la table,
  configuration d'origine, quatre tuiles affichées ; reste à voir dans un vrai Grist (deux iframes imbriquées, droits en lecture seule : la
  configuration modifiée n'est alors pas enregistrée). Tests : `tests/suite-dashboard-bi.js` avec un faux Grist-BI (`tests/fake-grist-bi.html`).
- **Bailleur par OPE (26/11/2026, maquette validée, non validé dans un vrai Grist)** : Idex n'est **pas** compté par défaut. Le bailleur se lit OPE
  par OPE dans `Projets.Bailleur`, `Bailleur_2/_3/_4` (vide ou « InnovationS » = InnovationS, tout le reste = « Idex et autres »). Deux puces
  « InnovationS » / « Idex » dans le bandeau (jamais aucune : les deux éteintes valent InnovationS). Un projet est listé s'il a au moins une OPE
  comptée, ses montants = somme de ses OPE comptées ; un projet dont une OPE n'est pas comptée porte « + Idex » (« + InnovationS » en mode Idex
  seul) ; un projet entièrement Idex est masqué (nombre rappelé en bas de page et dans l'infobulle de la puce). Totaux, volets, graphiques et table
  plate de Grist-BI suivent ce choix. Retenu par personne : `Dash_bailleurs` (vide = InnovationS, `idex`, `les-deux`). Logique :
  `DashboardLogic.bailleurClass`, `compute(...).bailleur`.
- **Dépenses détaillées par OPE puis par grande masse (26/11/2026)** : sous un projet, le volet « Dépenses » montre **une ligne par OPE** (numéro,
  libellé, bailleur si Idex, attribué, consommé ; un projet à une seule OPE a aussi sa ligne, depuis le 01/12/2026 ; son détail est replié par défaut, voir plus bas). Chaque OPE s'ouvre sur **trois blocs** :
  Fonctionnement, Investissement, Personnel (attribué de la masse = `cAAAA_M10/M20/M30`, consommé de la masse = somme des dépenses de la mesure
  choisie), plus un bloc « Autres dépenses (masse non reconnue) » seulement si une dépense n'est pas classée. Le classement lit
  `Depenses_OPE.Nature_depense` : les codes du fichier BO **FCT** (fonctionnement), **INV** (investissement), **PRS** (personnel) — confirmés par Antoine le 08/12/2026 —,
  `M10…`, `M20…`, `M30…` ou le libellé de la masse (`DashboardLogic.masseOf`). La masse se **lit** à l'affichage, elle n'est jamais écrite à la place de la nature : les lignes déjà
  importées sont classées sans réimport. Une nature inconnue se règle dans l'import BO : le choix va dans `Depenses_OPE.Masse` (créée au premier choix, jamais écrasée
  par l'import), `DashboardLogic.masseOfLine` = nature reconnue d'abord, sinon `Masse`. Au-dessus des blocs : dates « du / au » (DateInput jj/mm/aaaa), recherche (fournisseur, objet, n° EJ,
  nature, destination, état), « Effacer les filtres » ; en-têtes triables (date, fournisseur, objet, n° EJ, AE, CP ; date décroissante par défaut).
  Ces filtres de volet ne sont **pas retenus** (ils se remettent à zéro quand on quitte la page).
- **Regroupement Axe › Action › Projet (26/11/2026, maquette validée, non validé dans un vrai Grist)** : choix « Axe › Action › Projet | Programme › Projet » dans
  l'en-tête de la liste (pas de nouvelle ligne), retenu par personne (`Dash_regroupement`, vide = axe ; le choix n'est proposé que si `Programmes.Axe_InnovationS`
  ou `Actions_InnovationS` contient quelque chose). L'axe vient de `Programmes.Axe_InnovationS` (Choice), les actions de `Programmes.Actions_InnovationS`
  (ChoiceList) : **un projet est compté une fois dans son axe et dans chacune des actions de son programme** (repère « 2 actions » ; la somme des actions
  peut dépasser l'axe). Un programme sans axe : groupe « Sans axe renseigné » (aucun projet ne disparaît) ; un axe dont le programme n'a pas d'action :
  « Sans action renseignée ». Les graphiques Grist-BI suivent le choix : `Dashboard_Financier` porte `Axe` et `Action` (les actions d'un projet réunies :
  « A1 + A2 », un projet n'y est jamais compté deux fois) ; les tuiles d'origine passent à l'axe (attribué et consommé) et à l'action (reste), seulement si la
  configuration de Grist-BI n'a pas été modifiée. Les graphiques « faits main » restent par programme.
- **Réattributions sous leur projet (26/11/2026, non validé dans un vrai Grist)** : une réattribution (ou prolongation) est une ligne de `Projets` reliée à son
  projet d'origine par `Projet_Parent_le_cas_echeant_` (colonne du Grist d'Antoine, absente de `docs/grist_structure`). Choix « Réattributions sous leur projet |
  À plat » dans l'en-tête de la liste, seulement si au moins un projet a un parent (`Dash_reattributions`, vide = sous leur projet). Sous leur projet : le projet
  d'origine porte **projet + réattributions** (montants des lignes filles = complément, décision d'Antoine du 26/11) avec le repère « + N réattributions » qui
  déplie les lignes (n° de décision `prolongation_numeroDecisionInitial`, date `prolongation_DateCTOInitial` ou à défaut `Instance_ratache_date`, tri par date) ;
  le pourcentage se calcule sur ce total. À plat : une ligne par projet, « initial » et « réattribution » en repère. **Les totaux ne changent pas.** Le **consommé
  reste sur le projet d'origine** : une ligne OPE partagée est portée par le premier projet **sans parent** (avant : le premier dans l'ordre de `Projets`), et le
  consommé cumulé « Sans année » d'une ligne OPE n'est plus recompté par un second projet qui la partage (correction : il l'était en double). Une réattribution dont
  le projet d'origine n'est pas dans la liste (autre programme, filtre) reste seule, marquée « réattribution ».
  **Un parent n'est pas une réattribution (04/12/2026, Antoine : « Fab Lab Coh@bit Emploi Etudiant apparaît en réattribution alors que c'est une seule attribution »)** : la nature d'une ligne
  reliée à un projet est son **Type** (`Projets.Type_projet`). Prolongation / Réattribution : le repère garde son mot (« + 2 réattributions », « prolongation »). Tout autre Type (Projet, Ingénierie…,
  ou vide) est un **sous-découpage** du projet, affiché « rattaché à <projet d'origine> » (à plat) ou « + N lignes rattachées » (regroupé ; chaque ligne dépliée garde son propre nom et son type, pas
  « Réattribution 1 »). Le regroupement et les totaux ne changent pas. `entry.parentName` porte le nom du projet d'origine même quand il est dans un autre groupe de la liste. **Qui porte l'OPE** : le projet
  le plus haut dans la chaîne des `Projet parent` (le chef de file du dossier UB Invest), plus celui qui est plus haut dans la table ; à profondeur égale, l'ordre de la table. Les lignes d'un
  dossier dont le Type ne dit rien (parent + « Projet » ou vide) sont à qualifier : c'est le travail du futur contrôle de structure. Page de cadrage : `structure-projets/` du dossier du projet.
- **Alertes de dépense (26/11/2026, maquette v3 validée, non validé dans un vrai Grist)** : bouton « Alertes » (avec le nombre de projets en alerte) dans le
  bandeau, tiroir à droite (À compléter, Échéances, Consommation, Écarts, Clôtures), lecture seule (aucun envoi, aucune écriture ; on ouvre la fiche du projet). Calcul : `js/pages/alerts-logic.js`
  (`AlertsLogic.compute`), tests `tests/suite-alerts.js` et `tests/suite-dashboard-alerts-page.js`. **À compléter** : projet en cours, en retard ou en attente des
  fonds dont l'OPE n'est pas exploitable (aucune ligne OPE, ligne sans numéro, montants sur l'OPE 2 à 4 sans ligne reliée) ; « Compléter la fiche » ouvre la
  fiche sur l'onglet Budget et OPE. **« Dans l'import UB Invest » (04/12/2026, Antoine : « quand ça met « OPE manquant », est-ce que ça peut indiquer que le projet est en fait en attente dans l'outil d'import ? »)** : sur la carte, une
  ligne cliquable (elle ouvre l'import et ferme le tiroir) dit où en est le projet dans l'import : « à régler (N) » (orange), « mis de côté (« Plus tard ») » (gris) ou « prêt à écrire » (vert), avec les lignes OPE que « Écrire »
  créera ou reliera (« OPE-2024-0123 à créer »). Le résumé gagne « Dans l'import : N » (rien quand N = 0, pas de ligne de plus). **C'est le même calcul que la page d'import** : `js/pages/import-waiting-logic.js` (`ImportWaitingLogic.compute`)
  rejoue `latestVersions`, `checkLines`, `groupProjects`, `matchEntry` et `buildTable` sur l'export (`Import_Financements` + `Import_Lots`), le brouillon de tri (**`Import_Brouillon` dans Grist**, plus la copie du navigateur
  `suiviProjetInnovationS:importBrouillon` quand elle est au moins aussi récente, comme la page d'import) et les tables de rapprochement (Projets, Lignes_OPE, Programmes, Structures, Suivi_Instance, Instances, Grands_Programmes). Lecture
  seule, rien n'est écrit, aucun état de la page d'import n'est touché ; calculé à l'ouverture de l'onglet et mémorisé tant que les données ne changent pas. Un projet « mis de côté » (écarté) ou « inchangé » n'attend rien ; un rapprochement en
  conflit marque tous ses candidats. Export vide, envoi refusé / annulé / d'essai ou table illisible : aucune mention. Le motif « N° OPE inconnu de l'export » n'existe pas encore (il faut les N° vus dans un envoi validé : `knownCodes`, non
  branché). **Échéances** : projet en cours / en retard avec une `Date_limite_financement` ; rythme = part engagée (AE) de l'attribué (toutes années, toutes OPE)
  comparée à la part du temps écoulé depuis **la date de l'instance** (`prolongation_DateCTOInitial` pour une prolongation / réattribution, sinon
  `Instance_ratache_date` ; **décision d'Antoine du 30/11/2026** : l'instance fait foi, `Date_debut_Projet` = démarrage opérationnel optionnel, dernier recours ;
  la date de création de la ligne OPE n'est pas dans le Dashboard), à défaut le 1er janvier de la 1re année du budget ; retard ≥ 30 points = risque élevé, ≥ 15 = moyen (seuils proposés, à valider) ; les échues restent ; horizon 3, 6 (défaut) ou 12 mois, **retenu par
  personne** (`Dash_horizon`). **Clôtures** : « cloturé avec Reliquat à traiter » (reliquat = attribué − consommé CP) puis « supposé clos » à confirmer. Mêmes
  bailleurs comptés que la liste (un projet tout Idex n'alerte pas par défaut) ; une réattribution n'alerte pas seule, son attribué s'ajoute à celui de son projet
  d'origine. Chaque projet en alerte porte aussi un repère dans la liste (« 30 j », « échue », « OPE ? ») qui ouvre le tiroir sur le bon onglet. Pas de bouton
  « Relancer » ni « Marquer traité » : rien n'est envoyé ni écrit depuis le tiroir.
- **Montants de l'OPE, Consommation et Écarts (30/11/2026, demande d'Antoine ; non validé dans un vrai Grist)**. Les montants de l'import UB Invest vivent dans
  `Lignes_OPE` (`Montant_attribue` = attribué AE, `Attribue_2022…2026`, `Consomme_AE`, `totalCPConsomme`) : c'est le **contrôle de gestion**, et rien ne les remonte
  dans les colonnes budget de Projets (`cAAAA_M10/M20/M30`, saisies). Aucune écriture dans Grist ici : tout est lu.
  - **Attribué lu sur la ligne OPE (décision d'Antoine du 01/12/2026 : « on bascule sur la lecture de l'attribué depuis la ligne OPE avec un module dédié de contrôle de gestion pour
    relever les écarts et incohérences »)** : le Dashboard (liste, totaux, volets, graphiques, tuiles Grist-BI) et les alertes affichent par défaut l'attribué des lignes OPE d'une OPE de
    projet quand **toutes** ses lignes portent un `Montant_attribue` (total) : par année `Attribue_2023…2026` (`DashboardLogic.resolveOpeAmounts`, `attSource: 'ope'`) ; sinon le budget saisi du
    projet en repli (`attSource: 'projet'`, dit dans la bulle du montant). **Total complet (04/12/2026, OPE-2023-0015 d'Antoine : 215 800 € attribués dont 113 100 € en 2022, le Dashboard affichait 102 700 € et 158 %)** : ce qui n'est pas
    dans 2023-2026 (`Montant_attribue` − somme des `Attribue_2023…2026` de la ligne, donc 2022 et avant, ou après 2026) est rangé dans la puce **« Sans année »**, comme le consommé cumulé de la ligne : le total « toutes années » est
    celui de la ligne (la puce apparaît dès qu'une OPE a un tel reste) ; une année choisie ne montre que l'attribué de cette année. Le saisi reste disponible (`entry.typed`) pour le contrôle. Une **ligne partagée** (réattribution, OPE RH) porte
    l'attribué de toute l'OPE sur **un seul projet, le même que pour son consommé** (le premier sans parent) : les autres projets qui la portent affichent 0 pour elle (« compris dans
    l'attribué de l'OPE », `shared`), le total du groupe n'ajoute donc pas le complément saisi sur la réattribution ; ces projets restent listés même sans montant dans l'année choisie.
    UB Invest ne répartit pas l'attribué par masse (M10/M20/M30) : les blocs par masse du volet d'une OPE lue sur la ligne n'affichent que le consommé. Les alertes lisent le même attribué
    (`AlertsLogic.metrics`, `source: 'ope'`) ; le complément d'une réattribution n'y est pas recompté. **Règle d'Antoine (30/11/2026, 15:09) : rien ne s'écrit dans les colonnes de montants de
    `Lignes_OPE` qui ne vienne d'UB Invest** (pas de reprise des montants saisis dans Projets, même là où l'OPE est vide) : sinon le contrôle de gestion est biaisé. Le champ rapporté de l'OPE
    dans Projets est créé par Antoine.
  - **Dates (Antoine, 30/11 et 01/12/2026)** : début = **date de l'instance** rattachée (`prolongation_DateCTOInitial` puis `Instance_ratache_date`, `Date_debut_Projet` en dernier recours) ; fin =
    **fin de l'OPE** : colonne `Lignes_OPE.Date_fin_OPE` (la plus tardive des lignes du projet), **écrite par l'import UB Invest depuis le 01/12/2026** (colonne Date créée par le widget avec les autres montants ; tant qu'un N° OPE n'a pas été importé après cette version, elle est vide) : d'ici là repli sur
    `Projets.Date_limite_financement`. La date de création de la ligne OPE n'est pas lue.
  - **Consommation** (5e onglet, `AlertsLogic` → `conso`) : projets en cours / en retard, engagements (AE) **et** paiements (CP). *Dépassé* : engagé (AE) ou consommé
    (CP) au-dessus de l'attribué (tolérance 1 €) ; *CP en retard* : part payée en retard sur le temps écoulé depuis l'instance (mêmes seuils 30 / 15 points et même
    horizon que les échéances) ; échéance passée : attribué non consommé. Le sous-engagement (AE) reste dans Échéances. Une barre AE, une barre CP (repère noir =
    temps écoulé). Le nombre du bouton compte des **projets distincts** (un projet dans deux familles compte une fois). Puce de la liste : « dépassé » ou « CP lents ».
  - **Écarts** (`js/pages/ope-control-logic.js`, `OpeControlLogic.compute`, tests `tests/suite-ope-control.js`) : par N° OPE, `Lignes_OPE.Montant_attribue` comparé à la
    somme saisie dans les projets qui la portent (toutes années 2023-2029, OPE 1 à 4 ; une réattribution ajoute son complément, une OPE RH partagée additionne ses
    projets). Statuts : égale (écart ≤ 1 €), différente, montant OPE absent (à importer), montant projet absent, **consommé sans attribué** (la ligne a du consommé et aucun attribué, ni sur l'OPE ni dans les projets : montants UB Invest pas encore écrits sur cette ligne, ou attribution à saisir ; 01/12/2026). Détail par année (2023-2026) quand les colonnes
    `Attribue_AAAA` existent, financeurs de la ligne, remarque pour une OPE à plusieurs financeurs (une seule ligne, montants additionnés : l'écart peut venir de la
    part de l'autre financeur). Sans colonne `Montant_attribue`, l'onglet dit que l'import ne les a pas encore écrits. Pas compté dans le nombre du bouton.
  - **Bailleur** : lu sur `Lignes_OPE.Bailleur` ; `Projets.Bailleur[_n]` ne sert plus que tant qu'aucune ligne de l'OPE n'a de bailleur. L'import crée cette colonne en
    **liste de références vers `Grands_Programmes`** (Grist rend des identifiants) : le Dashboard lit la table `Grands_Programmes` (colonne `Nom`, à l'ouverture, avec les dépenses)
    et remplace les identifiants par les noms avant tout calcul (`withBailleurNames`) ; un identifiant introuvable (table illisible) est ignoré, jamais pris pour « Idex ». Les valeurs
    déjà textuelles (ancienne colonne de choix) passent telles quelles. Une OPE InnovationS + Idex reste côté InnovationS (la part Idex n'est pas séparable).
  - **Axe et actions en références (04/12/2026, bug du « 11 » vu par Antoine)** : `Programmes.Axe_InnovationS` et `Actions_InnovationS` sont des colonnes de choix à l'origine ; converties en références, Grist rend des
    identifiants. Le Dashboard lit alors la table cible (`CoreGrist.refDisplay(table, colonne)` : table et « colonne à afficher » lues dans `_grist_Tables_column`, `visibleCol`) avec les dépenses et affiche le nom
    (`DashboardLogic.refNameMap` : colonne affichée, sinon une colonne de nom usuelle `Nom`, `Libellé`, `Titre`…, sinon la première colonne texte) ; une table cible illisible donne « #11 », jamais « 11 » nu. Choix texte : inchangé.
  - **OPE co-financée (04/12/2026, Antoine)** : une pastille « 2 financeurs » (bleue, bulle de survol) à côté du N° OPE, quand l'export montre plusieurs financeurs sur l'OPE ; la bulle et la première ligne du volet de l'OPE disent qui a attribué quoi,
    par année (« IdEx 113 100 € (2022 : 113 100 €) »). Le total, les pourcentages et la puce « Sans année » restent ceux de l'OPE entière : le consommé (AE, CP) ne se répartit pas par financeur. Pas de pastille avec un seul financeur.
  - **Dates de l'OPE sur sa ligne (04/12/2026, Antoine)** : à droite du numéro, « début → fin », **celles de l'OPE dans l'export UB Invest** (« Date début » = la plus ancienne, « Date fin » = la plus tardive de ses
    lignes de financement : `DashboardLogic.opeDatesSplit` / `datesOfOpe`, lues dans l'export déjà dans Grist, rien à écrire). La fin écrite sur la ligne OPE (`Lignes_OPE.Date_fin_OPE`) l'emporte quand elle existe ;
    sinon la fin de l'export est affichée (bulle : « pas encore écrite sur la ligne OPE : « Écrire » dans l'import la note avec son historique »). **Jamais la date de l'instance du projet** (corrigé le 04/12/2026 à 14:46, Antoine :
    « une date de début qui ne semble pas la bonne et pas de date de fin ») : c'est celle du projet, la même sur toutes ses OPE. Une OPE absente de l'export et sans fin écrite n'affiche rien. Au survol de la fin
    écrite, une bulle donne l'**historique des changements** (« date posée au… », « 31/12/2025 → 31/12/2026 (prolongation de 365 jours) ») relu dans `Import_Journal` (lignes `Lignes_OPE` dont `Apres` contient
    `Date_fin_OPE`, `Avant` = la valeur d'avant ; un lot annulé ne compte pas ; `DashboardLogic.endHistory`) ; journal illisible = pas d'historique. Les alertes d'échéance lisent toujours `Date_fin_OPE` seule. Aucune hauteur de plus.
  - **Pourcentages en orange** (01/12/2026, Antoine : « si CP > AE, c'est une alerte en orange dans les pourcentages, y compris si AE est à 0 ») : quand le consommé (CP, ou AE selon la
    mesure choisie) dépasse l'attribué affiché de plus de 1 €, le pourcentage prend une pastille orange (jetons `--warning*`) avec une bulle qui donne les deux montants : lignes de la
    liste à tous les niveaux (volet, projet, OPE), ligne « Total », pourcentage du bloc de totaux et des graphiques (sauf le groupe « Sans année », cumul depuis l'origine sans attribué).
    Un attribué à 0 avec du consommé est signalé aussi (le pourcentage s'affiche « — »). C'est un repère de plus que le rouge de `over` (consommé daté > attribué, barre et montant).
    `DashboardLogic.exceeds(cons, att)`.
  - **Une ligne par OPE, repliée** (01/12/2026, Antoine : « en plus de l'affichage de la ligne OPE, ce truc [les filtres et les blocs de dépenses] uniquement derrière un volet replié par défaut ») :
    sous un projet ouvert, chaque OPE a sa ligne (pastille « OPE » seule, ou « OPE 1 », « OPE 2 »… quand le projet en a plusieurs ; numéro, libellé, bailleur si Idex, pourcentage, attribué,
    consommé), **y compris quand le projet n'en a qu'une**. Les dates, la recherche et les trois blocs par masse sont dans le volet de cette ligne (chevron), **replié par défaut** ; l'état
    n'est pas retenu. Sans ligne OPE rattachée, la ligne le dit (« aucune ligne OPE ») et le volet explique pourquoi il n'y a pas de dépense détaillée.
  - **Numéro d'OPE cliquable** (01/12/2026) : le N° OPE est un bouton (`data-db-ope-open`, id de la ligne `Lignes_OPE`) qui ouvre la modale « Modifier la ligne OPE » (`openEditOpeModal`) :
    sur chaque ligne d'OPE et sur les fiches de l'onglet Écarts. Une OPE sans numéro s'affiche « N° à venir ».
  - **Pourcentages sans arrondi trompeur** (01/12/2026, Antoine : 6 496 € sur 6 500 € s'affichaient « 100 % » : « en compta ce n'est pas rien ») : `DashboardLogic.pctLabel` n'affiche 0 % ou
    100 % que si c'est exact ; un euro consommé donne « <1 % », 99,5 % à 99,99 % donne « >99 % », juste au-dessus de l'attribué « >100 % » ; partout (liste, total, graphiques, alertes).
    La barre montre au moins un trait dès qu'il y a du consommé.
    Un **vrai 100 %** (consommé = attribué au centime, `DashboardLogic.isFull`) : le texte du pourcentage passe en vert (`--success`), discrètement, sans pastille ni bulle.
- **« N décisions » sur une OPE** (04/12/2026, Antoine : « OPE-2024-0020 a deux lignes sur UB Invest, mais sur mon Dashboard j'ai la somme fusionnée des deux et pas de tag Réattribution ») : la ligne OPE
  additionne toutes les décisions de l'OPE (l'export réunit les décisions d'une ligne de financement en un seul N° décision et un seul montant), donc le total fusionné est normal. Le tag Réattribution, lui, ne
  vient que du **Type** d'une ligne de Projets (Réattribution ou Prolongation, avec son Projet parent) : sans seconde ligne dans Projets, rien à étiqueter. Le widget relit la colonne **Détail des décisions**
  de l'export (`Import_Financements.Detail_decisions`, JSON `[{n, d, a, s}]`, la même que l'import ; `DashboardLogic.decisionSplit` / `decisionsOfOpe`) et montre une pastille **« 2 décisions »** (même style que
  « N financeurs ») sur la ligne OPE, et sur la ligne du projet quand il n'a pas de ligne rattachée et qu'une seule de ses OPE a plusieurs décisions. Au survol : n°, date et montant de chaque décision (la
  somme est l'attribué affiché), et l'invitation à créer la ligne de réattribution dans Projets (Type + Projet parent) pour la voir à part ; le volet de l'OPE liste la même chose (« Attribué par décision »).
  Jamais « réattribution » affirmé : une prolongation acceptée à 0 € compte aussi comme décision ; une décision refusée sans montant, non. Une même décision chez deux financeurs = un co-financement, pas deux
  décisions. Export sans la colonne (ancien export, formulaire sans le champ) : aucune pastille. Une OPE partagée n'affiche pas ses décisions sur le projet qui n'en porte pas l'attribué.
- **Triangle d'alerte « À régler »** (04/12/2026) : un petit triangle orange (`.db-todo`, dans la ligne, sans hauteur de plus) sur le projet, sa ligne rattachée ou sa ligne OPE encore « À régler » dans la review
  de l'import UB Invest : même calcul que les alertes « Dans l'import » (`ImportWaitingLogic`, état « todo » ; la ligne OPE est celle dont l'état est rouge ou orange dans la review, `openCodes`). Pas de triangle pour
  « Plus tard » ni « Prêt à écrire ». Le calcul se fait juste après le dessin de la liste (jamais pendant), puis la liste est redessinée une fois si le résultat diffère.
  **Le survol dit le souci** (04/12/2026, 14:32) : chaque case rouge ou orange encore ouverte de la review, en clair et avec les deux valeurs (« structure de OPE-… : Grist « LAB1 » ≠ export « LAB2 » »,
  « fin « 01/01/2023 » : Fin avant le début », « rapprochement à trancher : Plusieurs projets de Grist portent ce nom », « instance … à rattacher ou à écarter », ligne de Grist à qualifier…) : `causes` et
  `opeCauses` (rangées par N° OPE) de `ImportWaitingLogic`, jusqu'à 5 lignes puis « … et N autres » ; le triangle d'une ligne OPE ne dit que le souci de son OPE. **Le clic ouvre l'import sur la ligne du
  projet** (`openImportOn` ; ancre `tr.ih-tr[data-ih-entry]`, clés `keys` portées par `data-db-import-keys`, aussi sur les boutons « Dans l'import UB Invest » des alertes) : si une puce, la recherche, le
  financeur ou un filtre de colonne la cache, ils sont levés pour la visite (rien n'est enregistré dans la vue de la personne) ; la ligne est centrée (`scrollIntoView`) et éclairée ~2,6 s (`.db-flash`, css/dashboard.css) ;
  sans ancre trouvée (export non chargé, projet absent), l'import s'ouvre simplement. Seuls l'API exportée de la page d'import (`open`, `state`, `render`) et le DOM sont utilisés.
- Pas dans cette version : export.

## Sous-header du Dashboard : accès à l'import et au contrôle de gestion (07/12/2026)

La page d'import UB Invest et le Contrôle de gestion s'ouvrent depuis une **bande sous l'en-tête** : `Dashboard | Import UB Invest | Contrôle de gestion` (mêmes pastilles que Conventions / Notifications). L'en-tête principal reste affiché tout le temps. Les raccourcis **Alt+Maj+I** et **Alt+Maj+G** restent (dits au survol des entrées).
Historique : Antoine a d'abord choisi un menu ▾ (livré `2d70146`), puis, le 07/12, **« Passer au sous-header »** : le menu est retiré (plus de `.nav-split`, flèche, `nav-menu.js`).
- **Un seul bandeau sur le Contrôle de gestion** (07/12/2026, demande d'Antoine, capture à l'appui) : sur cette page, la bande du haut est cachée et les trois entrées sont dans la barre de filtres de la page, sur la même ligne : `[Dashboard | Import UB Invest | Contrôle de gestion] │ [Montants | Structure UB Invest] │ [InnovationS | Idex | Les deux] … [recherche]`. Les mots « Vue » et « Financeur » sont retirés pour que tout tienne sur une ligne à 1100 px (ils restent en nom accessible et au survol) ; sous ~1000 px la recherche passe à la ligne. Code : `SubNav.tabsHtml('cg')` (copie du balisage de `#subnav`, `INLINE = { cg: true }` dans `subnav.js`) appelée par `topHtml()` de `page-controle-gestion.js` ; styles `.cg-top .subnav-tabs` dans `css/controle-gestion.css`. Le Dashboard et l'import gardent la bande (leurs barres sont déjà pleines). Hauteur : le contrôle de gestion retrouve celle d'avant le sous-header (la barre fait une ligne, 58 px, et la bande n'ajoute rien).
- La bande n'apparaît que sur les six pages de la famille Dashboard (Dashboard, import, contrôle, **OPE**, **Plan d'engagement**, **RH**, voir plus bas) ; l'entrée de la page affichée est marquée (fond blanc, texte bleu, `aria-current="page"`). Ailleurs (Projets, Administratif, Annuaire…) elle est cachée et n'occupe rien.
- Code : `js/core/subnav.js` (`window.SubNav` : `wire()` appelée par `initializeApp`, `sync()`, `go(clé)`) ; elle se règle toute seule sur la page affichée (observateur sur la classe des `.view`), quel que soit le chemin d'ouverture (raccourci, lien, onglet). Balisage `#subnav` dans `index.html` et dans le squelette `tests/index.html` ; styles `.subnav*` dans `style.css`. Tests `tests/suite-subnav.js` et un cas dans `tests/suite-performance.js` (bouton cliqué pendant le chargement : mis de côté puis rejoué, comme les onglets ; `[data-subnav]` est dans `LOCKED_CLICK_SELECTOR`).
- « Dashboard » dans la bande passe par l'onglet principal de l'en-tête (appelé **Finance** depuis le 07/12/2026 12:11, demande d'Antoine : « renommer en haut Dashboard en Finance, et le sous-menu Dashboard on le garde, il fait sens » ; son id reste `btn-dashboard` / `view-dashboard`, donc la page retenue au rechargement ne change pas) (même chemin que son clic : page retenue, rendu, nouvel onglet) ; « Import UB Invest » et « Contrôle de gestion » appellent `ImportHistoriquePage.open()` / `ControlGestionPage.open()`. Sur la page déjà affichée, un clic ne relance rien.
- L'onglet **Finance de l'en-tête reste allumé** sur le Dashboard, l'import, le contrôle de gestion et la page OPE (avant, aucun onglet ne l'était).
- **Boutons de retour retirés** (la bande fait le retour, une information n'est dite qu'une fois) : « ← Dashboard » du contrôle de gestion et « ← Dashboard » de l'import. Le titre « Contrôle de gestion » reste pour les lecteurs d'écran (masqué visuellement). Le bouton « ← Contrôle de gestion » de l'import ouvert depuis un dossier du contrôle (`openOnDossier`) reste : il ramène à ce dossier.
- Hauteur (mesurée à 1100 px, vraie page, jeu de démonstration) : bande 37 px + 12 px dessous. Dashboard : le contenu commence 25 px plus bas qu'avant ; Contrôle de gestion : la barre du haut passe de 102 à 58 px (plus de retour ni de titre qui reviennent à la ligne) et la bande est fondue dans cette barre, la page est donc 44 px **plus courte** qu'avant le sous-header ; import : +37 px (l'import n'a pas d'autre gain), le mode ▴ Réduire rend toute la hauteur.
- Largeur : la barre du haut est revenue à sa largeur d'avant le menu (839 px à 1400 px) ; aucune ligne de plus entre 1190 et 1240 px.
- Le mode ▴ Réduire de l'import cache l'en-tête **et** la bande : ▾ Afficher les ramène.
- L'import et le contrôle ne sont pas des onglets de la barre (`.nav-btn[data-view]`) : ils sont retenus au rechargement comme des sous-pages (voir plus bas) ; le **clic molette / Ctrl+clic sur la bande, comme sur tout onglet du widget, ouvre un nouvel onglet** (règle du 30/11 rappelée le 08/12, voir « Ouvrir une page dans un nouvel onglet »).

## Finance : onglets « Plan d'engagement » et « RH » (07/12/2026, demande d'Antoine), non validés dans un vrai Grist

Deux entrées de plus au sous-header : `Dashboard | Import UB Invest | Contrôle de gestion | OPE | Plan d'engagement | RH`. Pour l'instant **un seul champ texte** par page, rien d'autre (chantier secondaire).
- **Plan d'engagement** (`PlanEngagementPage`, `view-plan-engagement`) : une bande (années 2022 à 2030, liste partagée `CoreYears` (`js/core/program-years.js`), + financeur) et une carte avec le champ texte **de l'année choisie**. Le financeur est **fixé sur InnovationS** : la bascule (même dessin que celle du Dashboard) garde InnovationS allumé, Idex et « Les deux » ne répondent pas (`aria-disabled`, la raison au survol) et une bulle « ? » l'explique ; le choix de financeur du Dashboard n'est ni lu ni modifié. L'année choisie est retenue par utilisateur ; les textes non enregistrés d'une année restent en mémoire quand on change d'année (pastille ● sur l'année). Ctrl+Entrée enregistre.
- **RH** (`RhPage`, `view-rh`) : la carte et son champ texte, sans bande.
- **Modèle Grist** (`FinanceNotesLogic.SPECS`) : `Plan_engagement` (`Annee` Entier, `Texte` Texte ; UNE ligne par année, prête à recevoir d'autres colonnes), `Suivi_RH` (`Texte` Texte ; une ligne), et `Preferences_Widget.Plan_engagement_annee` (Entier ; l'année de chaque utilisateur). Le financeur n'est pas stocké (l'onglet est fixé sur InnovationS).
- **Création sûre, jamais au chargement** (`js/core/safe-schema.js`, `window.CoreSafeSchema`, après l'incident « tableData not yet loaded » du 07/12) : à l'ouverture la page LIT seulement (structure relue en direct) ; si la table manque, le champ est vide et une puce bleue **« Table à créer »** (orange si la création a été refusée) porte le schéma exact dans sa bulle. Le premier « Enregistrer » (un geste) crée la table en **une seule action groupée** (`AddTable` avec ses colonnes, jamais de description ni de métadonnée `_grist_*` écrite), puis écrit la ligne. Garde-fous : interrupteur `CoreSafeSchema.config.enabled` (faux = rien ne se crée, la puce dit de créer la table à la main), geste obligatoire (`fromUser: true`), document chargé (`SuiviApp.isDataComplete()`), une seule création à la fois, structure relue juste avant (jamais si elle existe), aucun réessai en boucle, la table `Preferences_Widget` n'est jamais créée par ces pages. Si Antoine préfère créer les tables à la main : `Plan_engagement(Annee: Entier, Texte: Texte)`, `Suivi_RH(Texte: Texte)`, colonne `Plan_engagement_annee` (Entier) dans `Preferences_Widget`.
- **Largeur** : la bande du sous-header tient sur une ligne à 1 100 px (602 px de large, 37 px de haut). Dans la barre du **Contrôle de gestion** (un seul bandeau), « Plan d'engagement » s'écrit **« Plan »** (nom entier au survol, attribut `data-short` du balisage) : avec les six noms entiers, la recherche passait à la ligne (102 px au lieu de 58).
- Retenues au rechargement comme l'import, le contrôle et l'OPE (`SUB_PAGES` de `js/app.js`) ; les flèches précédent / suivant les nomment et rouvrent Plan d'engagement sur l'année choisie (`data-fnp-year`).
- Code : `js/pages/page-finance-notes.js`, `js/pages/finance-notes-logic.js` (règles pures), `css/finance-notes.css` (préfixe `fnp-`). Tests : `tests/suite-plan-engagement-rh.js`, `tests/suite-safe-schema.js`, cas ajoutés à `suite-subnav.js`, `suite-navigation.js`, `suite-nav-history.js`.

## Type des lignes OPE : icône partout et page « OPE » (07/12/2026, point 6.2 d'Antoine)

Demande : « tagger les OPE RH / Projet / Reversement, avec une icône à côté de leur nom, et un outil pour remplir la colonne ». Maquette interactive validée (« c'est top ! juste me rajouter 2 colonnes date début / fin »). Choix d'Antoine par cartes : la page est la **4e entrée du sous-header** (`Dashboard | Import UB Invest | Contrôle de gestion | OPE`) ; le style est des **pictogrammes**.
- **Colonne** : `Lignes_OPE.Type_ligne_OPE` (Choice `Reversement`, `RH`, `Projet`), qui existait déjà (fiche de la ligne OPE, lue par l'import). Aucune nouvelle table ni colonne ; la colonne est créée par le widget à la première validation si elle manque (`CoreOpes.lineTypeColumn`, `AddColumn` avant l'écriture). Une valeur ajoutée à la main dans Grist et inconnue du widget est traitée comme « pas de type ».
- **Icône** (`js/core/ope-type.js`, `window.OpeType`) : `OpeType.iconFor(ligne | id | N° OPE | { id, code })` rend un pictogramme gris de 16 px (RH = personne, Projet = boîte, Reversement = deux flèches), avec nom lisible (`aria-label="OPE RH"`) et bulle au survol ; **sans type, rien**. `OpeType.setStyle('letters')` les remplace par RH / PRJ / REV. Posée à gauche du N° OPE : Dashboard (OPE de chaque projet, deux endroits), Contrôle de gestion (dossiers, comparaison, lignes sans projet), Installation des fonds (carte projet), fiche projet (champ « Ligne OPE », `.cp-ref-ty`), et sur la page OPE. **Pas encore** dans la page d'import UB Invest (fil de l'import) ni dans les alertes : une ligne à ajouter par endroit (`OpeType.iconFor`).
- **Page OPE** (`js/pages/page-ope.js`, `js/pages/ope-types-logic.js`, `css/ope.css`, `OpePage.open()`) : une ligne par ligne OPE ; colonnes (à 1 100 px, la carte défile de côté en dessous de 1 040 px) : case · N° OPE (icône du type) · Projets (**un projet n'est jamais dit deux fois** : un seul → son nom cliquable ; plusieurs → « N projets » qui déplie la liste nom · type, une ligne par projet, jamais le nom d'un projet en tête puis encore dans la liste ; test général dans `suite-ope-types.js`) · **Programme** (le nom passe à la ligne, jamais coupé ; titre au survol) · Début (instance) · Fin OPE · **% consommé** · Type (trois pictogrammes seuls, nom au survol) · Pourquoi / **Reversé à** · actions (« Valider », poubelle). Une barre : recherche (N° OPE, projet, **programme**, structure), filtres « À typer » (par défaut quand il en reste), RH, Projet, Reversement, Toutes, puce « Lignes vides N », bascule **Financeur** à droite. **Rien n'est écrit sans validation** : les types sûrs sont cochés d'avance, **« Valider N cochées » est dans une barre collée en bas de la carte** (« Écrit seulement le type : rien n'est modifié dans l'import ni dans les projets ») ; elle écrit d'un seul envoi groupé (`BulkUpdateRecord`) et **ne touche que les lignes à l'écran** ; « Valider » valide une ligne ; un clic sur un des trois types l'écrit tout de suite (même sans type deviné) ; bulle « Annuler » (6 s) et Ctrl+Z (hors champ de saisie et hors fenêtre) pour revenir au type d'avant. Filtre et recherche retenus par utilisateur (`Preferences_Widget` : `Ope_filtre`, `Ope_recherche`, `Ope_programme_tri`, `Ope_programmes_masques`).
  - **Programme** : les programmes des projets qui portent la ligne (`Programmes.Programme`), plusieurs si la ligne est partagée. Tri par clic sur l'en-tête (croissant, décroissant, aucun) ; entonnoir = liste à cocher des programmes, avec « Sans programme » (les deux retenus par utilisateur). La recherche lit aussi le programme.
  - **Financeur** : la même bascule que le Dashboard (InnovationS | Idex | Les deux), **partagée avec lui** (`DashboardPage.bailleurMode()` / `setBailleurs(mode)`, retenue dans `Dash_bailleurs`) : changer ici change là-bas. Le financeur d'une ligne est celui de `Lignes_OPE.Bailleur` (vide ou inconnu = InnovationS, même règle `bailleurClass` que le Dashboard) ; `Grands_Programmes` est lue par la page (`CoreGrist.getTable`) pour nommer les bailleurs. Les compteurs des filtres suivent le financeur.
  - **% consommé** : règle du Dashboard (`DashboardLogic.pctText` / `exceeds` : jamais 0 % ni 100 % arrondis, « <1 % », « >99 % », orange si le consommé dépasse l'attribué) avec une fine barre ; au clic, **un tableau par année** (demande d'Antoine, 08/12) : Année · Attribué · CP · AE · Dispo (AE), une ligne par année **de l'ouverture de la ligne (`Date_ouverture_OPE`, à défaut la 1re année de donnée) à aujourd'hui**, puis « Non réparti » et la ligne **Total** (celle d'UB Invest : `Montant_attribue`, `totalCPConsomme`, `Consomme_AE`, disponible = attribué − AE, jamais négatif ; pastille orange « Dépasse l'attribué » avec la bulle du montant). **D'où vient chaque année** (`OpeTypesLogic.yearsOf`, lecture seule, jamais de valeur inventée) : CP et AE par année = le **détail de l'import BO** (`Depenses_OPE`, `Exercice`, rattaché par `Code_operation` = N° OPE) ; l'attribué par année = `Attribue_2022…2026` de l'import UB Invest ; le disponible d'une année = attribué − AE de cette année, seulement si les deux sont connus (négatif = orange). **Une cellule sans donnée est un « — »** dont la bulle (souris et clavier) dit pourquoi : année sans dépense détaillée dans l'import BO, aucun détail importé pour cette OPE (UB Invest ne donne que le cumul), attribué non détaillé par année, attribué par année seulement de 2022 à 2026, pas de disponible sans attribué ou sans AE datés ; un « 0 € » est un vrai zéro. **« Non réparti »** = ce qu'aucune année n'explique (cumul UB Invest − détail BO, attribué − attribué par année) ; elle n'existe que si elle dit autre chose que le total (sinon seul le total est écrit, une seule fois). Tests : `tests/suite-ope-types.js` (« montants par année »). Sans attribué, le chiffre est écrit sans barre.
  - **Reversé à** : seulement pour une ligne de type Reversement, lu **uniquement par `OpeReversement.targetsOf`**, qui ne lit que la LIGNE OPE (`Reverse_a_partenaire[_2]`, puis `Reverse_a`) : **jamais les partenaires de la convention du projet** (08/12, Antoine : deux OPE du même projet montraient toutes deux les deux partenaires). Structures = bouton qui ouvre sa fiche (`openEditStructureModal`), Établissements = texte (aucune fiche d'Établissement n'existe). Ligne sans partenaire = **« Partenaire non affecté »** (orange, bouton `data-opg-assign` → `ProjectModal.open(projet porteur, { tab: 'conventions' })`, `'budget'` si la convention n'est pas cochée) ; sans projet, un tiret avec sa bulle. Tests : `tests/suite-ope-types.js` (« vient de la LIGNE OPE ») et `tests/suite-ope-reversement.js` (mondes tirés au hasard : une ligne ne nomme jamais un établissement qu'elle ne porte pas).
  - **Volets d'une ligne** (08/12, Antoine : « quand on replie le volet de l'OPE, le volet du pourcentage ne se replie pas ») : « N projets » est le volet de l'OPE ; le tableau par année (clic sur le %) et la confirmation de suppression s'ouvrent SOUS elle. **Un sous-volet ne survit jamais à la fermeture de son parent** : replier « N projets » (ou en ouvrir un autre) ferme ses sous-volets (`setOpen` / `collapseSubs`), et une ligne cachée par un filtre perd ses volets (`pruneVolets`). Tests : « un sous-volet ne survit jamais à la fermeture de son parent ».
  - **Tableau par année et import BO** (08/12, OPE-2025-0477 : tout le consommé en « Non réparti ») : `yearsOf` dit où en est l'import BO pour la ligne (`source` : `empty` = `Depenses_OPE` vide, import pas encore écrit ; `other` = rien pour ce N° OPE ; `undated` = dépenses sans exercice ; `ok`) ; sous le tableau, une note orange d'une ligne et le bouton **« Ouvrir l'import BO »** (page d'import, onglet Import BO) tant que du consommé n'a aucune date ; les bulles des tirets et de « Non réparti » disent la raison exacte. « Non réparti » ne garde que le cumul d'UB Invest que le détail daté ne retrouve pas. `Depenses_OPE` est **relue à chaque ouverture du tableau** (import écrit depuis un autre onglet) ; une relecture impossible garde l'affichage.
  - **Supprimer une ligne OPE** (demande d'Antoine : retirer celles que crée la modale « Créer un projet » par défaut ; **retour du 08/12 : « zéro impasse »**, la corbeille SUPPRIME, elle ne refuse jamais) : suppression **réelle**, par la brique commune `DeletionHistory` (`js/core/deletion-history.js`, table `Historique_Suppressions`, **aucune table créée ici**) : `prepare` → `plan` → `apply` en **un seul envoi groupé** (les références des projets sont vidées dans le même envoi) ; « Annuler » (bulle) et Ctrl+Z appellent `undo` (la ligne revient sous le même identifiant avec ses montants, les références des projets sont rétablies, l'historique la marque « Annulée »). Poubelle sur chaque ligne ; **confirmation à bouton rouge pour TOUTE ligne**, même une ligne qui porte un attribué, un consommé CP / AE, des dépenses détaillées (`Depenses_OPE`) ou qui figure dans le dernier import UB Invest : le panneau dit « Elle porte : 2 275 € consommés (CP) · … », « Retirée de : ESSAI : OPE 2 » (ou « aucun projet ») et « Ensuite » (gardée dans l'historique, « Annuler » la remet avec ses références et ses montants). **« Retirer du projet »** (ou « Retirer des projets ») quand un projet la porte : la ligne OPE est gardée, seules les références des projets sont retirées en un envoi (`plan({ detachOnly: true })`, motif « retrait », annulable comme une suppression). **Une panne n'est jamais un message seul** : une lecture refusée (table qui pointe vers la ligne illisible avec les droits de la personne : rien n'est supprimé à l'aveugle) propose « Réessayer », une écriture en panne a son « Réessayer » dans la bulle, la page en erreur de lecture aussi. Filtre **« Lignes vides »** (ni N° OPE ni aucun usage) : les lignes vides n'ont aucun type deviné, leur poubelle est toujours visible, et « Supprimer N lignes vides » (barre du bas, une confirmation) supprime les lignes cochées ; hors de ce filtre, pas de suppression en masse. Garde-fous : `tests/suite-ope-types.js` (cas d'Antoine : « Aucun projet » avec 2 275 € consommés ; retrait ; pannes) et `tests/suite-zero-impasse.js`.
- **Retirer le type (10/12/2026, Antoine : « pouvoir dé-typer une OPE pour la rebasculer dans « À typer » »)** : recliquer le pictogramme du type posé (bouton enfoncé, bulle « RH : un clic retire le type ») écrit un type vide (`Type_ligne_OPE` = `''`) sur cette ligne seule ; elle revient dans « À typer », décochée (la proposition reste visible, « Valider N cochées » ne la retape pas d'office). Même chemin que tout changement de type (`apply`) : bulle « Annuler » et Ctrl+Z sur la page, erreur exacte + « Réessayer » si Grist refuse. Tests : `tests/suite-ope-types.js` (« recliquer le type posé le retire … »).
- **Déduction** (ordre ; une *famille* = un projet et ses prolongations / réattributions, qui ne comptent pas comme des projets de plus) : `Reverse_a` rempli → Reversement, sûr (« Reversé à ») ; un projet avec « Convention de reversement » → Reversement, sûr si une seule famille (« Convention »), sinon « À arbitrer » ; que de l'ingénierie (`Type_projet`) → RH, sûr (« Ingénierie ») ; 3 familles ou plus → RH, sûr (« Partagée ») ; **indice de personnel** sur une OPE à 2 familles ou moins → RH **à confirmer**, jamais coché d'avance (« Dépenses RH » : au moins 80 % des dépenses importées de l'OPE sont en Personnel M30, lues dans `Depenses_OPE` sans rien écrire ; « Libellé RH » : le libellé de l'opération parle de RH, personnel, postes ou salaires) ; 2 familles → « À choisir » (rien de deviné) ; 1 famille → Projet, sûr (« Projet unique » ; « Même projet » quand la famille compte plusieurs lignes de Projets) ; aucun projet → rien. **Limite connue** : une OPE RH portée par un seul projet (et sa réattribution), sans dépenses de personnel importées ni libellé parlant, est devinée « Projet » (sûr) : c'est le cas du « Technicien » des Tiers lieux ; d'où la relecture avant « Valider N cochées ».
- **Dates** (règle d'Antoine, mêmes libellés que l'import) : *Début (instance)* = date de l'instance qui a validé le projet (`prolongation_DateCTOInitial`, à défaut `Instance_ratache_date` ; la plus ancienne des projets qui portent la ligne), à défaut le démarrage saisi (« début projet ») ; l'ouverture de l'OPE dans UB Invest (`Lignes_OPE.Date_ouverture_OPE`, écrite par l'import ; à défaut « Date début » de l'export) n'est qu'un complément en gris dessous (« Ouverture OPE »). *Fin OPE* = `Lignes_OPE.Date_fin_OPE` écrite par l'import, à défaut la fin du dernier export (« UB Invest » dessous) ; **jamais `Date_limite_financement`**. Chaque en-tête dit laquelle des dates il montre.
- Lecture hors validation : la page lit `Lignes_OPE`, `Projets`, `Programmes`, `Grands_Programmes`, `Structures`, `Etablissements` (via `OpeReversement.targetsOf`), `Depenses_OPE`, `Import_Financements` / `Import_Lots` (dates, présence dans l'import) et **n'écrit que** `Lignes_OPE.Type_ligne_OPE` (validation), la suppression et son annulation (`DeletionHistory` : `Lignes_OPE`, les références des projets, `Historique_Suppressions`) et ses préférences. Tests : `tests/suite-ope-types.js` (déduction, dates, programme, financeur, % consommé, Reversé à, suppression, icône, page, mise en page à 1 100 px avec la vraie police Manrope — la mesure ne dépend donc pas de la police de la machine —, branchements) et `tests/suite-subnav.js` (4 entrées, barre du contrôle de gestion sur une ligne à 1 100 px).
- **6.3 d'Antoine** (programme à côté de chaque projet mentionné) n'est pas ici : fil de l'import.

## Flèches précédent / suivant dans l'en-tête (07/12/2026)

Le widget ne change jamais d'adresse (le « précédent » du navigateur ne sert à rien ici) : Antoine a demandé des flèches ‹ › en haut. Elles sont dans l'en-tête, collées à gauche de la barre de navigation (même capsule grise), **aucune ligne de plus** : l'en-tête reste à 62 px à 1100, 1200 et 1400 px, avec ou sans la pastille ⚠ d'accès.
- Code : `js/core/nav-history.js` (`window.NavHistory` : `wire`, `rebase`, `go`, `back`, `forward`, `state`), appelé par `initializeApp` (`wire()` au départ, `rebase()` une fois la page retenue du dernier passage rétablie : elle n'est pas un « pas » de la personne). Boutons `#btn-hist-back` / `#btn-hist-forward` dans `index.html` et le squelette de test ; styles `.hist*` dans `style.css`. Aucune page n'est modifiée. Tests : `tests/suite-nav-history.js` (13 cas).
- **Ce qui est retenu** (en mémoire, par onglet du navigateur, perdu au rechargement ; 60 entrées au plus) : la **page** affichée (Projets, Dashboard, Import UB Invest, Contrôle de gestion, Administratif…) ; l'**onglet ou la vue** choisis dans la page, repérés par leur attribut (`TAB_GROUPS` : `data-admin-tab`, `data-todo-tab`, `data-annu-tab`, `data-annu-view`, `data-ih-tab`, `data-cg-view`) ; le **dossier ouvert** du contrôle de gestion (`OPEN_ROWS` : `data-cg-row`, `data-cg-srow`), mémorisé **dans l'entrée de la page** sans en créer une de plus à chaque ouverture (dix dossiers ouverts ne demandent pas dix « précédent »). Pour qu'une page voie ses onglets retenus, son bouton « en cours » doit porter `aria-selected="true"` ou `aria-pressed="true"` ; une ligne qui se déplie, `aria-expanded` (un test relit le code des pages pour que ces attributs ne disparaissent pas en silence). Une nouvelle page avec des onglets : ajouter son attribut à `TAB_GROUPS`.
- **Comment on revient** : comme la personne le ferait : clic sur l'onglet de la barre, `open()` de l'import et du contrôle de gestion (comme le sous-header), clic sur l'onglet ou la ligne retenue. Un « précédent » ou « suivant » ne crée pas d'entrée ; un nouveau chemin efface ce qui était « après », comme un navigateur. Tant que toutes les tables ne sont pas lues, rien ne s'ouvre (le clic sur une flèche est mis de côté par le verrou de chargement, puis rejoué).
- Boutons désactivés au début et à la fin de l'historique, atténués ; l'infobulle dit pourquoi (« Rien avant (Alt+←) ») ou nomme la destination (« Précédent : Administratif · Conventions (Alt+←) »).
- **Alt+← / Alt+→** : même effet, sauf dans un champ de saisie (sur Mac, Option+flèche déplace le curseur), sous une fenêtre modale, avec Maj ou Ctrl, et quand il n'y a rien où aller (le navigateur garde alors son « précédent » habituel, comme avant).
- **Pas couvert** : les fenêtres (fiche projet…), le dossier précis d'une page d'instance ou de l'import (la page se rouvre sur sa vue par défaut), les filtres et recherches (ce ne sont pas des déplacements) ; un nouvel onglet du navigateur (clic molette, Ctrl+clic) a son propre historique, vide au départ.

## Annuler / rétablir partout : Ctrl+Z (07/12/2026, demande d'Antoine)

« Besoin d'un contrôle Z partout sur le widget, notamment dans Instances. » Un seul mécanisme, au niveau des écritures Grist : **tout ce que le widget écrit dans une table de données est annulable**, sans que chaque page ait à y penser.
- Code : `js/core/undo.js` (`window.CoreUndo` : `install`, `wire`, `undo`, `redo`, `offer`, `onApplied`, `state`, `canUndo`, `canRedo`) ; installé par `js/core/grist-api.js` (avant `CoreAccess.instrument`), câblé par `js/app.js` (`wireUndo`) ; tests `tests/suite-undo.js` (pile, clavier, boutons) et `tests/suite-instances-undo.js` (cas réels de la page Instances).
- **Comment** : `docApi.applyUserActions` et `fetchTable` sont enveloppés. Les valeurs « d'avant » viennent d'une copie des tables déjà lues par le widget (relue si elle a plus de 5 minutes, ou si la table n'a jamais été lue : l'ordre des écritures est conservé) ; aucune lecture de plus dans le cas courant. Annuler **relit Grist** et vérifie que ce que le pas avait écrit y est encore : si quelqu'un (ou une autre action) a modifié la cellule depuis, **rien n'est écrit**, le message dit laquelle (« Non annulé : « statut macro » de projet n°1 est modifié depuis. ») et le pas est retiré.
- **Un geste = un pas** : tout ce qu'un clic, une touche ou un dépôt écrit (plusieurs paquets, plusieurs tables : un point déplacé avec ses sous-points, ses invités et ses liens) s'annule d'un coup. La même cellule réécrite en moins de 4 s (saisie au fil de l'eau) reste un seul pas. 50 pas au plus, perdus au rechargement.
- **Suppression** : annuler recrée la ligne **sous son numéro d'origine** (`AddRecord` avec identifiant explicite, comme l'historique des suppressions) avec toutes ses colonnes de données, et remet les références que Grist a pu vider. Annuler un ajout retire la ligne, sauf si quelqu'un l'a modifiée depuis.
- **Clavier** : `Ctrl+Z` / `Cmd+Z` annule, `Ctrl+Y` / `Ctrl+Maj+Z` rétablit. Jamais dans un champ de saisie (le navigateur garde son annuler natif), ni sous une fenêtre ouverte, ni quand une page a gardé la touche (l'import et la page OPE ont leur propre brouillon). Message en bas : « Annulé : Projet « ALPHA » : statut macro · cliquez ici pour rétablir (Ctrl+Y) » ; un clic sur le message d'une action (« Lien retiré… · cliquez ici pour annuler ») annule CE pas, sauf si d'autres ont suivi (il le dit).
- **Boutons ↶ ↷** à droite de ‹ › dans l'en-tête (même capsule, un trait les sépare) : grisés tant qu'il n'y a rien à faire, la bulle dit pourquoi puis nomme le pas (« Annuler : Point « Revue » : titre (Ctrl+Z) »). Pour que l'en-tête garde ses lignes à 1100 et 1280 px, ils font 26 px et les onglets de la barre ont 12 px de marge au lieu de 15.
- **Libellés** : « Projet « ALPHA » : statut macro », « Ajout : point « Revue » », « 3 points : durée » ; les colonnes des tables propres au widget (`Instance_*`, `Suivi_Instance`, `Export_VP`, `Instances`) ont un nom en clair. Une page peut nommer son geste : `applyUserActions(actions, { undo: { label } })` (l'option est retirée avant l'envoi à Grist), ou `CoreUndo.offer(message)` pour proposer l'annulation dans le message d'une action.
- **Instances** : `write(ops, { label })` (`js/pages/page-instances.js`) → `createStore.commit(ops, { label })`. Déplacer un point (bouton ou glisser), le mettre en option, le passer sous-point, lier / délier, supprimer : un pas chacun, avec message. Après un Ctrl+Z, la page relit ses tables (`CoreUndo.onApplied`). Les anciennes annulations maison (`undoMove`, `planUndoOps`, `suiteToast`) sont supprimées.
- **Exclus** (`{ undo: false }` ou table non suivie) : la **structure** (créer une table ou une colonne), `Preferences_Widget`, les tables de l'import (`Import_*`), `Publipostage_*`, `Depenses_OPE`, `_grist_*` ; et les écritures qui ont **leur propre annulation** : l'import (brouillon et lots, `page-import-historique.js`), les fusions de doublons et l'historique des suppressions (`DeletionHistory`, table `Historique_Suppressions`), la page OPE (son Ctrl+Z reste local à la page). Une écriture qu'on ne sait pas défaire (action inconnue) pose un **repère** : Ctrl+Z dit « non annulable » et ne remonte pas silencieusement par-dessus.
- **Interrupteur** : `CoreUndo.config.enabled = false` (avant l'ouverture du document, par exemple en tête de `js/core/undo.js`) laisse `docApi` intact : plus d'enveloppe, plus de Ctrl+Z commun (l'import, les doublons et la page OPE gardent le leur). À essayer en premier si un comportement du document est mis en doute. Le module ne lit aucune table `_grist_*` de plus (les libellés viennent de la lecture de `_grist_Tables_column` déjà faite pour les bulles d'aide) et n'écrit aucune structure.
- **Limites** : pas de vrai Grist ici (jeu de tests simulé) ; on suppose que `docApi` est enveloppable (comme `CoreAccess.instrument`), avec repli sans annulation si ce n'est pas le cas ; une cellule modifiée par un collègue pendant que la page était ouverte peut refuser l'annulation (c'est voulu). Une ligne qui en référence une autre (liste d'invités) retrouve sa référence si Grist l'avait vidée à la suppression, pas si elle a été modifiée depuis.

## Page Contrôle de gestion (page cachée Alt+Maj+G, 04/12/2026)

Page dédiée, **lecture seule**, qui repère les écarts entre Projets, `Lignes_OPE` (export UB Invest) et les dépenses. Ouverture : **Alt+Maj+G**, ou le lien « Ouvrir le contrôle de gestion » de l'onglet **Écarts** du
tiroir d'alertes du Dashboard (la bande du Dashboard ramène). Code : `js/pages/control-gestion-logic.js` (règles pures), `js/pages/page-controle-gestion.js`, `css/controle-gestion.css` ; tests `tests/suite-controle-gestion.js`.
Elle lit ce que la page Dashboard a déjà chargé (jeu de données, `Depenses_OPE`, export UB Invest) : aucune table nouvelle, aucun appel réseau.

- **Une unité = un N° OPE** (la première ligne de `Lignes_OPE` par N° ; les lignes sans N° OPE ou en double comptent dans la lecture du total, cas 8). Plusieurs lignes OPE d'un même rang de projet forment une
  unité « multi » comparée ensemble, comme dans l'onglet Écarts. Un projet avec un budget saisi mais sans ligne OPE reliée a sa propre ligne.
- **Financeur** : bascule InnovationS (par défaut) / Idex / Les deux, **la même que les puces du Dashboard** (`Preferences_Widget.Dash_bailleurs`, retenue par personne). Le financeur est celui de la ligne OPE
  (`Lignes_OPE.Bailleur`, vide = InnovationS) ; le tableau de détail « Attribué par financeur » d'une OPE co-financée lit le financeur de chaque ligne de l'export (InnovationS a bien de l'attribué en 2022 chez UB Invest :
  rien n'est supposé « autre financeur » d'après l'année).
- **La chaîne des chiffres** : attribué Projets et attribué OPE (comparables, `Montant_attribue`), puis, **seulement dans l'OPE**, le positionné, l'engagé AE (`Consomme_AE`) et le payé CP (`totalCPConsomme`).
  **Mise à jour 10/12 (R5)** : l'installé n'est plus « retrouvé » par `engagé + disponible AE` ; c'est le « Montant total » de la synthèse d'OPE d'UB Invest (`montantHtOpe`), que le script écrit dans la colonne facultative `Installe`
  de chaque ligne d'`Import_Financements` (la même sur toutes les lignes d'une OPE, vide si les exercices divergent) et que `DashboardLogic.installeSplit` lit tel quel (0 est une valeur ; des valeurs différentes = « divergent »,
  aucune n'est choisie). « Positionné − engagé » = le disponible par construction : jamais présenté comme un écart. (Ancien texte : positionné AE = engagé + disponible AE, retrouvé.)
  **Regroupements (programme, total), recette métier du 14/12** : « comme pour comme ». La pastille « installé » compare l'installé des seules OPE où il est lu (`totals.inst`) au déclaré de ces mêmes OPE (`totals.instBase`) ;
  orange seulement s'il y a un vrai écart sur elles, ✓ seulement si TOUT le déclaré est lu et identique. Les OPE dont l'installé n'est ni lu ni sans divergence (`instUnread`, déclaré `attUnread`) ne sont jamais un écart : elles se disent
  en gris sous le montant installé (« N pas reçus », le survol donne l'arithmétique « Déclaré X = Y sur N OPE (installé reçu) + Z sur M OPE (installé pas reçu) »). Invariant testé : déclaré = déclaré des OPE dont l'installé
  est reçu + déclaré des OPE dont il n'est pas reçu.
  **Vocabulaire (Antoine, 14/12 : « UB Invest fera forcément remonter un total installé, mais le total peut être à zéro »)** : l'écran dit « pas reçu », jamais « non lu » (jargon du widget) : le total existe toujours chez UB Invest,
  il n'est pas arrivé chez nous (script pas relancé, ou case laissée vide par le script quand les lignes d'exercice d'une OPE ne donnent pas le même `montantHtOpe`). Un 0 reste une valeur reçue, affichée 0.
  **Engagé et payé d'une OPE dont rien n'a été reçu** (`unit.consoUnread`) : « pas reçu » à la place du 0, seulement quand l'installé est « pas reçu » ET qu'aucun consommé, payé ni disponible n'est arrivé (`hasConso` faux) ;
  un montant reçu n'est jamais caché (l'installé est aussi vide quand les exercices divergent, alors que le consommé est arrivé), un installé reçu à 0 garde ses 0, un installé divergent aussi.
- **Les huit cas** (REMPLACÉS le 08/12/2026 par six anomalies et un bouton « Anomalies » : voir la dernière section de ce fichier ; un clic sur un compteur filtrait le tableau) : A attribué : 1 Projets ≠ OPE, 2 hors suivi (ligne OPE sans projet, ou projet avec montant sans ligne OPE), 3 années ≠ total ; B consommation (OPE seulement) :
  4 consommé sans attribué, 5 payé > engagé, 6 positionné ≠ attribué, 7 consommé ≠ détail des dépenses (grisé tant que `Depenses_OPE` est vide) ; C lecture du total : 8 la barre « Affiché / hors financeur / sans N° OPE ou en double / total de la table ».
- **Comparer à UB Invest** (04/12/2026, demande d'Antoine : « un champ libre pour rentrer le total attribué par année tel que je le vois sur UB Invest ») : un bouton dans l'en-tête du bloc « Attribué » (aucune ligne ajoutée à la
  page) ouvre une bulle : une ligne par année 2022-2026 avec un champ libre (« 812 500 », « 812 500,32 € », « 1.250.000 » sont lus ; vide = pas de comparaison ; texte incompréhensible = champ marqué, rien d'enregistré), le total OPE
  de l'année, l'écart **UB Invest − OPE**, le total Projets de l'année (2023-2026 : 2022 n'existe pas dans Projets) et l'écart **UB Invest − Projets**, plus un total des seules années saisies. Le bouton résume : « Comparer à UB Invest »,
  « UB Invest : concorde » ou « UB Invest : N années en écart ». Les saisies sont **par financeur** (InnovationS, Idex ; « Les deux » les additionne et ne permet pas de saisir) et **retenues par personne** dans
  `Preferences_Widget.Dash_ub_totaux` (colonne texte créée par le widget, JSON `{"inn":{"2024":400000},"idex":{}}`, écrite par le Dashboard avec ses autres préférences) : rien d'autre n'est écrit dans Grist.
- **Vue « Structure UB Invest »** (04/12/2026, 14:49, Antoine : « récréer la structure d'UB Invest (Programme > Projet > Financements) et la comparer à la version du Dashboard pour voir les projets
  manquants, puis les financements manquants ou en trop ») : un sélecteur **Vue** (Montants | Structure UB Invest) dans le bandeau existant (aucune ligne de plus ; le Financeur n'y est pas affiché). **Le
  script d'export n'a pas besoin d'être modifié** : l'export contient déjà Programme, Projet, Financeur, N° OPE, Ligne budgétaire, Statuts, une ligne par projet × financeur × N° OPE (un projet sans
  financement y figure avec un N° OPE vide). Rien n'est recalculé à part : `StructureCompareLogic` (js/pages/structure-compare-logic.js) rejoue la review de l'import (`ImportWaitingLogic.replay` :
  dernières versions de l'export, regroupement par projet, rapprochement avec Grist, choix du brouillon) et lit le résultat comme un arbre Programme > Projet > Financements (une ligne d'export =
  un financement). « Le Dashboard » = ce que Grist porte pour le dossier retrouvé : le projet et sa famille (`Projet parent` + Type : ses lignes rattachées), leurs lignes OPE (`Lignes_OPE.N_OPE`) et le
  bailleur noté sur chaque ligne OPE. Écarts : **projet** absent du Dashboard (aucun projet de Grist), à confirmer ou à plusieurs candidats (rapprochement non tranché), export illisible ;
  **programme** inconnu de Grist ou différent de celui du projet retrouvé ; **financements manquants** (N° OPE absent de Lignes_OPE, présent mais relié à aucun projet de la famille, porté par un autre
  projet, ou financeur de l'export pas noté dans le bailleur de la ligne OPE) ; **financements en trop** (N° OPE de la famille que l'export ne cite pas, financeur noté que l'export ne cite pas) ; à part,
  en bas de page, les **projets de Grist qui portent une ligne OPE sans dossier d'export** et les **programmes de Grist sans projet dans l'export**. Cinq compteurs filtrent le tableau (union), la recherche lit
  projet, programme, projet de Grist, N° OPE et financeur ; les financements d'un projet absent sont comptés à part (pas comme manquants).
  **Deux côtés alignés (04/12/2026, 15:10, Antoine : « un côté Grist / Dashboard et l'autre côté UB Invest, les volets se déplient en même temps pour garder l'alignement »)** : un seul tableau à sept
  colonnes de largeur fixe (`table-layout:fixed`) : à gauche le **Dashboard (Grist)** (projet et lignes rattachées, attribué), au milieu un glyphe (✓ identique, ≠ écart, ✕ manque dans le Dashboard, + seulement
  dans le Dashboard, ? à confirmer), à droite **UB Invest (export)** (projet, financeur · ligne budgétaire, attribué) puis les écarts. Chaque ligne de programme, de projet et de financement tient dans les
  mêmes colonnes, donc une ligne du Dashboard est en face de celle d'UB Invest qui lui correspond ; un projet = un `<tbody>`. Un clic sur le projet insère d'un seul geste, dans ce `<tbody>`, la bande « ce qui
  diffère » (une phrase par écart, liens) puis une ligne par financement d'UB Invest, avec en face la ligne OPE de Grist (attribué, bailleurs notés, projet qui la porte ; `rowspan` quand une OPE a
  plusieurs financeurs), enfin les N° OPE que Grist porte et que l'export ne cite pas (côté gauche seul, en italique). Un projet absent du Dashboard : gauche vide, financements à droite. Liens : fiche projet, ligne OPE, « Ouvrir dans l'import ». Pas de contrôle de financeur sans la table `Grands_Programmes`. Lecture seule.
  **Où en est le dossier dans l'import (07/12/2026, Antoine : « recroiser avec le dossier d'import et dire si le projet est quelque part dans À régler »)** : chaque dossier porte `imp` = l'état de sa ligne dans la review
  (`ImportWaitingLogic.stateOf` / `causesOf`, mêmes cases rouges et orange que le tableau d'import et les triangles du Dashboard) : **À régler** (au moins une case ouverte), **Mis de côté** (⏱), **Prêt à écrire**, **À jour**, **Écarté**.
  Un triangle sans texte (bulle = les causes, clic = ouvrir l'import sur le dossier) s'ajoute dans la colonne Écarts (la ligne ne grandit pas) ; le détail du projet a un bloc « Dans l'import » (état, ce qu'il reste à faire, causes) ; la ligne
  du programme dit « N à régler dans l'import » même repliée ; une 4e puce « À régler dans l'import » (carte Projets) filtre ; la légende compte « prêts à écrire / à jour ». Les lignes de Grist « à vérifier » (section « Dans Grist, à vérifier » de l'import,
  `table.extras`) comptent aussi : pour le projet et ses lignes rattachées, et dans la colonne « Dans l'import » du tableau « Seulement dans le Dashboard ». Un correctif posé au brouillon règle le point : le triangle disparaît.
  **Programmes repliés par défaut (07/12/2026, Antoine : « les programmes repliés par défaut, et dé/re pliables à la demande »)** : chaque ligne de programme est un bouton (clic, Entrée ou Espace ; chevron, `aria-expanded`) qui déplie ou replie ses projets ;
  la ligne garde son résumé (« 2 projets · 4 écarts ») et le compteur « N projets sur M » ne dépend pas du pli. Pendant un filtre ou une recherche, les programmes qui ont des résultats s'ouvrent d'eux-mêmes (on peut les refermer ; sans
  filtre tout revient replié) ; « Tout déplier » / « Tout replier » (dans l'en-tête du tableau, sans ligne de plus) agit sur les programmes affichés. Les projets ouverts le restent quand on referme puis rouvre leur programme. État de la
  séance seulement (`sPgOpen`, `sPgShut`).
  **Correctifs proposés (04/12/2026, 15:20 puis 15:30, Antoine : « être capable, en cas de défaut, de proposer un correctif… les sous-outils doivent travailler ensemble » ; choix : correctif proposé, posé au
  brouillon)** : dans le détail d'un projet, un bloc « Correctifs proposés » donne, pour chaque écart, le geste de l'import qui le règle : **Automatique** (l'import le règle à « Écrire » : OPE absente créée,
  OPE à relier ou partagée rattachée, financeur noté au bailleur, projet absent créé), **Choix à faire** (projet à confirmer ou à choisir, programme à corriger ou à renommer comme l'export, OPE prise par un
  autre projet « Déplacer ici » / « Garder aux deux », OPE en trop « Retirer de ce projet » / « Elle est bien ici » quand la review de l'import la propose), **À la main** (programme à créer, bailleur en trop,
  ligne illisible). Chaque choix a son bouton : il **pose le choix au brouillon de l'import** (`ImportHistoriquePage.applyChoices` : même pile annulable, Ctrl+Z dans l'import, même brouillon enregistré dans Grist),
  **sans rien écrire dans les données** ; le correctif passe à « Posé au brouillon » (le bandeau compte les posés) et reste à « Écrire » dans l'import. Les choix sont ceux que la review connaît déjà
  (`decisions` mode nouveau / projet confirmé, `edits` clé `projet|c|OPE` = move / keep, `gv|projet|ligne` = remove / keep, cellule `projet|prog`, `rename-programme|id`) : `StructureCompareLogic.applyAct`
  les rejoue sur les Maps du brouillon. Une OPE d'un projet « rattaché ailleurs » (déjà fille d'un autre projet) est la seule à produire « N° OPE déjà utilisé » ; une OPE d'un projet sans parent est « à rattacher ».
  **Le détail d'un dossier (07/12/2026, Antoine : « tout est fouillis » ; guide d'interface `docs/ui-guidelines.md`)** : la bande de détail tient en deux cartes. 1) Un tableau **Écart | Correctif** : chaque écart (une ligne, un constat court) a son
  correctif en face, à droite : pastille de sorte (Automatique / Choix à faire / À la main / Posé au brouillon ; le détail du geste est dans son infobulle) puis les boutons du choix, ou le libellé quand il n'y a rien à cliquer. Une OPE
  en trop que la review ne propose pas est « À la main » (pas un choix). Sans écart : « Aucun écart avec UB Invest ». 2) **Dans l'import** : l'état du dossier dans la review (pastille + ce qu'il reste à faire) et deux boutons : **Modifier la ligne ici**
  et **Ouvrir dans l'import** (`ImportHistoriquePage.openOnDossier` : l'import entier filtré sur ce dossier, « ← Contrôle de gestion » pour revenir, « Tout afficher » pour tout voir ; sans cette fonction, repli sur `DashboardPage.openImportOn`).
  **La ligne d'import dans le détail** : « Modifier la ligne ici » (ouverte d'office sur un dossier à régler quand on le déplie ; une seule à la fois) affiche la vraie ligne du tableau d'import dans la carte : mêmes cellules (orange, rouge, ⏱), même panneau
  d'édition, mêmes annuler / rétablir (Ctrl+Z), même brouillon, et sa barre d'écriture (« Écrire N projets… » : l'écriture reste celle de tout l'import, les projets prêts ; la note de la barre dit ce qu'elle fera de CE dossier). Rien n'est copié :
  `ImportHistoriquePage.embedRow(hôte, clé, {onChange, stillWanted})` déplace `#ih-root` dans le détail (ses écouteurs le suivent) et `releaseEmbed()` le rend à `#view-import-historique` (appelé avant chaque redessin du tableau de comparaison, par `open()` de l'import et
  par `resetState()`). Un choix ou une écriture (`recompute`, `notifyChanged`) rappelle `onChange` : cartes, tableau et bande se recalculent (comparaison mémorisée sur le brouillon, les tables et l'export), la ligne revient à sa place. Les règles CSS du
  tableau de comparaison ne visent que ses propres cellules (`>`), sinon elles écraseraient celles du tableau d'import (`.cg-split > tbody > tr > td`, `.cg-tbl > table > thead > tr > th`…). Dans la carte, le tableau d'import prend des colonnes fixes plus étroites (`.ih-embed`, css/import-historique.css) : à 1100 px la ligne entière tient sans défilement de côté
  (« Lignes OPE · structure » garde ~200 px) ; sous 900 px de large, la grille défile.
- **Retours d'Antoine du 07/12/2026 (points 2, 4, 5, 11), non validés dans un vrai Grist.** *Écrire depuis la ligne d'import* : le retour est toujours dit (ligne « ✓ N projets écrits… Lot X · relu : N sur M à jour » sous la ligne, bouton « Voir le bilan », ou la raison d'un refus ; un tableau lu depuis plus de 10 minutes est relu et, si ce qui sera écrit n'a pas changé, écrit sans refus). Après l'écriture, l'application relit les tables **et** les données d'import du Dashboard (`DashboardPage.reloadImportData`, appelée par `refreshAfterProjectSaved` quand l'événement `project-created` vient de l'import) puis lève `tables-refreshed` : le contrôle se recalcule à ce moment-là, sans délai fixe. Sans cette relecture, avec le stockage local bloqué, le brouillon d'avant (« créer ») restait celui du contrôle et le projet créé (« Frugal Lab ») restait « Absent du Dashboard ». *Programme* : une seule façon de dire un écart, aux trois endroits (ligne du programme, ligne du projet, bande ; `StructureCompareLogic.programmeGapView`) : « Écriture différente » (même programme écrit autrement, y compris à une espace près : « KIC RawMaterials » / « KIC Raw Materials » ; échelle « Nom du programme »), « Programme inconnu » (aucun programme de ce nom, avec le proche cité), « Autre programme » (le projet n'est pas dans le programme de l'export ; échelle « Programme du projet »). Toujours orange. Un seul bouton, **« Renommer en « <nom de l'export> » »**, **appliqué tout de suite** : `ImportHistoriquePage.renameProgrammeNow(id)` n'écrit que `Programmes.Programme` (journal et lot, annulable dans l'import), sans les autres projets prêts ; déjà posé au brouillon (cellule Programme de l'import), le bouton devient « Appliquer le renommage ». Une correspondance retenue (colonne `Noms_UB_Invest`, ou cellule Programme corrigée vers le programme de Grist pour tous les projets du nom) n'est plus un écart. Si la colonne `Programme` de `Programmes` est une formule, le correctif dit « à la main ». *OPE en trop* : deux boutons, « Retirer de ce projet » et « Elle est bien ici » (choix `gv|projet|ligne` du brouillon, annulables ; la ligne OPE n'est pas supprimée) ; « à la main » seulement si la colonne de `Projets` qui la porte est une formule. *Attribué d'un dossier* : seules comptent les lignes de la famille que SON export cite (plus ses OPE en trop) : un parent dont une prolongation vient d'être créée ne se compare plus à la somme de toute la famille. *Tests* : mise en page à 1100 px avec le CSS réel injecté (rien ne déborde ni n'est coupé, tous états de la ligne du programme), cohérence des trois endroits, cycle complet « Écrire → relecture → recalcul » (projet absent, montant, OPE manquantes / en trop, programme, parent), avec un schéma de Grist réaliste (`loadPage(extra, { schema: true })`) : sans schéma connu, l'import n'écrit aucun champ.
- **Retours d'Antoine du 07/12/2026 (suite : points 5, 11, 14), non validés dans un vrai Grist.** *Programmes alignés* : dès que le dossier est retrouvé dans Grist et que son projet est dans un programme de nom différent (« SPARK » export, « SPARK-Bordeaux » Grist : suffixe, préfixe, nom proche, ou correspondance seulement déduite, jamais écrite), l'écart est une « Écriture différente » avec deux boutons écrits tout de suite (lot annulable dans l'import) : « Renommer en « SPARK » » et « Garder « SPARK-Bordeaux » » (la correspondance est retenue dans `Programmes.Noms_UB_Invest`, `ImportHistoriquePage.keepProgrammeNow`). « Programme inconnu » est réservé à un programme que rien n'aligne ; si un même nom d'export est aligné sur plusieurs programmes de Grist, le plus fréquent est celui de l'export, les projets des autres sont « Autre programme ». *Plus de « à la main » quand une action existe* : « Ajouter « X » à la table Programmes » crée la ligne (`createProgrammeNow`, journal + lot, l'annulation la supprime si aucun projet n'y est rangé) ; « Retirer IdEx » retire le bailleur en trop de la ligne OPE (`removeBailleurNow`, valeur d'avant au journal) ; « à la main » ne reste que lorsque le widget ne peut pas écrire (colonne en formule, ligne illisible de l'export), avec la raison. *Projet déjà pris* (`ImportHistoriqueLogic.matchAll`, utilisé par l'import, le rejeu et le contrôle) : le propriétaire d'un projet de Grist est son propre dossier d'export, celui qui porte exactement son nom ; à défaut, l'unique dossier qui le retrouve par un N° OPE. Tout autre dossier de nom différent qui le retrouve (N° de décision partagé, nom proche, ou même une OPE rangée dans le mauvais projet) passe à « à confirmer » : « Déjà pris par « X » », avec « Créer le projet » ou « C'est … » (le projet pris en dernier choix) ; rien n'est refusé, un choix de la personne l'emporte. *Tests* : la mise en page à 1100 px se rejoue avec une police large (celle de repli de la CI) ; le harnais accepte les `describe` imbriqués et le lanceur échoue si un fichier de test lève à l'enregistrement.
- Pas dans cette version : export, écriture directe de corrections hors review (les liens ouvrent la ligne OPE, la fiche projet ou l'import).

## Import financier (page cachée Alt+Maj+I, 18/11/2026 ; OPE multiples 24/11/2026)

Outil qui relie les lignes de l'export UB Invest (une ligne par N° OPE × financeur × ligne budgétaire, feuille `Reporting`, 24 colonnes) aux
projets et aux lignes OPE de Grist. Code : `js/pages/import-historique-logic.js` (règles pures), `page-import-historique.js` (page),
`css/import-historique.css`, tests `tests/suite-import-historique*.js`. Tables créées par le widget à l'ouverture (`ensureTable` /
`ensureColumns`, jamais rien de converti) : `Import_Financements` (arrivée des lignes, 24 colonnes + `Cle_ligne`, `Exporte_le`, `Lot`, `Lignes_du_lot`),
`Import_Journal` (chaque écriture, avant / après : un lot s'annule) et `Import_Lots` (un envoi = un lot, contrat dans
`imports/import-lots-contrat.md` du dossier du projet).

**Plusieurs OPE par projet (24/11/2026).** Un projet porte jusqu'à quatre rangs OPE : `Projets.Ligne_OPE` (OPE 1) puis `Ligne_OPE_2`, `_3`, `_4`
(listes de lignes de `Lignes_OPE`, colonnes créées par le widget, voir « Plusieurs OPE par projet »). L'import :
- lit les quatre rangs pour retrouver un projet par un N° OPE (un N° OPE rangé en OPE 2 ne recrée pas le projet en doublon) ;
- range chaque N° OPE du projet de l'export dans un rang : celui où Grist l'a déjà (jamais déplacé), sinon le premier rang libre, dans l'ordre
  `RANK_MODES` : `date` (**par défaut depuis le 30/11/2026** : la plus ancienne d'abord, par date de début puis N° OPE ; **un rang ne signifie rien**, ni le financeur ni autre chose ne fait « l'OPE 1 » : Antoine, « OPE 1, 2 etc. ce ne sont pas des types d'OPE »), `innovations` (les OPE financées par InnovationS d'abord ; plus utilisé par la page), ou `single`
  (tout dans l'OPE 1, comme avant) ; au-delà de quatre, le surplus rejoint la liste du rang 4 ;
- ajoute à la liste d'un rang sans jamais retirer ni écraser ce qui y est ; le tableau de contrôle affiche « OPE n » devant chaque ligne OPE
  d'un projet à plusieurs lignes ;
- crée les colonnes des rangs 2 à 4 juste avant d'écrire (`plan.neededRank`, `CoreOpes.missingColumns`) ; si leur création échoue, rien n'est écrit ;
- annule un lot en tenant compte des quatre rangs (une ligne OPE qu'un autre projet range encore n'est jamais supprimée).

**Import UB Invest : envois du script et montants (24/11/2026).** La page Import (Alt+Maj+I) a deux onglets dans son bandeau : **UB Invest** (totaux par OPE, liés aux projets : tout ce qui suit) et **BO** (détail par OPE, voir plus bas, à reprendre plus tard). Le script (dépôt `script-export-ubinvest`, `src/envoyer_grist.py` ou `synchroniser.py`)
renvoie TOUTES les lignes à chaque fois par un formulaire public, avec le même `Lot` (date et heure UTC, `2026-11-24T14:05:30Z`) et `Lignes du lot`
(leur nombre, colonne `Lignes_du_lot` de `Import_Financements`). Code : `js/pages/import-lots-logic.js` (règles pures), `import-form.js`, la page.
- **Nouvel envoi** : à l'ouverture, une ligne `Import_Lots` (`Macro`, `Script`, `A valider`) est créée par valeur de `Lot` inconnue ; l'envoi
  d'essai (`essai…`) est ignoré ; un envoi dont `Lignes du lot` dépasse les lignes reçues est signalé « incomplet » et ne compte pas tant que le
  script ne l'a pas renvoyé en entier. Rien n'est écrit ailleurs.
- **Ce qui compte pour le tableau** (`ImportLotsLogic.activeRows`) : les lignes des envois ni refusés, ni annulés, ni incomplets (un envoi validé
  reste compté). Une ligne disparue du dernier envoi garde sa version d'avant (comptée, signalée « disparue »). Boîte « Envois reçus » : liste
  des envois du plus récent au plus ancien, écarts de chacun avec le dernier envoi validé (nouvelles, modifiées, disparues, inchangées), boutons
  « Refuser » / « Rétablir » (seul `Import_Lots` change).
- **Montants** (`ImportHistoriqueLogic.AMOUNT_COLUMNS`, option `withAmounts` du contexte) : « Écrire » écrit aussi, sur `Lignes_OPE`, les montants de
  l'export UB Invest. Colonnes **simples** (aucune formule) : le `Consommé CP` va dans `totalCPConsomme`, colonne **déjà là** (Antoine, 24/11 : « total
  CP consommé ne peut venir que de l'import UB Invest ») ; le widget crée seulement celles qui manquent (`plan.neededAmounts`) : `Montant_attribue`,
  `Attribue_2022` à `Attribue_2026`, `Consomme_AE`, `Disponible_AE`, `Disponible_CP`, **`Date_fin_OPE`** (« Date de fin de l'OPE », 01/12/2026, décision d'Antoine via le fil Dashboard : la « Date fin » de l'export, la plus tardive des lignes de
  financement du N° OPE ; une fin absente n'efface rien ; **depuis le 07/12/2026, `Date_ouverture_OPE` (la plus ancienne « Date début » de l'export) est écrite avec elle** ; le début du Dashboard vient toujours de l'instance rattachée ; le premier import après cette version écrit la fin de
  chaque OPE : tous les projets passent une fois en « Modifications ») et `Date_maj_conso` (« Données UB Invest au », date de
  l'envoi). **Rien d'autre** : ni Financeur, ni Ligne budgétaire (= CRB / SO / sous-SO, clé commune avec le BO : à contrôler avec l'import BO), ni
  début d'OPE, ni identifiant d'envoi (déjà au journal). Un N° OPE = une ligne `Lignes_OPE` : l'attribué s'additionne d'une ligne de financement à
  l'autre ; le consommé et le disponible valent pour tout le N° OPE (version la plus récente, jamais additionnés ; un désaccord entre lignes est
  signalé). Seul ce qui change est écrit (avant / après au journal, donc annulable) ; deux envois identiques n'écrivent rien. La boîte « Montants à
  écrire » liste, par N° OPE, chaque valeur d'avant et d'après.
- **Brouillon de tri** (24/11/2026, demande d'Antoine : trier 94 projets en plusieurs séances) : les choix et corrections faits dans le tableau
  (décision de rapprochement, valeur prise ou corrigée, « garder Grist ») sont **enregistrés automatiquement tant que « Écrire » n'a pas été
  cliqué**. Une seule ligne de la table `Import_Brouillon` (`Contenu` JSON, `Nb_choix`, `Modifie_le`, créée par le widget), mise à jour 0,6 s après le
  dernier changement, plus une copie dans le `localStorage` du navigateur écrite aussitôt (un rechargement lancé juste après un clic peut couper
  l'écriture dans Grist : à l'ouverture, la copie la plus récente des deux fait foi). Au chargement d'une séance neuve, le brouillon est repris et
  signalé par un bandeau ; la ligne de résumé affiche « N choix enregistrés automatiquement » et « Repartir de zéro » (avec confirmation). Le
  brouillon ne touche ni `Projets` ni `Lignes_OPE` ; après « Écrire », il suit la mémoire (les choix « nouveau projet » écrits sont oubliés). La case
  « J'ai relu le tableau » n'est jamais gardée : il faut la recocher. Code : section « Brouillon de tri » de `js/pages/page-import-historique.js`.
- **OPE partagée par plusieurs projets (OPE RH)** (26/11/2026, Antoine : une OPE RH sert à de nombreux projets « ingénierie » pendant tout le programme,
  avec beaucoup de réattributions, sans prolongation) : la clé d'une ligne de l'export est maintenant **N° OPE + projet + financeur + ligne budgétaire**
  (avant, sans le projet, trois projets sur la même OPE ne laissaient qu'une ligne : la dernière lue, les autres projets perdus et l'attribué de
  l'OPE faux). Le contrôle « un N° OPE = un seul projet » n'écarte plus personne : c'est une information. Une OPE est **partagée** quand l'export la
  donne à plusieurs projets, ou quand `Lignes_OPE.Type_ligne_OPE` vaut `RH` dans Grist. Une OPE partagée : (1) ne sert **pas** à retrouver le projet
  (sinon le 2e projet serait fusionné dans le 1er) : le projet se retrouve par le N° décision puis par le nom ; (2) n'est jamais « déjà sur un autre
  projet » : elle est rattachée à chaque projet sans clic ; (3) porte les montants de **l'OPE entière** (attribué = somme des lignes de tous les
  projets ; consommé et disponible non additionnés) et n'est créée qu'une fois. Pastille « partagée » dans la colonne des lignes OPE. Limite : un
  projet renommé sur UB Invest entre deux envois compte comme une autre ligne (le nom fait partie de la clé) ; deux noms de projets très proches
  (« ingenierie_a », « ingenierie_b ») font proposer « nom proche » à confirmer. Décision d'Antoine attendue (carte du 26/11).
- **File d'attente de l'import** (26/11/2026, demande d'Antoine : « supprimer la file d'attente, tout d'un coup ou un projet à la fois ») : la file =
  ce qui est reçu mais pas encore écrit (lignes des envois `A valider`). **Vider la file d'attente** (lien de la ligne de résumé, avec confirmation) refuse
  tous les envois à valider (`Import_Lots.Statut = Refuse`, motif « File d'attente vidée ») et oublie les choix de tri des projets concernés.
  **Retirer de la file** un projet (option de la cellule de statut, avec confirmation) pose l'horodatage du retrait dans `Import_Financements.Retire_de_la_file`
  sur ses lignes reçues des envois à valider ; ces lignes ne comptent plus, l'envoi ne devient pas « incomplet » (le décompte annoncé par le script reste
  celui des lignes reçues) et le lien « Les remettre » les rétablit. **Rien n'est supprimé** (le journal garde tout, « Rétablir » remet un envoi refusé) ;
  le prochain envoi du script, qui renvoie toutes les lignes, remet un projet retiré. Les envois déjà validés ne font jamais partie de la file.
  La colonne `Retire_de_la_file` est créée par le widget et n'est pas un champ du formulaire du script. **« Vider la file d'attente »** se trouve dans le menu **⋯ Outils**
  (30/11/2026) et dans le volet « Envois » (qui ouvre le menu sur la confirmation) ; il n'apparaît que s'il reste des envois « À valider ».
  **Chargement antérieur aux lots** : les lignes d'avant les lots forment un lot « Reprise unique » qui n'est marqué **Valide** que si le
  journal a écrit la moitié au moins de leurs projets (avant le 30/11, une seule écriture, par exemple le test d'un fichier d'une ligne, suffisait : les 257
  lignes chargées le 24/11 sont restées « Validé » sans être écrites, hors de portée de la file). À l'ouverture, un tel lot marqué Valide sans jamais avoir
  été validé par « Écrire » (ni `Lot_journal`, ni `Valide_le`) et presque pas écrit repasse à valider (`planLegacyRepair`) ; un lot réellement écrit n'est pas
  touché. La note d'un lot qui n'est pas un envoi incomplet est conservée à la mise à jour du nombre de lignes. **Confirmations** (30/11/2026, Antoine : deux liens de même couleur séparés par un espace, « pas clair ») : toute confirmation de la page (vider la file, retirer un projet, repartir de zéro, annuler un lot) affiche deux vrais boutons, **« Oui… » en rouge plein** (retire ou défait) et **« Garder » en vert**, à distance l'un de l'autre (`dangerBtn`, `keepBtn`, `confirmBtns`, classes `.ih-cbtn`). **N° de ligne** : chaque projet du tableau
  affiche `#N` sous son statut, sa place dans la liste complète (ordre alphabétique des projets), la même quel que soit le filtre ; la recherche « #12 »
  retrouve la ligne 12.
- **Page Import allégée** (30/11/2026, maquette validée par Antoine ; **le tableau lui-même est inchangé** : 8 colonnes, colonnes figées, cellules colorées,
  lignes OPE). Une seule barre : onglets UB Invest | BO, filtres (`Tous`, `À régler`, `Modifications`, `Ajouts`, `Inchangés`, `Écartés` ; un filtre à 0 est
  masqué tant qu'il n'est pas choisi), recherche et **⋯ Outils** (Charger un autre fichier, Vider la file d'attente / Remettre les projets retirés,
  brouillon « Repartir de zéro », Masquer/Afficher les réattributions, Formulaire du script). Sous la barre, **un bandeau d'une ligne** : puces **Envois,
  Montants, Contrôles, Totaux, Couleurs** (point vert = tout va bien, orange = à relire, rouge = écart, gris = sans objet) et le compteur « N lignes · N projets · N N° OPE »
  (la phrase complète est dans l'infobulle). Une puce ouvre son contenu dans un **volet** (`.ih-vol`, carte flottante à droite de la hauteur de son contenu, en-tête titre + ✕, texte qui passe à la ligne, chemins et N° OPE qui se coupent au lieu de déborder ; un seul à la fois ; ✕, Échap ou un clic ailleurs le ferme). Ne pas nommer une classe `ih-pill` : elle appartient aux pastilles de statut du tableau (`white-space:nowrap`, gras) et coupait le texte des volets (30/11) : rien ne
  pousse le tableau vers le bas, et plus aucun volet ne s'ouvre d'office. Le message « Créé dans Grist » est un **bandeau flottant** qui disparaît seul après 15 s
  (ou d'un clic sur ✕). **Pied de page** (tout en **projets**, chacun compté une seule fois) : « **N projets** : R à régler · K à écrire · J déjà à jour · E écartés » (un segment à 0 est omis ; « rien à régler » à la place de R quand tout est réglé) + « Prochaine ↓ » à gauche ; à droite, la note et **« Écrire K projets… »**, qui ouvre une
  **fenêtre de confirmation** (« Prêt à écrire : K projets, soit A actions dans Grist », détail, case « J'ai relu le tableau », puis « Écrire A actions dans Grist » : le nombre d'**actions**, les écritures dans Grist, n'apparaît que là). Les puces de filtre suivent la même partition (Tous = À régler + Ajouts + Modifications + Inchangés + Écartés ; un projet à régler n'est que dans « À régler », même s'il est à créer) ; `buildTable` expose `projects`, `todo`, `okAdd`, `okMod`, `okSame`, `skip`, `ready`. Le résumé à droite du bandeau ne compte que les lignes d'export et les N° OPE ; Retour, Échap ou un clic sur le fond la
  ferment sans rien écrire. Les lots écrits et l'import BO restent des volets dans la page.
- **Annuler / rétablir dans le tableau d'import** (30/11/2026, demande urgente d'Antoine : un mauvais clic l'avait obligé à tout vider). Chaque correction
  ou choix de tri (valeur d'une cellule, nature d'une décision, statut, « autre projet », OPE déjà reliée, « appliquer aux autres » = une seule étape) est
  une étape de `state.hist` (100 au plus ; copie de `state.edits` et `state.decisions` avant le changement, `recordChoices`). **Ctrl+Z** annule, **Ctrl+Y** ou
  **Ctrl+Maj+Z** rétablit (Cmd sur Mac) ; deux boutons ↶ ↷ à côté de « Prochaine » font de même (infobulle : ce qui sera annulé). Un message de 4,5 s à la
  place de la note du pied de page dit ce qui a été annulé (« Rien à annuler » sinon). Un champ de texte (recherche, éditeur de cellule ouvert) garde son
  propre Ctrl+Z ; pas pendant l'écriture ni la fenêtre de confirmation. **« Repartir de zéro »**, **« Vider la file d'attente »** et **« Retirer de la
  file »** (qui oublient des choix de tri) sont des étapes : Ctrl+Z rend les choix (le brouillon de Grist est réécrit). Annuler n'écrit rien dans
  `Projets` ni `Lignes_OPE` (seuls les choix de tri bougent). La pile n'est gardée que le temps de la séance (rechargement : le brouillon revient, pas
  la pile) et se vide après « Écrire ». Correctif lié : oublier des choix met aussitôt le brouillon à jour (sinon le rechargement qui suit le relisait et
  les ressuscitait).
- **Annuler un lot ou un chargement : la fenêtre dit toujours quoi faire** (30/11/2026, Antoine : « Confirmer l'annulation » restait grisé sans un mot sur un lot dont
  le projet de test avait été supprimé à la main). `undoMode(plan, kind)` donne : **undo** (des actions sont prévues : « N actions seront défaites »,
  bouton « Confirmer l'annulation »), **close** (rien à défaire parce que toutes les lignes écrites n'existent plus, ou que le fichier n'a plus de lignes
  dans `Import_Financements` : « Il n'y a plus rien à défaire », bouton **« Clore le lot »** / **« Clore le chargement »** qui marque les lignes du journal
  `Annule` et le lot `Annule` dans `Import_Lots`, sans toucher à `Projets` ni `Lignes_OPE`), **blocked** (des lignes existent mais ont changé depuis ou
  servent à un autre projet : « Rien ne peut être défait automatiquement », une phrase par raison, la suite à faire, bouton « Fermer » seul ; une seule
  ligne modifiée empêche la clôture) ou **empty**. Chaque lot et chaque chargement de ce volet portent **date et heure** (Europe/Paris, tirées de
  `Horodatage` ou, à défaut, de l'identifiant `LOT-AAAAMMJJTHHMMSS` en UTC), l'identifiant restant en petit à côté.
- **Statut du projet proposé = l'option réelle de la colonne Choice** (30/11/2026, Antoine : la case affichait « Absent de la liste de choix » alors que la valeur
  est fabriquée par l'import). `proposeStatus(dateFin, now, choices)` cherche d'abord le libellé exact (`STATUS_CLOSED` « Suposé cloturé sans information sur ... »
  ou `en cours`), puis l'option **de même sens** dans `Projets.Statut_operationnel_projet` (accents, casse, ponctuation et numéro devant ignorés : « Supposé
  clôturé, sans information », « 6) Suposé cloturé… », « 2) En cours »), et écrit CELLE-LÀ. Aucune option de ce sens : la valeur est proposée quand même, **ce n'est
  pas une anomalie** (`cell.willAdd`, info-bulle), le plan la liste dans `plan.neededChoices`, la fenêtre « Écrire dans Grist » le dit, et `write()` appelle
  `CoreGrist.ensureChoices` **avant** l'écriture (ajout en fin de liste, couleurs et autres options conservées, comme la modale projet). Si Grist refuse
  (droits), l'écriture a lieu quand même et le bandeau dit d'ajouter le statut à la main. Une valeur choisie à la main hors de la liste reste refusée.
- **Ligne « À confirmer » : la case Statut dit quoi faire** (30/11/2026, Antoine : « quelle est la problématique d'une ligne qui affiche ça ? »). La première
  colonne (Statut) dit comment la ligne de l'export est reliée à Grist ; « À confirmer » = le widget ne sait pas QUEL projet de Grist c'est. Le texte nomme
  maintenant les projets en cause (« N° décision cité par 2 projets : « Projet Epsilon » (nom le plus proche) · « Autre sujet ». Clique pour choisir. »), l'info-bulle
  redonne le N° décision et les trois issues (choisir un projet, créer un nouveau projet, écarter la ligne). Quand plusieurs projets citent le même N° décision, ils
  sont rangés par ressemblance de nom (`nameScore`, partagé avec l'échelon « nom ») et le premier est signalé `best` s'il se détache d'au moins 0,15 ; **rien
  n'est choisi à la place de l'utilisateur**. La liste déroulante montre le nom du projet puis son acronyme.
- **Panneau d'édition d'une case** (30/11/2026, Antoine : « quand on travaille sur une case il faudrait que ça s'agrandisse, et ça s'applique dès qu'on sélectionne
  un élément du dropdown… il faudrait que ce soit à valider après un clic »). Cliquer une case du tableau (y compris Statut et les lignes OPE) n'ouvre plus un menu
  dans la cellule mais un **panneau** (`#ih-edit`, `position:fixed`, sous la case, au-dessus s'il n'y a pas la place, hors du tableau : la ligne ne grandit plus) :
  titre, ce que dit Grist et l'export, le problème en rouge, une **liste ouverte** (`<select size>`) ou un champ de saisie / de date, « Appliquer aussi aux N autres »,
  puis **Valider / Annuler**. **Rien n'est appliqué avant Valider** (Entrée, ou double-clic sur une valeur) ; Échap, Annuler, ✕ ou un clic ailleurs abandonnent,
  ouvrir une autre case aussi. Le choix en cours est gardé dans `state.editDraft` (rendu intermédiaire) ; « Autre projet… » ne montre la liste de tous les projets
  qu'une fois retenu, et Valider reste grisé jusqu'à ce qu'un projet soit choisi. Un choix validé reste une étape de l'historique (Ctrl+Z). Les listes de nature des
  décisions (`data-ih-type="kind"`), qui ne sont pas des cases à ouvrir, restent immédiates. Tests : `okEdit()` / `fixCell()` dans `suite-import-historique.js`.
- **Programme inconnu : suggestion en haut, ou renommer le programme de Grist comme UB Invest** (30/11/2026, demande d'Antoine). Quand la valeur d'une case est inconnue
  de Grist mais qu'un libellé proche existe (`matchLabel`, ≥ 0,75), le panneau d'édition met la **suggestion en tête de liste** (groupe « Suggestion », rien de présélectionné),
  puis, pour un programme, **« Renommer « X » en « Y », comme UB Invest »** (`__rename:<id>`), puis tous les autres. Choisir le renommage + Valider range un choix
  `rename-programme|<id>` → nom de l'export dans `state.edits` (annulable, dans le brouillon) : le tableau voit aussitôt le programme sous son nouveau nom (`applyRenames` :
  toutes les cellules qui disent pareil deviennent valides, sans « appliquer aux autres » ; celles qui disent encore l'ancien nom deviennent inconnues), et `planFromTable`
  ajoute en tête de `phase1` une modification de **`Programmes.Programme`** avec l'ancien nom en `before` (`counts.programmesRenommes`, rappelée dans la fenêtre « Écrire dans
  Grist »). Rien n'est écrit avant « Écrire » ; le journal (`Table_modifiee = Programmes`) permet d'annuler le lot (`state.tables.Programmes` est lu pour `planUndo`, qui
  refuse si le nom a changé depuis). Pas proposé si la colonne `Programmes.Programme` est une formule (`ctx.canRename`). **Noms de programmes en dur : aucun** dans le code (le libellé ne
  sert qu'à l'affichage ; les liens passent par l'identifiant) ; seuls les filtres Programme enregistrés par utilisateur gardent des libellés (un ancien nom n'y correspond plus : à
  re-choisir), et d'éventuelles formules ou filtres écrits côté Grist qui testeraient le texte du programme.
  **Suggestion plus large + liste fermée** (30/11/2026, Antoine : « trop long d'avoir la dropdown déjà ouverte, pas d'option pour harmoniser, et la suggestion n'est pas en haut »,
  exemple « Nouveaux espaces d'apprentissage (NEA) » dans Grist / « … (ex Salles de créativité) » dans l'export) : pour un programme, `matchLabel(…, rawsOf)` propose aussi un libellé de Grist
  qui ne diffère que par sa **parenthèse** ou dont l'un est le **début** de l'autre (au moins deux mots ; `looseLabelScore`, 0,9 et 0,8) ; les structures gardent l'ancienne règle.
  Les longues listes du panneau (programmes, structures, statuts) sont une **liste fermée** (une ligne, invite grisée « Choisir dans la liste (N)… », Valider indisponible tant que rien
  n'est choisi) ; la suggestion et le renommage sont en plus de **grands boutons** (`data-ih-quick`) AU-DESSUS de la liste : cliquer l'un choisit la valeur dans la liste (rien n'est
  appliqué avant Valider ; double-clic = Valider).
- **Description du projet et commentaire de la partie finance d'UB Invest** (30/11/2026, Antoine : « l'export UB Invest récupère la description et les commentaires sur la partie finance des projets, j'en ai besoin aussi : que le script puisse les envoyer dans le formulaire, que tu les stockes, que tu me les affiches en info-bulle au clic dans la review, et à stocker proprement dans la table Projets »).
  *Script* (dépôt `script-export-ubinvest`, colonnes déjà exportées) : « Description du projet » (même valeur sur chaque ligne d'un projet) et « Commentaire financement » (propre à chaque OPE et financeur) ; l'envoi associe les colonnes aux champs du formulaire par libellé : rien à changer, il faut seulement `git pull origin main` puis relancer `synchroniser.bat` (tests ajoutés côté script).
  *Widget* : `OPTIONAL_FIELDS` gagne `Description_du_projet` et `Commentaire_financement` (colonnes **facultatives** de `Import_Financements` ET champs du formulaire existant créés par le widget, comme « Détail des décisions » ; un export sans elles fonctionne comme avant). `groupProjects` : `entry.description` (la plus fréquente) ; `ope.comment` (texte de chaque ligne de l'OPE sans doublon, précédé du financeur quand deux financeurs disent des choses différentes) ; `entry.comment` (celui de l'OPE s'il n'y en a qu'une, sinon un bloc `N° OPE : texte` par OPE commentée).
  *Stockage* : deux colonnes NEUVES de **Projets**, créées par le widget juste avant d'écrire (`ensureTextColumns`, texte simple, avec une description pour la bulle d'aide) : `Description_UB_Invest` et `Commentaire_financement_UB_Invest`. `Description_rapide_projet` (utilisée dans les notifications) et `Commentaire_ligne_OPE` (saisi dans la modale et la page Installation) sont des textes écrits par l'équipe : **jamais touchés**. Le texte part avec le projet (`row.texts`, `textFields`, `plan.neededTexts`, `counts.textesEcrits`, `ctx.withTexts`) : un projet créé le reçoit ; un projet existant le reçoit quand l'export diffère de Projets (espaces ignorés), l'ancienne valeur est gardée dans le journal (annulable) ; une valeur absente de l'export n'efface jamais Projets ; un projet dont SEUL le texte change reste « Inchangé » dans le tableau (comme les montants) et n'est pas compté « complété ». La fenêtre « Écrire » et le message de fin le disent.
  *Affichage* : un **ⓘ** en haut à droite de la cellule du projet (seulement quand l'export a un texte ; la hauteur de ligne ne change pas) ouvre une bulle (`#ih-bubble`, classes `ih-bubble*` : `ih-info` existait déjà) avec la description, le commentaire par OPE et l'état (« À écrire dans Projets », « Remplacera dans Projets : … », « Déjà dans Projets, identique ») ; Échap, ✕, un second clic ou un clic ailleurs la ferment ; cliquer une cellule la remplace par le panneau d'édition. Ne pas donner `position:relative` à la cellule du projet (elle est `sticky`).
- **Projets sans différence : plus proposés d'office** (30/11/2026, Antoine : « quand j'aurai validé un import T, si je relance le script les projets vont tous revenir ; tu seras capable de ne pas me reproposer ceux qui n'ont pas eu de modif ? »). Un nouvel envoi du script ramène tous les projets (tout l'export). Ceux dont rien ne diffère de Grist (`row.state === 'same'`, sans anomalie) ne sont plus dans la liste par défaut : la première puce, **« À voir »** (au lieu de « Tous » dès qu'il y a au moins un projet inchangé ; infobulle « sauf les N déjà à jour »), compte `projets − okSame` ; la puce **« Inchangés N »** les montre ; la **recherche** les retrouve toujours (elle ignore ce masquage) ; s'il ne reste rien, le tableau dit « ✓ Tout est à jour » avec un lien « Voir les inchangés ». Sans projet inchangé (première reprise), la puce reste « Tous » et tout s'affiche comme avant. Le pied de page garde le total (« N projets : … · M déjà à jour »). Attention : un projet « Inchangé » peut encore recevoir en silence un montant (volet « Montants ») ou un texte UB Invest ; il est alors écrit sans apparaître dans « À voir ».
- **N° de décision partagé par plusieurs projets : normal, plus « À confirmer »** (30/11/2026, Antoine : « il est normal qu'un numéro de décision puisse porter sur plusieurs projets, ce n'est pas un souci », capture « Quel projet de Grist ? » : `20260921_2` cité par « 24h de l'innovation mars 2027 » et « Semaine de l'innovation 2026 »). Au 2ᵉ barreau du rapprochement (`matchEntry`, `js/pages/import-historique-logic.js`), quand le N° de décision de l'export est cité par plusieurs projets de Grist, on **départage par le nom** (`nameScore`, le même calcul que le 3ᵉ barreau) : si le plus proche atteint 60 % et devance le suivant d'au moins 15 points, la ligne est rapprochée d'office (`status: 'sure'`, `byName: true`, raison « N° décision … partagé par N projets : celui-ci par son nom (X %) », statut « trouvé par N° décision et nom »), sans case rouge. Seulement si le nom ne départage pas (aucun ne ressemble, ou deux aussi proches) reste l'état « À confirmer » (`conflict`, projets en cause nommés). Un N° de décision cité par un seul projet reste un rapprochement sûr comme avant. Tests : `tests/suite-import-historique.js` (« un N° décision partagé… », cas d'Antoine + cas indécidables).
- **« À confirmer » avec une piste : corriger une case confirme la piste** (30/11/2026, Antoine, ligne #49 « Poste Animateur de communautés digitales » : « la même erreur sort à la fois dans la colonne avec l'ID et dans la colonne projet ; quand je corrige, ça reste rouge à gauche »). Un projet « À confirmer » parce que son nom est proche (rapprochement `maybe`, une piste) est comparé à ce projet de Grist : ses cases Projet, programme, structure… sont corrigeables. Valider l'une d'elles vaut désormais accord sur la piste (`confirmLeadByEdit` dans `js/pages/page-import-historique.js` : une décision `{ mode: 'project', projectId, confirmed: true }`, annulable avec Ctrl+Z en même temps que la case) : le Statut passe au vert sans second clic. Sans piste (plusieurs projets en conflit), rien n'est deviné. Tests : « À confirmer avec une piste : corriger la case Projet confirme la piste… » et « sans piste… ».
- **Type de la ligne (`Projets.Type_projet`) : des lignes de même nom ne sont pas des doublons** (30/11/2026, Antoine : « un projet pourra avoir plusieurs lignes, avec le même nom, lors d'une réattribution ou d'une prolongation ; il faudra prendre en compte la case type partout » ; « si même nom et un doute, il peut me l'indiquer et me proposer d'indiquer si prolongation / réattribution »). Valeurs du Choice : `Projet` (ligne initiale), `Ingenierie_creation`, `Ingenierie_renouvellement`, `reattribution`, `prolongation`, `myphd+` (lues dans Grist par `CoreGrist.columnChoices`, à défaut ces valeurs). Dans l'import (`js/pages/import-historique-logic.js` : `typeTag`, `isDerivedType`, `typeOptionLabel`) : 1) **rapprochement** : à égalité de nom (rang 2 ou 3), la **ligne initiale** est proposée (`maybe`, `byType`, à confirmer) et une prolongation / réattribution ne passe jamais devant ; s'il n'y a pas UNE seule ligne initiale (deux « Projet », ou que des lignes dérivées), rien n'est deviné (`conflict`) ; 2) **affichage** : le type suit le nom dans les options du panneau « Quel projet de Grist ? », dans la liste « Autre projet », dans les messages « À confirmer » et à côté du nom du projet dans le tableau (étiquette `ih-typetag`, vide pour un « Projet » ordinaire) ; 3) **choix** : quand Grist a déjà une ligne à ce nom (`row.sameName`), le panneau du Statut dit « Grist a déjà des lignes à ce nom » et propose le type de cette ligne (liste = valeurs du Choice) ; le choix (`edits` `<projet>|type`) est écrit dans `Projets.Type_projet` à « Écrire » : projet créé avec son type, ou ligne liée mise à jour (ancienne valeur gardée pour l'annulation du lot). Autres écrans du widget concernés (non traités ici) : voir la réponse faite à Antoine.
- **Type de la ligne partout dans le widget** (30/11/2026, Antoine : « il faudra bien prendre en compte la case type partout dans le widget et dans les recherches » ; « si même nom et un doute, il peut me l'indiquer et me proposer d'indiquer si prolongation / réattribution »). Module commun `js/core/project-type.js` (`CoreProjectType`, mêmes libellés que l'import, un test vérifie qu'ils ne divergent pas) : `describe(ligne, pool)` → étiquette, `html()` (petite étiquette `.type-tag`, sur la ligne du nom : aucune hauteur de plus), `withType(nom, ligne)` (« INNOVX · Prolongation », pour les messages et les noms accessibles), `matches()` / `searchText()` (la recherche trouve aussi par le type, ou « INNOVX prolongation »), `compare()` / `sortRank()` (à nom égal, la ligne initiale avant ses prolongations). Règle d'étiquette : un type autre que « Projet » s'affiche toujours (Prolongation, Réattribution, Ingénierie création…) ; une ligne « Projet » (ou sans type) qui partage son **acronyme ou son titre** (sans casse ni accents) avec d'autres lignes est « Initiale » si aucune autre n'est de type « Projet », sinon **« À qualifier »** (même nom, même type : on ne sait pas laquelle est la prolongation — c'est le « doute » signalé) ; sans homonyme, rien. Écrans : Kanban (carte + recherche), Administratif (cartes Notifications et Conventions, recherche, messages « INNOVX · Prolongation → étape »), Installation des fonds (cartes, sélecteur d'étape, recherche), To Do (tâches), Dashboard (étiquette dans la ligne ; en mode « À plat » le badge de rôle porte le type : « prolongation » et non plus « réattribution » pour une ligne de type Prolongation ; en mode regroupé « + 1 prolongation », la ligne dépliée s'appelle « Prolongation » ; recherche ; tri), Instances (étiquettes de l'ordre du jour, menu « Relier un projet » filtrable par type, relecture, récap, messages), Rédaction (fil d'ariane), Annuaire (projets d'une personne). **Modale projet** : sous « Type de projet », une note n'apparaît que s'il y a un homonyme (aucune place prise sinon) ; elle liste les lignes existantes et, pour une ligne de type « Projet », propose « C'est une prolongation » / « C'est une réattribution » (règle le type, rien n'est bloqué ni enregistré avant « Enregistrer »). Aucun écran ne fusionne deux lignes de même nom : tout passe par l'identifiant de ligne. Les classes de Instances sont préfixées `in-` au rendu : règles `.in-type-tag` jumelles dans `style.css`. Tests : `tests/suite-type-projet-partout.js`. **Pas fait (idée du 27/11, en attente du nettoyage du document)** : demander le projet parent (`Projet_Parent_le_cas_echeant_`) dans la modale projet quand on choisit Prolongation / Réattribution ; l'audit Grist (`audit-grist`) ne regarde que les doublons de tables et de colonnes, pas de lignes de projets.
- **« Ce n'est pas le même projet »** (30/11/2026, Antoine, projet « Chargés de projets - formation des personnels… » rapproché à tort de « formation des personnels à l'innovation 2027 » : « je veux ajouter comme dit dans l'export sans toucher au projet existant »). Le panneau de la case **Projet** (écart de nom) ne propose plus seulement « Garder Grist » / « Prendre l'export » mais aussi « Ce n'est pas le même projet : créer un nouveau projet (celui de Grist n'est pas touché) » et « Ce n'est pas celui-là : choisir un autre projet de Grist… » (qui ouvre le panneau du Statut sur la liste de tous les projets). Sur une case sans écart d'un projet rapproché, deux liens font la même chose en un clic. C'est la même décision que « Créer un nouveau projet » du Statut (`setDecision` `new`) : le plan ne contient alors aucune modification du projet de Grist, annulable avec Ctrl+Z. Tests : `tests/suite-import-type-projet.js`.
- **Ligne fille : créer une prolongation / réattribution reliée à un projet parent** (30/11/2026, Antoine : « ici il faudrait pouvoir rattacher à un projet parent/fils ? » ; la colonne `Projet_Parent_le_cas_echeant_` (Ref:Projets) existe déjà dans son Grist et sert au Dashboard : **utilisée, jamais créée**). Le panneau « Quel projet de Grist ? » propose « Créer une ligne fille (prolongation, réattribution) d'un projet de Grist… » (absente si la colonne n'existe pas dans Projets ou est une formule) : on choisit le **projet parent** (liste de tous les projets, avec leur type) et le **type** de la nouvelle ligne ; Valider attend les deux. Décision `{ mode: 'child', parentId }` : le projet de l'export est créé (`Type_projet` + `Projet_Parent_le_cas_echeant_` écrits à « Écrire ») ; le statut dit « ligne fille de « … » (type) » ; le projet parent n'est pas modifié ; annulable avec Ctrl+Z. Tests : « Import — ligne fille… » dans `tests/suite-import-type-projet.js`.
- **Nouveau projet avec un projet parent, depuis l'écart de nom** (03/12/2026, Antoine : « sur UB Invest c'est bien deux projets différents, mais certaines fois j'aimerais que ce soit un projet à part MAIS avec le projet similaire en projet parent ; qu'il essaie de deviner (le plus ancien) et que je puisse modifier »). Dans la fenêtre « Projet » (écart de nom), une option **« Pas le même projet : nouveau, avec un projet parent… »** suit « créer un nouveau projet » (même chose en lien sous une case sans écart : « Nouveau projet avec un parent… ») ; absente si la colonne `Projet_Parent_le_cas_echeant_` n'existe pas ou est une formule. Valider ouvre le panneau « Quel projet de Grist ? » de la **ligne fille** (même décision `{ mode: 'child', parentId }`, même écriture : `Projet_Parent_le_cas_echeant_` = identifiant du parent (Ref), `Type_projet` obligatoire) avec le **parent déjà choisi** : `guessParent` retient, parmi les projets semblables (projet de Grist rapproché, pistes, lignes de même nom), le plus ancien par `Date_debut_Projet` (sans date : l'ordre des pistes, ligne initiale avant prolongation) et remonte à l'origine de sa chaîne s'il est lui-même une ligne fille ; la liste avec recherche en choisit un autre. Aucun projet de Grist n'est modifié ; annulable avec Ctrl+Z (un pas par temps). Tests : « Import — « pas le même projet » : nouveau projet avec un projet parent proposé » dans `tests/suite-import-type-projet.js`.
- **Tri et filtres par colonne sur le tableau de review** (03/12/2026, Antoine : « il me faudrait un moyen de filtrer par colonne et de trier sur le tableau de review »). Un petit **▾ dans l'en-tête** de chaque colonne (Statut, Projet, Acronyme, Programme, Début, Fin, Statut du projet, Instance quand elle est là, Lignes OPE · structure) : aucune ligne de plus, le texte des en-têtes ne change pas (le ▾ est dessiné en CSS ; il devient ▲/▼ quand la colonne est triée, en couleur avec un point quand elle est filtrée). Il ouvre une fenêtre posée par-dessus (position fixe) : **trier** (A → Z / Z → A ; « Plus ancien d'abord » pour une date, « Urgent d'abord » pour le statut ; un second clic retire le tri), un **champ de recherche** quand la colonne a plus de 7 valeurs, **Tout cocher / Tout décocher** (sur les valeurs trouvées par la recherche), et une case par valeur avec le nombre de projets (compté parmi ceux que les AUTRES filtres laissent voir). Tout agit tout de suite. Un filtre **masque** des valeurs (décoché = masqué) : une valeur nouvelle d'un prochain import s'affiche d'office ; un projet reste affiché si une de ses valeurs n'est pas masquée (Lignes OPE · structure en a plusieurs). Le tri suit l'ordre des dates, des chiffres à leur valeur et des accents à leur place, les cases vides en dernier ; **« Prochaine »** suit l'ordre affiché. **Retenu dans ce navigateur** (`localStorage` `suiviProjetInnovationS:importTri`, par utilisateur comme les colonnes) d'un import à l'autre ; le résumé « N lignes d'export · N OPE » ajoute « 1 filtre de colonne · tri « … » ▲ — effacer » (un clic retire tout) et, quand tout est masqué, le tableau le dit avec le même bouton. **Rien n'est exclu de l'écriture** (le plan ne change pas) ; « Appliquer à toute la colonne » ne touche que les lignes affichées. Tests : `tests/suite-import-tri-filtre.js`.
- **Fenêtre « Écrire dans Grist » lisible d'un coup d'œil** (04/12/2026, Antoine : « cette pop-up reste illisible » : un gros paragraphe d'énumérations). Une accroche (« 115 projets prêts · 269 actions dans Grist »), les chiffres en **tuiles** (seulement ceux qui ne sont pas à zéro : projets créés / complétés, lignes OPE créées / complétées, avec montants, avec bailleur, avec « Reversé à », instances rattachées, séances créées, projets avec leurs textes UB Invest, programmes renommés — cette dernière en orange, ses noms en infobulle), au plus quatre **lignes courtes** sur ce qui n'est pas écrit (projets à régler, « plus tard », financeurs absents de Grands programmes, statuts ajoutés à la liste de choix) et une ligne « Rien n'est écrit avant ton clic. Le journal permet d'annuler le lot. ». L'ancien récapitulatif, **mot pour mot**, est dans « Voir le détail » (replié ; reste ouvert si on l'a ouvert). Tests : `tests/suite-import-fenetre-ecriture.js`.
- **Les nombres des puces disent ce que le tableau montre** (04/12/2026, Antoine : « Modifications dit "3" mais aucun projet listé » : le filtre « Financeur » retenu cachait les 3). Le nombre d'une puce (À voir, À régler, Plus tard, Modifications, Ajouts, Inchangés, Écartés) est celui des projets qu'elle montre **avec les filtres d'affichage en cours** (financeur, recherche, filtres de colonnes) : même fonction `rowMatchesFilter` pour la liste et les nombres ; sans filtre il égale le compte du pied de page, qui lui compte **toujours tout** (ce qui s'écrit ne dépend pas de l'affichage). Une infobulle dit combien de projets sont masqués et par quoi ; un tableau vide dit « Masqués par : financeur « … », recherche « … », N filtres de colonnes » avec un bouton **« Effacer ces filtres »** (le tri est gardé). **Une « Modification » que le plan n'écrit pas** (colonne calculée dans Grist, valeur déjà rattachée…) n'est pas « à écrire » : `buildTable` la range en « Inchangé » (`row.noOpWhy`, la ligne dit « écart non écrit : … ») pour que « N à écrire », la puce Modifications et le bouton « Écrire » disent la même chose. Tests : `tests/suite-import-compteurs-filtres.js`. **Tableau vide, message exact** (04/12/2026, Antoine : puce « Rattachements (12) » + financeur InnovationS = « Masqués par : financeur InnovationS », alors que les 12 étaient les lignes « Sans dossier » affichées en bas) : « Masqués par : … » n'apparaît que si les filtres d'affichage cachent vraiment des projets de la puce (`emptyMessage()`, `rowMatchesFilter(…, bare)` = la puce seule) ; sur « Rattachements », un tableau vide dit « Aucun projet de l'export n'a de ligne de Grist à rattacher. Les N lignes « Sans dossier » sont juste en dessous. » (N = celles que le bloc montre vraiment) ; sinon « Aucun projet dans cette catégorie ». Tests : `tests/suite-import-compteurs-filtres.js` (« un tableau vide n'accuse… »).
- **La recherche de la review lit tout ce que le tableau montre** (04/12/2026, Antoine : « un champ de recherche en haut qui filtre tout : nom, OPE, etc. »). Le champ est celui de la barre du haut (loupe, plus large, bordure et fond colorés quand il est rempli, bulle qui liste ce qui est cherché ; la barre ne grandit pas). `searchText(row)` : statut affiché (« ajout », « à régler »…), nom, acronyme, programme, dates, statut du projet, instance, structure et N° OPE de chaque ligne, financeurs, N° de décision, le projet de Grist relié (nom, acronyme, type) et les lignes de son dossier (« Dans Grist ») ; `#12` cherche le numéro de ligne. Le bloc « Sans dossier » suit la même recherche (nom, acronyme, type, programme, date, « sans dossier »). Tests : `tests/suite-import-recherche.js`.
- **L'import n'écrit jamais le Type d'une ligne de Grist sans choix explicite** (04/12/2026, Antoine : les postes de technicien saisis à la main en « Ingénierie renouvellement » sont revenus en « Projet »). `Projets.Type_projet` n'est écrit que par le type choisi dans le panneau d'un projet (`<projet>|type`) ou la nature d'une ligne « à qualifier » ; une ligne rattachée, complétée ou « Sans dossier » ne reçoit que sa colonne « Projet parent » (tests : `tests/suite-import-type-projet.js`, « jamais réécrit sans choix explicite »). **Cause trouvée ailleurs : la fiche projet** (`project-modal.js`) écrivait `Type_projet: select.value || 'Projet'` ; un Type absent de la liste fixe (autre graphie, autre casse, valeur ajoutée dans Grist) vidait le select, donc **le moindre enregistrement de la fiche remplaçait ce Type par « Projet »**. Garde-fou comme pour le statut et l'action OPE : la valeur enregistrée devient une option (`data-cp-extra`) avec sa puce ; seule une case vide reste « Projet ». Pour vérifier une ligne : `Import_Journal` (Table_modifiee = Projets, colonne `Apres`) dit si l'import a écrit `Type_projet` ; l'historique de la cellule dans Grist dit qui l'a changée.
- **Deux noms qui ne diffèrent que par une année ne sont pas le même projet** (04/12/2026, Antoine : « j'ai des lignes OPE ajoutées par l'import par erreur sur ce projet » : OPE-2024-0425, OPE-2025-0024 et OPE-2024-0747 en OPE 2, 3 et 4 de « Programmation 2027 - formation innovation », dont l'OPE 1 est « N° à venir »). Cause : le rapprochement par le nom (`nameScore`, coefficient de Dice sur les bigrammes) trouvait « Programmation 2024 - formation innovation » proche à 90 % de « Programmation 2027 - … » (un seul chiffre change) ; la piste « nom proche » était proposée « à confirmer », et un accord (bouton, ou correction d'une case de la ligne, qui vaut accord sur la piste) rangeait les OPE de l'export dans le projet de Grist, aux premiers rangs libres (2, 3, 4 puisque l'OPE 1 était déjà prise). Règle posée (`differByNumbers` / `diceNames`, `js/pages/import-historique-logic.js`) : quand les deux noms portent des nombres (2024, 2027, 24…) et qu'aucun des deux jeux de nombres n'est inclus dans l'autre, la ressemblance des lettres est plafonnée à 0,3 (sous le seuil des pistes : le projet de l'export est « nouveau », la piste n'est même pas listée). Inchangés : même nom, mêmes nombres des deux côtés, nom sans nombre d'un côté ; le choix explicite d'une personne (« Autre projet… ») n'est jamais empêché. S'applique aussi aux rattachements (même `nameScore`). Tests : `tests/suite-import-nom-annee.js`. **Retrouver ce que l'import a écrit sur un projet** : `Import_Journal` (Table_modifiee = Projets, Ligne = n° du projet), colonne `Apres` (`Ligne_OPE_2`… avec les identifiants de lignes ajoutées) ; **retirer** : annuler le lot depuis « Dernières actions » (tout le lot), ou, sans toucher au reste, la corbeille de la carte OPE dans « Budget et OPE » de la fiche projet puis Enregistrer.
- **Le montant attribué dans le tableau de review** (04/12/2026, Antoine : « le montant attribué total des projets dans le tableau de review, pour voir ce que représentent en montant les x projets à régler »). Une colonne **« Attribué »** (étroite, alignée à droite, `row.entry.attribue` = somme des lignes d'UB Invest du projet, « — » quand l'export n'en donne pas) ; son ▾ ne propose que le **tri** (plus grand / plus petit d'abord, les projets sans montant toujours en dernier) et le **total de la liste affichée** : un montant ne se filtre pas par valeur. Les mêmes sommes sont reprises **sans ajouter de ligne** : infobulle de chaque puce (« N € attribués »), pied de page « 12 à régler (2,8 M€) » (entre parenthèses pour À régler, Plus tard, À écrire ; le pied de page compte toujours tout, comme ses nombres), et « X M€ attribués affichés » à la fin de la ligne de résumé (suit la puce et les filtres). Lecture seule : rien de plus n'est écrit dans Grist. Tests : `tests/suite-import-montant-attribue.js`.
- **Rapprochement des attribués avec Grist** (04/12/2026, Antoine : « que les projets qui ne sont pas déjà présents dans le dashboard (en à régler car des soucis sur certaines colonnes) ; mon cas d'usage c'est de voir si en tout j'ai bien tous mes attribués »). Le montant des « à régler » mélangeait des projets déjà dans Grist (une case à régler) et des projets que Grist ne connaît pas encore. Le résumé « X M€ attribués affichés ▾ » (ou le ▾ de la colonne « Attribué ») ouvre une fenêtre **« Rapprochement avec Grist »** : **total de l'export = déjà dans Grist + absents de Grist (+ à confirmer + écartés)**, chaque projet dans une seule case (selon son état : modification ou inchangé = dans Grist ; ajout = absent ; à confirmer ; écarté), avec en petit le détail par statut (inchangés, à écrire, à régler, plus tard) ; une ligne « lignes sans projet » apparaît seulement si des lignes d'export n'entrent dans aucun projet, pour que l'égalité tienne toujours. Le pied de page dit « N à régler (8,1 M€, dont 5,9 M€ absents de Grist) » (le « dont » n'apparaît que si les deux cas existent, et seulement au-dessus de 1262 px de large pour que le pied de page ne grandisse pas ; en dessous, c'est dans l'infobulle) et l'infobulle de la puce « À régler » donne le même « dont ». Sous 1131 px, le montant du résumé est masqué (le ▾ de la colonne reste). Calcul : `reconcileAmounts()` (`page-import-historique.js`). Tests : `tests/suite-import-montant-attribue.js`.
- **CORRECTION 10/12/2026 : l'installé ne somme jamais les positionnés annuels (Antoine, OPE ANR-21-EXES-0004 : UB Invest 16 250 €, le widget « installé » 31 128 €)** : UB Invest donne un positionné par exercice (2024 : 16 250 ; 2025 : 14 878,34 = le REPORT de 16 250 − 1 371,66 consommés, pas de l'argent neuf). Le script additionnait les exercices (`Disponible = Σ positionné − Σ consommé` = 29 506,38 au lieu de 14 628,04), donc `consommé + disponible` = 31 128,34 : le même argent compté deux fois. Règle (Antoine) : l'installé ne bouge pas avec les reports annuels ; une réattribution passe toujours par un financement de plus sur un projet (elle s'ajoute au positionné du dernier exercice). Correctif dans le script (`resumer_ope` : `Disponible = positionné − consommé du dernier exercice` ; consommé = cumul), proposé en patch (`/mnt/project-files/script-export-ubinvest/installe-sans-reports.patch`, tests `tests/test_resumer_ope.py`) ; il agit au prochain envoi (le widget garde `installé = engagé AE + disponible AE`, `ControlGestionLogic`). La phrase ci-dessous (« cumulé sur tous les exercices », « 48 750 + 4 000 = 79 000 positionnés ») décrit l'ANCIEN calcul, faux dès qu'il y a un report.
- **Lien « ↗ » vers le financement dans UB Invest (15/12/2026, Antoine : « une URL …/#/project/form/139/21961/0 me ramène à …/#/home », puis « une page qui refuse de charger »)** : la fiche d'un projet ne s'ouvre pas depuis un lien extérieur tant que l'onglet n'a pas la clé `PROJECT_FROM` (voir ci-dessous). Cause lue dans le code du site (`main-….js`, pas rejouée sur le vrai site) : tous les clics du site qui ouvrent une fiche écrivent d'abord la clé `PROJECT_FROM` dans le sessionStorage de l'onglet ; le formulaire la lit (`fromObj`) et son gabarit lit `fromObj.from` : sans elle il plante (`this.projectFundsFormlistComponent is undefined`, `this.mainEstablishmentAc is undefined`) et la page reste bloquée ; dans un onglet neuf, la session absente renvoie d'abord à `#/home`. Le troisième nombre de l'adresse est le numéro d'onglet de la fiche, pas un fonds. La seule route du site faite pour les liens extérieurs est `#/projectfund/<ID financement>` (gardée : elle mémorise sa destination, passe par la connexion, y revient ; elle montre l'exercice, le programme, le projet et la ligne de financement). Le widget la pose en bout de chaque ligne de financement d'UB Invest de la vue Structure du Contrôle de gestion (`js/core/ub-link.js`, `CoreUbLink`, flèche « ↗ » seule), toujours dans le MÊME onglet nommé « ubinvest » (`target="ubinvest"`, jamais `rel="noopener"`, essayé dans un vrai Chromium : `tests/run-onglet-ub-invest.js`). L'identifiant vient du script (colonne « ID financement », `Import_Financements.ID_financement` : le premier financement de la ligne projet / financeur / n° OPE, son plus petit identifiant ; le widget crée la colonne en entier et l'ajoute au formulaire), lu tel que le dernier envoi le donne : sans lui (script pas à jour, `git pull` puis `synchroniser.bat`), aucun lien. « ID programme » et « ID projet » restent envoyés. Une colonne lien de Grist ouvre toujours un nouvel onglet : le lien est dans le widget. **Prouvé par Antoine le 15/12** : l'adresse `#/projectfund/1` collée dans un onglet neuf affiche « Détail du financement » ; **pas encore vérifié** : le clic suivant qui réutilise l'onglet nommé, avec un vrai identifiant. **La vraie fiche, sans l'équipe d'UB Invest** (Antoine : « il faudra trouver une solution en autonomie ») : le bandeau « Dans l'import » du dossier porte « Fiche UB Invest ↗ » (`#/project/form/<ID programme>/<ID projet>/0`, colonnes `ID_programme` et `ID_projet` du script, même onglet nommé) et un « ? » qui donne un FAVORI à glisser dans la barre de favoris (`CoreUbLink.BOOKMARKLET`, `data-ub-bookmark`). Cliqué dans l'onglet UB Invest il pose `sessionStorage.PROJECT_FROM = {"from":"home"}` (essai d'Antoine le 15/12 : la clé posée dans la console, l'adresse de la fiche collée, « oui elle s'affiche »), recharge une fiche déjà bloquée, sinon dit « prêtes » en vert ; cliqué ailleurs que sur UB Invest il le dit et ne pose rien. À refaire pour chaque nouvel onglet UB Invest (la clé vit dans l'onglet ; la liste des projets d'UB Invest l'efface aussi). Le widget ne peut pas la poser lui-même (autre site). Essayé dans un vrai Chromium sur un modèle du site : `tests/run-onglet-ub-invest.js` ; **le favori n'est pas encore essayé par Antoine sur le vrai site**.
- **D'où vient le « Disponible » (04/12/2026, Antoine : « d'où vient les 4 000 de disponible alors que 48 750 AE et CP ? »)** : le widget ne le calcule pas, il recopie l'export. Le script d'export (`script-export-ubinvest`, `resumer_ope`) calculait `Disponible = positionné − consommé`, cumulé sur tous les exercices : le **positionné** (budget ouvert dans UB Invest) n'est pas l'**attribué** (décisions acceptées) et n'est pas exporté ; on le déduit (consommé + disponible : 48 750 + 4 000 = 79 000 positionnés pour 48 750 attribués). Un « Disponible » différent de attribué − consommé n'est donc pas forcément une erreur. Signalé à deux endroits, sans ligne de plus : 1) modale « Modifier la ligne OPE » : cellule Disponible AE/CP en fond orange avec un « ≠ » dont la bulle donne l'écart et le positionné déduit, et un « ? » sur l'en-tête qui explique l'origine (texte de repli quand la colonne Grist n'a pas de Description) ; 2) panneau Contrôles de l'import (« Disponible (positionné − consommé) = attribué − consommé, AE et CP, par N° OPE », niveau avertissement) : **par N° OPE** (l'attribué de toutes ses lignes d'export, car consommé et disponible valent pour tout le N° OPE ; avant, un OPE à deux financeurs donnait de faux écarts), un seul message quand AE et CP s'écartent pareil, avec le positionné déduit. Tests : `tests/suite-ope-modal.js`, `tests/suite-import-historique.js` (contrôles de cohérence).
- **Commentaires saisis depuis le panneau de revue** (30/11/2026, Antoine : « pouvoir ajouter un commentaire, par exemple sur la ligne OPE dans ma cellule commentaire OPE, depuis le panneau de review »). Cliquer une OPE (puce du tableau) ouvre le panneau avec, sous la valeur, un champ **Commentaire ligne OPE** prérempli avec celui de Grist (`Projets.Commentaire_ligne_OPE`, `_2` à `_4` selon le rang de l'OPE) ; cliquer le nom du projet propose le **Commentaire du suivi du projet** (`Projets.comentaire_general_Suivi_projet`). Ce sont les commentaires **de l'équipe** : le commentaire importé d'UB Invest reste dans sa propre colonne (`Commentaire_financement_UB_Invest`), jamais mélangé. La saisie est un choix du brouillon (`edits` `<projet>|oc|<N° OPE>` et `<projet>|pc`) : repère 💬 sur la puce, annulable avec Ctrl+Z, **rien n'est écrit avant « Écrire »** ; l'ancienne valeur est gardée pour l'annulation du lot ; vider le champ efface le commentaire ; une valeur identique à celle de Grist ne laisse aucun choix. Un commentaire seul suffit pour Valider (même sur une case en écart, dont la valeur ne change pas). Entrée passe à la ligne, Ctrl+Entrée valide. Pour un projet créé, le commentaire part avec lui ; sans saisie, la note « Créé par l'import » reste dans le suivi. Tests : `tests/suite-import-commentaires.js`.
- **Message « Créé dans Grist » : une bande discrète tout en bas** (30/11/2026, Antoine : « ce message est un peu relou, c'est ok de l'avoir mais vraiment tout en bas »). Plus une carte flottante au-dessus du pied de page : une bande d'une ligne collée au bas de l'écran (`.ih-strip-bottom`), le pied de page et le tableau remontent de sa hauteur au lieu d'être recouverts. Plusieurs structures créées sont résumées (« 11 structures créées », `preparedSummary`) ; le détail est au survol (attribut `title`) ou au clic sur « détail ». Elle disparaît seule après 15 s ou à la croix, comme avant.
- **Relecture après écriture + bilan** (30/11/2026, Antoine, après avoir écrit 186 projets : « des projets à régler semblent avoir apparu mais je n'ai pas de bilan [...] étrange que 25 bugs soient apparus d'un coup »).
  Trois causes reproduites (`tests/suite-import-relecture.js`, chacune échoue sans sa correction) : 1) un projet dont **toutes les OPE sont partagées** (OPE RH) n'était retrouvé, à la relecture, que par son nom (« à confirmer ») : `matchEntry`, échelon « 1 bis », le
  retrouve sûrement par **nom exact + toutes ses OPE déjà dans ce projet** (deux projets de même nom qui portent la ligne, ou une OPE de l'export pas encore rattachée : toujours pas de « sûr ») ; 2) le choix **« ligne fille »** n'était pas oublié après l'écriture (seul « nouveau
  projet » l'était) : le projet était recréé à la relecture, ses N° OPE déjà pris (« Déjà dans… », anomalie) ; 3) quand plus aucun choix ne restait en mémoire, la relecture **reprenait l'ancien brouillon** (Grist ou navigateur) et ressuscitait les « nouveau projet » déjà écrits :
  `write()` réécrit le brouillon tout de suite (`CREATING_MODES`, `scheduleDraft` + `flushDraft`). **Bilan** (`ImportHistoriqueLogic.buildBilan`, `rowCause`) : construit APRÈS la relecture de Grist ; pour chaque projet écrit : « déjà à jour » ? (aucune écriture restante, aucune anomalie, **montants retrouvés dans
  `Lignes_OPE`**), sinon la cause ; plus les projets devenus « à régler » sans avoir été écrits. Affiché dans une **bulle « Dernière écriture »** (30/11/2026, Antoine : « le fond c'est bien, la forme… plus sérieusement propre » et « cet élément prend de la place en haut : à minima le volet repliable, peut-être une bulle “dernières actions” dans le bandeau de filtre ») : une **puce** « Dernière écriture » (✓ vert / ⚠ orange / ✕ rouge) dans la barre de filtres existante (aucune ligne de plus) ouvre une bulle flottante (`position:fixed`, ne change la hauteur de rien) : en-tête court (titre, badge « ✓ Écrit », date et lot), **compteurs** (projets créés/complétés, lignes OPE créées/complétées ; bailleurs notés, séances créées, instances rattachées seulement quand ils servent), **une vérification par ligne** (relu depuis Grist, montants retrouvés avec une bulle d'aide « ? » qui dit où ils sont, reste à régler), ce qui a été préparé dans Grist (colonnes créées, séances créées, statuts ajoutés, financeurs absents de Grands programmes…), puis le détail par projet **replié** (« voir le détail »). Elle s'ouvre toute seule après une écriture ; ✕, Échap ou un clic ailleurs la ferme ; la puce la rouvre, **même après un rechargement** (bilan gardé dans le navigateur, `suiviProjetInnovationS:importBilan`, avec ses notes, jusqu'à « Masquer ce bilan » ou la prochaine écriture). Sans bilan (relecture impossible), l'ancien bandeau d'une ligne reste le repli ; une erreur avant écriture reste un bandeau rouge dans la page. Noms CSS : `ih-pop`, `ih-kpi`, `ih-pop-checks` (`ih-checks` est le volet des contrôles de l'export). Le détail dit aussi où sont les montants : table `Lignes_OPE`, colonnes `Montant_attribue`, `Attribue_2022…2026`, `Consomme_AE`, `totalCPConsomme`, `Disponible_AE`, `Disponible_CP`, `Date_maj_conso`.
  **Ils ne remontent pas dans Projets** : aucune formule ne lit ces colonnes ; les totaux de Projets (`Total_*`, `Montant_attribue_Total`) et le Dashboard (attribué par année) lisent les colonnes budget `cAAAA_M10/M20/M30_*` de Projets, que l'import ne remplit pas (seul le consommé CP, `totalCPConsomme`, est lu par le Dashboard). **Décision d'Antoine (30/11/2026 14:44) : ça reste ainsi** (pas de copie dans les colonnes budget de Projets, pas de colonne « non ventilé »). `Lignes_OPE` sert de contrôle de gestion ; Antoine en fait un champ rapporté dans Projets, et le Dashboard lira l'attribué de l'OPE par défaut avec une alerte quand il diffère du saisi dans Projets (fil Dashboard).
- **Bailleur de l'OPE** (30/11/2026, Antoine : « tu vérifies que le financeur soit bien InnovationS ? le programme commence en 2022/3 et je vois des projets dès 2017/2019, sûrement Idex » puis « il faut noter le bailleur sur l'OPE, c'est super important, et j'en ferai un champ rapporté sur Projet » puis (15:25) « le typage de la colonne bailleur prend le nom de la table Grands programmes »).
  L'import ne vérifiait pas le financeur. Il le note maintenant sur la ligne de **`Lignes_OPE.Bailleur`** : une **liste de références vers `Grands_Programmes`** (`RefList:Grands_Programmes`, colonne affichée `Nom` : InnovationS, PUI, DReaM, ACT, IdEx ; créée par le widget au premier « Écrire » qui en a besoin, `bailleurColumnDef`, avec sa colonne affichée réglée et une bulle d'aide). Le « Financeur » de l'export se rapproche d'une ligne de cette table par son **nom ou son acronyme** (`Acronymes`), accents et casse ignorés (« IDEX » = « IdEx »). **Un financeur absent de la table n'est pas écrit** : signalé (puce orange « ? », fenêtre d'écriture, bilan) pour que Antoine l'ajoute à Grands programmes. **Pas la table `Bailleur`** de l'export du 18/11 (colonne `Acronyme` + contacts) : Antoine a demandé Grands programmes, avec sa capture.
  **Colonne d'avant** (la v1 de ce matin était une liste de choix) : à la première écriture, le widget la **convertit** (`CoreGrist.convertColumn` : ModifyColumn, colonne affichée, description), relit les noms avant, les **reporte en références** après (un nom absent de Grands programmes est perdu et dit dans le bilan) ; une colonne d'un autre type (ni liste de choix, choix ou texte) n'est pas touchée : message clair, rien n'est écrit. Un nom de l'ancienne colonne compte comme « déjà noté » dans le plan (l'écriture ne l'efface pas) et l'annulation du lot restitue des références, jamais des noms.
  **L'import ajoute, il ne retire jamais** (un bailleur saisi à la main reste). Une ligne OPE déjà dans Grist sans son bailleur devient « à compléter » (**rattrapage des imports d'avant**, un seul « Écrire » ; pas de relance du script) ; une ligne à jour ne bouge pas ; une ligne créée le reçoit d'emblée. Fonction **éteinte** quand la table `Grands_Programmes` est illisible ou vide (`ctx.withBailleur`). Une OPE financée par deux financeurs garde **une seule ligne `Lignes_OPE`** (montants additionnés) : la liste dit lesquels. **Rien n'est exclu de l'écriture** : la puce du bailleur (discrète pour InnovationS, orange sinon) est dans la ligne du N° OPE (bleue quand elle sera écrite), un sélecteur **« Financeur »** (nombre de projets, noms de Grands programmes, seulement quand l'export en cite deux ou plus) est dans la barre existante, retenu dans le navigateur (`suiviProjetInnovationS:importFinanceur`), et le panneau de la ligne donne le bailleur parmi les faits. `Projets.Bailleur[_n]` (Choice) ne sont pas touchées : Antoine fera un champ rapporté sur Projets. Tests : `tests/suite-import-bailleur.js`.
  **Un financeur absent de Grands programmes se règle depuis la fenêtre de la case (07/12/2026, Antoine : « c'est qui le truc de MESRI non noté ? »)** : la fenêtre « Structure · OPE-… » dit en une phrase orange QUI manque et SUR COMBIEN de lignes OPE (« MESRI n'est pas dans les Grands programmes : son bailleur n'est pas noté (3 lignes OPE de l'export) »), avec deux gestes valables pour TOUTES les lignes de ce financeur (casse et accents ignorés ; un seul `bailleursInconnus` par financeur) et annulables (Ctrl+Z, « Annuler ») : **« Ajouter MESRI »** (clé du brouillon `bailleur-ajout|mesri`, `L.bailleurAddKey`) crée le grand programme à « Écrire » (`Grands_Programmes.Nom`, ou la première colonne de nom que la table a : `ctx.grands.nameColumn`), en phase 0 avant les lignes OPE qui le citent par `{ tmp: 'grand:mesri' }`, **seulement si une ligne écrite le cite** ; l'annulation du lot le supprime APRÈS avoir remis les bailleurs d'avant, sauf s'il a été modifié ou si une autre ligne OPE (hors lot) s'en sert (raison dite) ; **« Rattacher à… »** (clé `alias|bail|mesri` = id du grand programme) fait de « MESRI » un autre nom de ce grand programme, retenu dans **`Grands_Programmes.Noms_UB_Invest`** (4e nature de `ImportCorrespondances.KINDS`, « Financeur » : volet Correspondances, « Oublier », valeur d'avant gardée pour l'annulation, colonne créée par `ensureAliasColumns`). Une ligne dont le seul souci est ce financeur reste « inchangée » (hors « À voir ») : la fenêtre d'écriture dit de chercher son nom, la recherche la retrouve. Tests : `tests/suite-import-bailleur-resolution.js`.
- **Instance et date d'instance** (30/11/2026, Antoine : « le script d'import récupère désormais l'instance avec son nom et la date… il faut pouvoir identifier si les instances existent et sinon les créer avec validation manuelle en un clic, pas besoin d'une modale »). Les colonnes `Instance` et `Date instance` (texte, une seule valeur ou une ligne `N° décision : valeur` par décision) du script : le widget crée la colonne du journal et le champ du formulaire (`OPTIONAL_FIELDS`). Pour chaque projet, l'**instance de la première décision** (la plus ancienne) est rapprochée d'une séance de `Suivi_Instance` (même type d'instance par son nom, normalisé, et même jour) ; trouvée, elle est écrite dans **`Projets.Instance_ratachee`** (Ref:Suivi_Instance). Colonne « Instance » du tableau seulement quand l'export en cite. **Séance absente d'une instance connue** : *depuis le 01/12/2026 (Antoine : « juste créer les instances CTO auto ? et ne garder que si anomalie »)* elle est **créée automatiquement à « Écrire »**, sans validation (la case montre « CTO Innovation - 2026-04-09 (nouvelle séance) » en bleu, la confirmation et le bilan comptent « N séances créées », annulable avec le lot) ; plus de bouton « Créer N séances manquantes ». Le panneau de la case offre seulement « Pas d'instance pour ce projet » pour s'y opposer. **« CTO Institution » (nom d'UB Invest) = « CTO Innovation » d'office** (`INSTANCE_ALIASES`) : aucune question ; le choix de la personne passe avant l'alias. La séance créée n'a **pas de numéro** (`Numero` vide : on n'invente pas). **Type d'instance inconnu** de `Instances` (nom d'export sans équivalent) : seule vraie anomalie (case orange, projet « À régler ») ; le panneau propose de choisir une instance existante ou d'en **créer une** ; le choix est retenu par nom d'export et vaut pour tous les projets de ce nom, dont les séances sont ensuite créées toutes seules. Une instance différente déjà dans Projets reste un écart (orange) : Grist garde sa valeur. Annulation du lot : les séances créées sont retirées sauf si elles sont citées par un projet ou ont des données de la page Instances (liste dite dans le résultat), puis les instances créées. **La forme exacte du nom d'instance chez UB Invest n'est pas connue** : le rapprochement lit le nom par contenance (« CTO Innovation » dans « CTO Innovation S »), à confirmer sur un vrai envoi. Tests : `tests/suite-import-instance.js`. **Cellules à plusieurs décisions (07/12/2026, point 12 d'Antoine, « KIC - ingénierie », 5 réattributions : « L'export ne donne pas la date de l'instance » alors que l'export la portait)** : le script écrit une ligne `n° de décision : valeur` par décision ; le n° n'était reconnu que sous la forme `23-0001`, or les vrais n° d'UB Invest ressemblent à `20240601_1` : toute la cellule était lue comme un seul texte, donc sans date. Le n° est désormais n'importe quelle suite sans espace ni `:` contenant un chiffre, ou l'un des n° listés dans « N° décision » de la même ligne (`decisionsOf`), ou la clé de la cellule des dates (`perDecision(value, known, dated)`) ; une date reconnue n'importe où dans la cellule (ou un nombre, si la colonne a été typée Date) sert de repli. Règle : **le widget ne dit jamais « l'export ne donne pas la date » devant une cellule qui contient une date**. Tests : `tests/suite-import-instance.js` (toutes les formes de n°, 1 à 5 décisions, le cas KIC).
- **Statut « À confirmer » lisible, fenêtre déplaçable, listes sans texte coupé** (01/12/2026, Antoine : « je ne comprends rien du tout sur le souci et ce que je dois faire », « on ne lit pas la fin de la ligne », « pouvoir la glisser où l'on veut »). « À confirmer » n'est pas une erreur de l'export : le widget ne sait pas QUEL projet de Grist est celui de la ligne (nom seul, aucun N° OPE ni N° décision en commun) et ne l'écrit pas tant que ce n'est pas tranché. La case Statut pose une question courte (« même projet que « X » ? ») en 3 lignes au plus (hauteur de ligne inchangée, texte entier au survol) ; la fenêtre « Quel projet de Grist ? » dit **Le souci** puis **À faire** en deux phrases, sans rouge ni pourcentage (`tbdAsk`) ; la liste du type d'une ligne est une liste à une ligne (`plainSelect`, plus 9 lignes). Les libellés des listes ouvertes ne dépassent plus la largeur du panneau (une liste ouverte ne passe pas à la ligne : valeurs coupées à 34 caractères, explication sous la liste, `title` sur chaque option) ; le bandeau d'un écart Grist / export est orange comme la case, pas rouge. La fenêtre se **déplace par son en-tête** (poignée ⠿, souris/stylet/doigt) : elle reste où on la pose, fixe à l'écran pendant que le tableau défile ; double-clic sur l'en-tête = retour sous la case ; fermée, la position est oubliée (`state.editPos`). **Rétroactif** : un brouillon enregistré avant la règle « corriger une case = accord sur la piste » confirme la piste à la réouverture (`confirmLeadsOfSavedEdits`, seulement un statut « à confirmer » à piste unique et sans choix déjà fait).
- **Instance inconnue : choisir est le geste normal, créer l'exception ; colonne Instance de largeur fixe** (01/12/2026, Antoine : « CTO Institution c'est le CTO Innovation : si je valide, ça le fait pour chaque ligne (pas la date, le type d'instance) ? » ; « ça ne ressemblait pas à ça avant »). Le type d'instance choisi est retenu **par nom d'export** (`inst-type|<nom>`) : il vaut pour tous les projets qui portent ce nom ; la séance (la date) se rattache projet par projet, et se crée d'un clic si absente. Le panneau le dit (« Ton choix vaut pour N projets… »), la liste des instances de Grist passe avant le bouton « Aucune ne convient : créer l'instance… » (secondaire). La colonne « Instance » (30/11) se partageait la largeur restante à parts égales avec « Lignes OPE · structure » (`table-layout:fixed`) : les chips des lignes OPE perdaient la moitié de leur place. Elle a maintenant une largeur fixe (128 px) et le tableau garde ≥ ~300 px aux lignes OPE (`.ih-t.has-inst`, défilement horizontal plutôt que des lignes plus hautes).
- **Dates qui ne collent pas = une note dans le commentaire de la ligne OPE** (01/12/2026, Antoine : « peu importe le choix (garder Grist ou l'import), un commentaire dans la colonne commentaire Ligne OPE avec le choix et les deux valeurs ; si la colonne a déjà du texte, ajoute après, n'efface pas »). Pour un projet de Grist retenu (pas créé, pas à confirmer, pas écarté) dont le début ou la fin de l'export diffère de Grist rempli, `buildRow` ajoute **une phrase par date** (« Début : Grist 01/06/2023, import 01/01/2024 → Grist gardé. », ou « import repris », ou « saisi : … ») au commentaire de la **ligne OPE de plus petit rang** (colonne `Commentaire_ligne_OPE` de Projets), à la suite de l'existant (jamais effacé, annulable avec le lot : `before` garde l'ancien texte). **Une seule fois** : une phrase déjà présente n'est pas redite (second import identique = projet « inchangé »). Rien pour un projet créé, une date vide dans Grist (simple remplissage) ou des dates identiques. Le panneau de la date le dit (« Quel que soit ton choix… »), la ligne OPE porte la bulle 💬. Effet de bord voulu : le premier import après cette version range en « Modifications » les projets dont une date diffère (la note est à écrire). Tests : `tests/suite-import-notes-dates.js`.
- **Orange = à régler** (01/12/2026, Antoine : « un projet ayant une colonne en orange est dans « Modifications » au lieu d'être dans « À régler » ! si orange quelque part → à régler »). Une cellule orange (écart : Grist est rempli et diffère de l'export) est une décision à prendre, comme une cellule rouge : le projet est compté dans « À régler » (puce, pied de page, filtre), n'est **pas écrit** (écriture partielle : ni ses champs, ni sa note de dates) et n'apparaît plus dans « Modifications » ni « Inchangés ». Choisir « Garder Grist » ou « Prendre l'export » (ou saisir une valeur) règle la case ; le choix reste au brouillon, il ne revient donc pas à l'import suivant. Un projet encore « à confirmer » (rapprochement non tranché) n'ajoute pas l'écart de nom avec la piste : il est déjà compté une fois. Le premier import après cette version fait passer en « À régler » tous les projets qui avaient une case orange. Code : `row.anomalies` dans `buildRow` (`open = state === 'bad' || (state === 'conf' && !unresolved)`) ; légende « Écart à régler » ; tests `suite-import-historique.js` (fixture : écarts de nom d'ALPHA, GAMMA, DELTA, tranchés par `fixAll`) et `suite-import-notes-dates.js`.
- **Plusieurs décisions, lignes de même nom (réattribution / renouvellement) : la bonne décision pour la bonne ligne** (03/12/2026, Antoine : « quand les projets ont le même nom mais que ce sont des réattributions / renouvellements, j'ai peur que ça propose de changer l'instance car ça confond les projets »). L'export regroupe toutes les décisions d'un projet ; Grist a une ligne par décision. Avant, la décision la plus ANCIENNE était comparée à n'importe quelle ligne de Grist : sur une ligne réattribuée déjà rattachée à CTO Innovation#23 du 27/04/2026, l'import proposait de créer la séance de 2023 (écart orange). Maintenant (`instanceFor`) : 1) si une décision de l'export désigne déjà la séance rattachée à la ligne de Grist, c'est la bonne (aucun écart, rien proposé ni créé) ; 2) ligne réattribuée / prolongée : la décision la plus récente, ou rien quand plusieurs lignes dérivées portent le même nom (case vide, infobulle qui l'explique) ; 3) ligne initiale : la plus ancienne. Une séance de Grist qui ne correspond à aucune décision reste un vrai écart.
- **Une ligne qui poursuit un dossier n'hérite pas de la décision du dossier d'origine** (04/12/2026, Antoine, « Animation des communautés », Ingénierie renouvellement : Grist « CTO Innovation#23 - 2026-04-27 », export « CTO Innovation 2023-07-19 » proposé en « nouvelle séance », ligne « À régler » : « si c'est un renouvellement c'est logique qu'il y ait deux dates, l'une est celle du projet parent »). L'export cite la décision du **dossier** (la plus ancienne = la décision initiale) ; une ligne qui le poursuit (`continues` : Type Ingénierie renouvellement, Réattribution, Prolongation, ou ligne reliée à un parent par `Projet_Parent_le_cas_echeant_`) a sa propre séance. Dans `instanceFor` (`import-historique-logic.js`), après la règle « une décision désigne déjà la séance de la ligne » : une décision de l'export **plus ancienne que la séance de la ligne**, ou qui désigne la séance d'une **ligne parente** (chaîne remontée, `originSeanceIds`), est « d'origine » (`ofOrigin`) : aucune proposition, aucun écart, la séance de 2023 n'est pas créée, la séance de la ligne reste ; la fenêtre d'arbitrage des dates le dit (« l'export cite … : la décision du dossier d'origine, rien à changer »). Une décision plus récente que la séance de la ligne reste proposée (c'est celle du renouvellement) ; une ligne sans séance propre ni parent rattaché à une séance, ou d'un autre Type, est traitée comme avant. Tests : `tests/suite-import-instance.js` (« une ligne qui poursuit un dossier »).
- **« Déplacer ici » : retirer une OPE d'un projet de Grist depuis la review** (04/12/2026, Antoine : « retirer une OPE d'un projet », avant de réimporter l'export complet). À la réimportation, une OPE rangée à tort retrouve le projet qui la porte (N° OPE) et l'écart de nom ressort « À régler » ; en choisissant « Créer un nouveau projet », chaque OPE déjà prise par ce projet de Grist est un conflit « N° OPE déjà utilisé ». La fenêtre propose maintenant **trois** réponses (clé d'édition `<projet>|c|<N° OPE>`) : `keep` « Rattacher aussi à ce projet » (l'OPE reste dans l'autre, comme avant), **`move` « Déplacer ici : la retirer de « … » »** et `skip` « Écarter ce projet ». `move` vaut d'un coup pour les autres N° OPE du même projet de la même ligne qui viennent du même projet d'origine (mention « et N autres OPE dans ce cas »), et l'OPE s'annonce « retirée de … » dans le tableau. À l'écriture (`buildPlan`, `moves`), le projet d'origine reçoit **UNE** mise à jour (ses rangs `Ligne_OPE`, `Ligne_OPE_2`… sans les lignes déplacées), fusionnée avec une mise à jour déjà prévue sur ce projet, placée **après** les projets qui reçoivent l'OPE, avec la valeur d'avant (`before`) : annulable avec le lot, et l'annulation laisse le projet tel quel si un de ces rangs a été modifié à la main depuis. Rien n'est retiré tant que la ligne de l'export reste « À régler » ou n'est pas écrite ; la ligne OPE elle-même (`Lignes_OPE`) n'est jamais supprimée ; les rangs suivants ne sont pas recompactés (la fiche projet gère les trous). Tuile « N lignes OPE retirées d'un autre projet » dans la fenêtre « Écrire ». Tests : `tests/suite-import-deplacer-ope.js`.
- **La review va aussi de Grist vers l'export : « Dans Grist, à vérifier »** (04/12/2026, Antoine : « il doit gérer les deux sens : comparer projet de l'export → projet dans Grist, mais aussi dans l'autre sens pour vérifier que les éléments dans Grist soient bons ; le projet avec les 4 OPE qui ne doit pas les avoir devrait être dans « À régler »). Le tableau part de l'export : un projet de Grist sans ligne d'export à son nom (« Programmation 2027 - formation innovation ») n'avait aucune ligne, donc jamais « À régler », même chargé d'OPE d'autres projets. `js/pages/import-sens-inverse-logic.js` (`ImportSensInverse.extras`, `table.extras`) fait le chemin inverse : pour chaque projet de Grist, ses lignes OPE que l'export cite et qui ne sont d'AUCUN des projets d'export qui les citent. Est « le sien » un projet d'export dont le nom ressemble au projet (`nameScore` ≥ `MIN_SIMILARITY`), relié à lui avec l'écart de nom réglé (« c'est le même projet »), ou de sa famille (parent, rattachements) ; une OPE partagée (RH, plusieurs projets d'export) n'est jamais « en trop ». **Pour ne pas doubler un simple écart de nom** (déjà « À régler » sur la ligne de l'export), l'OPE n'est signalée que s'il y a une raison de la croire mal rangée : le projet de Grist porte des OPE d'au moins DEUX projets d'export qui ne sont pas les siens, ou le projet d'export qui la cite ressemble à un AUTRE projet de Grist (`nearProject`). La section « Dans Grist » (`js/pages/import-sens-inverse.js`, `css/import-sens-inverse.css`, sous le tableau, puces « Tous » et « À régler », repliable) liste ces OPE avec ce que dit l'export et deux boutons par OPE, **« Retirer de ce projet »** ou **« Elle est bien ici »** (choix du brouillon `gv|<projet>|<ligne OPE>` = `remove` | `keep`, annulable avec Ctrl+Z, enregistré avec le brouillon), plus « Tout retirer ». Un projet avec au moins une OPE sans choix est « À régler » : il compte dans la puce « À régler » et le pied de page dit « N projet(s) de Grist à vérifier » à part (les projets de l'export gardent leur identité « total = à régler + à écrire + … »). Le retrait s'écrit comme « Déplacer ici » (une mise à jour par projet, `before` gardé, annulable avec le lot) ; une OPE à retirer n'est plus un conflit pour le projet d'export qui la cite (« Créer un nouveau projet » s'écrit avec ses OPE et le retrait vient après). Seules les lignes OPE sont comparées dans ce sens (pas encore les dates, programmes ou financements). Tests : `tests/suite-import-sens-inverse.js`.
- **L'import retient les correspondances de noms : colonne `Noms_UB_Invest`** (04/12/2026, Antoine : « au dernier import j'avais défini que SPARK se mappe sur le programme SPARK-Bordeaux, et là un nouveau projet était sur UB Invest et ça m'a redemandé »). Avant, « SPARK = SPARK-Bordeaux » était une correction de CELLULE (clé `<projet>|prog` du brouillon) : valable pour ce projet, reposée à chaque nouveau projet ou nouvel import. Maintenant la correspondance est une propriété de l'élément de Grist, une colonne texte `Noms_UB_Invest` (noms séparés par « ; », créée par le widget juste avant d'écrire) sur **Programmes** (nom du programme dans l'export), **Structures** (nom de la structure) et **Instances** (nom de l'instance) : pas de table de plus, la correspondance suit son élément (renommé, il la garde), et se lit, se corrige ou s'efface dans Grist comme une cellule. `js/pages/import-correspondances-logic.js` (`ImportCorrespondances.resolve`, appelé par `buildTable` après les renommages de programme) pose les correspondances sur les listes du contexte (`aliasN`, `names` des structures) : `canonProgramme`/`canonStructure`/`matchSeance` les reconnaissent comme des noms exacts, la case porte `via` (« l'export dit SPARK : correspondance retenue », en infobulle). **D'où elles viennent** : (1) déjà dans la colonne (`source: grist`) ; (2) **déduites** pour un programme inconnu de l'export porté par AU MOINS DEUX projets reliés sans doute (N° OPE, N° de décision) à des projets de Grist qui ont tous le même programme (`deduit`, rien d'écrit : c'est ce que Grist dit déjà, le choix de l'import d'avant n'ayant jamais été retenu) ; (3) **apprises** (`choix`) quand TOUTES les cases qui portent ce nom d'export ont été corrigées vers le même élément (« Appliquer aussi » coché, le défaut) : une case laissée de côté, des corrections vers deux éléments, « Ne pas renseigner » ou une correction qui contredit une correspondance déjà retenue = exception, rien n'est retenu ni changé ; pour une instance, le choix `inst-type|<nom>` vers une instance existante (pas « créer cette instance ») ; (4) changées ou oubliées depuis le volet **⋯ Outils › Correspondances** (clé de brouillon `alias|<nature>|<nom normalisé>` = id de l'élément ou `__forget` ; annulable avec Ctrl+Z). **Écriture** : une mise à jour de `Noms_UB_Invest` par élément dont les noms changent, valeur d'avant gardée (annulable avec le lot, `Structures` est relue pour cela), tuile « N correspondances retenues » dans la fenêtre « Écrire » et ligne du bilan ; une correspondance déduite n'écrit rien. Le financeur (Grands programmes) n'est pas concerné : l'import n'y pose aucune question. Tests : `tests/suite-import-correspondances.js`, `tests/suite-import-historique.js` (« ça m'a redemandé »).
- **Fenêtres de choix : un tableau de contexte** (07/12/2026, Antoine, devant « N° OPE … déjà utilisé » : « un tableau de contexte très simple : en lignes le projet A et le projet B, en colonnes l'OPE indiqué sur Grist et l'OPE indiqué sur UB Invest, comme ça j'ai tous les éléments pour faire mon choix »). Les fenêtres **« N° OPE … déjà utilisé »**, **« Quel projet de Grist ? »** et **« est-ce le même projet ? »** (case Nom en orange) s'ouvrent sur un petit tableau (`table.ih-ctx`, `contextTableHtml` dans `page-import-historique.js`) : une ligne par projet de Grist en cause (le porteur de l'OPE, ou chaque piste), puis la ligne « Projet de l'export » ; colonnes **OPE Grist** (les OPE rangées dans le projet) et **OPE UB Invest** (celles que l'export lui donne). L'OPE qui pose question, ou celles qu'on retrouve des deux côtés, sont en **gras bleu**. Une pure lecture du tableau d'import ; le nom de la ligne et ses N° OPE ne sont plus répétés dans la liste de faits, et le constat du conflit tient en une phrase. Tests : `tests/suite-import-deplacer-ope.js`, `tests/suite-import-historique.js`.
- **Dates dans l'import : règle définitive** (07/12/2026, Antoine, 11:35 ; remplace la version du matin). Trois dates, trois libellés, jamais d'autre : **« Début (instance) »** = la date de la séance de l'instance rattachée au projet (`Projets.Instance_ratachee` → `Suivi_Instance.date`) ; c'est une **information** (case grise, non cliquable : la changer se fait en rattachant une autre instance), l'export n'est pas comparé à une date de début ; **« Ouverture OPE »** = la date d'ouverture de chaque OPE d'après l'export (la plus ancienne des lignes de financement), **écrite par l'import** dans `Lignes_OPE.Date_ouverture_OPE` (« Date d'ouverture de l'OPE », colonne Date créée par le widget avec les montants, uniquement avec les montants ; colonne facultative du menu Colonnes) ; **« Fin OPE »** = la fin de l'OPE d'UB Invest, **seule date écrite sur la ligne OPE avec l'ouverture**, dans `Lignes_OPE.Date_fin_OPE` (la plus tardive des lignes, « avant : … » si elle change) ; une fin avant l'ouverture est signalée (« Fin avant l'ouverture »). **`Projets.Date_debut_Projet` n'est jamais traitée** (ni lue pour comparer, ni écrite, ni montrée ; seul `guessParent` s'en sert encore pour classer le plus ancien) ; `Projets.Date_de_fin_Projet` et `Projets.Date_limite_financement` non plus : garde-fou `NEVER_WRITTEN` dans `import-historique-logic.js` (`writable()`). La fenêtre de choix des dates, l'historique des prolongations et les clés `|start` / `|end` du brouillon n'existent plus. La colonne facultative **« Date limite de financement »** (menu Colonnes) montre celle de la fiche projet. Tests : `tests/suite-import-dates-fin.js`.
- **Références cliquables, programme, noms longs** (07/12/2026, Antoine, points 6-7). Toute référence affichée par l'import ouvre sa modale : un **N° OPE** qui existe dans Grist → modale de sa ligne OPE (`openEditOpeModal`), un **projet de Grist** → modale du projet (`ProjectModal.open`) ; le tableau d'import a un bouton **↗** dans la case du projet et des N° OPE soulignés en pointillé ; à la fermeture de la modale l'import relit Grist (les choix du tableau sont gardés). Ce qui n'existe pas encore dans Grist reste du texte. Une référence = un bouton `data-ih-open-ope` / `data-ih-open-project` (`.ih-ref`), géré dans `onClick` de la page : à réutiliser pour tout nouveau tableau. **Chaque mention d'un projet porte son programme** (`ctx.projects[].programme`, `tagOf`/`nameTip` dans la page, `projectSub`/`rowCell` dans le récap) : fenêtres de choix, listes, tableau de contexte (« FARE · Projet de Grist »), tableaux du récap sans colonne Programme. **Un nom de projet n'est plus coupé** dans une liste ou une fenêtre (il passe à la ligne) ; là où il faut le raccourcir (pastille de la colonne Statut), l'info-bulle donne le nom entier, le programme et le type. « sans N° OPE » du tableau de contexte devient **« 1 ligne sans numéro »** (une ligne OPE du projet dont le N° OPE est vide, comptée à part, avec une bulle « ? »). Tests : `tests/suite-import-deplacer-ope.js`, `tests/suite-import-recap.js`.
- **Fenêtre « Écrire dans Grist » : un récap en tableau** (07/12/2026, Antoine : « j'aime bien les cartes pour le récap, mais au clic sur une carte ou sur les détails il faut que ce soit plus clair, en mode tableau récap : quels projets (parents ?), OPE, programme… un petit récap clair de ce qui est ajouté / modifié »). Les tuiles restent ; ce sont maintenant des **boutons** (`data-ih-recap`, `ImportRecapUI`). **« Voir le détail »** ouvre le **récap par projet** : une ligne par projet écrit (Projet, Projet parent, Programme, Sur le projet = Créé / Complété + les champs, OPE avec leurs marques « créée · structure · bailleur · montants · rattachée · retirée du projet », Autres écritures = instance, textes UB Invest, lignes de Grist rattachées ou typées) ; ajouté en vert, modifié en bleu, retiré en rouge. **Un clic sur une tuile** ouvre le tableau de ce qu'elle compte, avec l'avant et l'après : projets créés (parent, type, programme, dates, OPE, instance), projets complétés (champ par champ), lignes OPE créées / complétées, montants (après, avant en petit), bailleurs, « Reversé à », instances rattachées, lignes rattachées et types, textes UB Invest, OPE retirées, séances et instances créées, correspondances retenues, programmes renommés ; le même clic (ou « ← Récap par projet ») revient au récap par projet, et la fenêtre s'élargit quand le détail est ouvert (`:has(details[open])`). **Le récap se déduit du plan d'écriture** (`js/pages/import-recap-logic.js`, `ImportRecap.build(table)` lit `table.plan` : les opérations exactement telles qu'elles partiront, avec leur valeur d'avant) et du tableau de contrôle : il ne peut pas dire autre chose que ce qui s'écrit. Tableaux bornés à 400 lignes avec le total. L'ancien paragraphe est gardé tel quel dans « Version texte » (replié). Tests : `tests/suite-import-recap.js`.
- *(03/12/2026, retiré le 07/12/2026)* La fenêtre d'arbitrage du début / de la fin et son historique des prolongations ont disparu avec la règle des dates ci-dessus : l'instance rattachée se voit dans la colonne « Début (instance) » et se change par la colonne Instance.
- **« Plus tard » : mettre un projet à régler de côté** (03/12/2026, Antoine : « une option pour cliquer sur une ligne et la mettre en "à traiter plus tard", elle n'apparaît pas dans À régler mais dans une nouvelle catégorie, et là-bas je peux la traiter mais aussi la renvoyer vers À régler »). Un bouton ⏱ à côté de la pastille d'un projet à régler (colonne Statut, aucune place de plus) le met « Plus tard » : il sort de « À régler » et entre dans la puce **« Plus tard »** (elle n'apparaît que quand il y en a) ; la pastille devient violette « Plus tard », le décompte du pied de page dit « N plus tard ». Là-bas, le projet se traite comme les autres (panneaux, choix) et le bouton ↩ le renvoie vers « À régler ». **Jamais écrit tant qu'il a quelque chose à régler** (règle orange/rouge = à régler) ; l'envoi reste ouvert, la confirmation, le pied de page et le bilan le disent. C'est un choix du brouillon (`<projet>|later`, `L.laterKey`), annulable (Ctrl+Z), retenu d'un import à l'autre ; il ne vaut que pour un projet qui a quelque chose à régler (une fois tout réglé, le projet est prêt comme les autres). Comptage : `todo + later + okAdd + okMod + okSame + skip = projets` ; « Prochaine ↓ » ne mène pas aux cases d'un projet « plus tard ». Tests : `tests/suite-import-plus-tard.js`.
- **Instance non résolue = case orange, projet « À régler »** (01/12/2026, Antoine : « des projets dans Inchangés avec l'instance qui n'est pas validée et même pas en orange ») : une instance de l'export que Grist ne connaît pas (« ? Comité de sélection », aucune instance de ce nom) est une décision à prendre, au même titre qu'un écart : case orange (`c-open`), projet compté dans « À régler » (jamais « Inchangé »), non écrit tant que ce n'est pas tranché. *Une séance manquante d'une instance connue n'en est plus une : elle est créée toute seule (voir plus haut).* Se règle en choisissant l'instance de Grist (vaut pour tous les projets du même nom) ou par **« Pas d'instance pour ce projet »** (bouton du panneau ; clé `<projet>|noinst` dans le brouillon, annulable, « Rattacher quand même » revient en arrière). Un projet qui a déjà une instance rattachée dans Grist n'est pas concerné ; une instance dont l'export ne donne que le nom ou que la date reste un simple avertissement (⚠). **« Prochaine ↓ » mène aussi aux cases orange** (avant : seulement aux rouges).
- **Financeur absent de Grands programmes : information, pas écart** (01/12/2026, Antoine : « le truc en orange, c'est forcément dans les projets à régler ? pas dans ceux qui seront écrits ? ») : dans la confirmation « Écrire dans Grist », le message n'est plus orange (l'orange est réservé aux cases à régler) ; il dit pour chaque financeur combien de lignes OPE et de projets **écrits** restent sans ce bailleur (`plan.bailleursManquants`, les projets « À régler » n'y sont pas), que l'écriture n'est pas bloquée, et comment le noter : ajouter le financeur dans Grands programmes, il sera noté au prochain import. Même chiffrage dans le bilan de l'écriture.
- **Régler plusieurs écarts d'un coup** (01/12/2026, Antoine : « « garder Grist pour tout le filtre » bonne idée à dev » ; puis « valider, valider pour toutes les valeurs similaires, et valider pour toute la colonne, avec une confirmation ? »). Dans le panneau d'une case **orange**, sous la liste « Garder Grist / Prendre l'export », un bloc « Appliquer ce choix à » : **ce projet seulement** (d'office), **les N écarts semblables** (même colonne, même valeur dans Grist ET dans l'export), **toute la colonne « X »** (tous les autres écarts de la colonne). Le même « Valider » ; hors « ce projet seulement », une **confirmation en boutons colorés** dans le panneau dit combien de projets sont touchés (« Garder Grist pour 57 projets ? ») avec « Oui, garder Grist pour 57 » (bleu), « Seulement celui-ci » (vert) et « Retour » ; Entrée ne valide pas la confirmation, Échap abandonne tout. **Seuls les projets affichés** sont concernés (le filtre, la recherche et le filtre Financeur délimitent la portée : ce qu'on ne voit pas ne change pas) ; jamais un projet « à confirmer » ou écarté, ni une case déjà tranchée, ni une case rouge (elle demande une vraie valeur). Un seul Ctrl+Z défait tout (étape « Grist gardé pour N projets (colonne) ») ; rien n'est écrit dans Grist avant « Écrire ». La portée est oubliée à chaque case ouverte. Code : `L.bulkConf` / `L.applySide` (logique), `scopeHtml` / `bulkFootHtml` / `applyEdit({confirmed, single})` (page) ; tests `suite-import-ecarts-groupes.js`. **La pastille de statut** de la ligne dit désormais « À régler » (rouge) dès qu'une case est rouge ou orange (comme la puce et le pied de page) ; la nature (ajout, modification, inchangé) passe dans la ligne du dessous.
- **Menu « Colonnes » : une colonne facultative pour chaque élément importé** (01/12/2026, Antoine : « le tableau d'import doit proposer une colonne pour chaque élément importé, pour la transparence et la clarté » ; option choisie : colonnes au choix). Un bouton « Colonnes » dans la barre de filtres (même ligne : aucune ligne de plus ; pastille = nombre de colonnes cochées) ouvre un menu à cases : **Description UB Invest**, **Commentaire UB Invest** (par OPE), **Commentaire ligne OPE** (ce qui sera écrit dans `Commentaire_ligne_OPE` de Projets : le commentaire saisi et la note des dates, à la suite de l'existant), **Bailleur** (le financeur de chaque OPE d'après l'export) et **Montants** (attribué, consommé AE/CP, disponible AE/CP de chaque OPE). Chaque entrée affiche le nombre de projets qui ont une valeur. Rien n'est affiché d'office (le tableau reste celui d'avant) ; le choix est retenu dans ce navigateur (`localStorage` `suiviProjetInnovationS:importColonnes`). Les colonnes se posent à **droite** de « Lignes OPE · structure » (les colonnes habituelles ne bougent pas ; le tableau défile à l'horizontale, `min-width` = colonnes fixes + 340 px pour les lignes OPE + largeur des colonnes cochées). **Deux lignes au plus par case** ; un clic la déplie en entier, un second la replie (sélectionner du texte ne la plie pas ; Entrée au clavier). Une **barre bleue** à gauche = cette valeur sera écrite dans Grist ; l'infobulle dit où elle en est (à écrire, remplacera, déjà identique, pas écrit tant que le projet est « À régler »). Code : `EXTRA_COLUMNS`, `colsHtml`, `xcContent`, `xcTd` (page-import-historique.js), styles `.ih-xc` / `.ih-menu-cols` ; tests `suite-import-colonnes.js`. `resetState({ keepColumns: true })` simule un rechargement dans les tests.
- **Postes RH de noms proches : la ligne OPE RH dit dans quel programme chercher** (01/12/2026, Antoine : « une ligne OPE RH par programme, ça peut aider »). L'OPE RH est partagée par tous les postes d'un programme : elle ne désigne pas UN projet (rang 1 inchangé) mais forme un **pool** (`opePool`) : les projets de Grist qui portent la même ligne partagée. Rang 3 (nom) : les projets du pool décident et passent en tête des pistes ; un projet qui porte une AUTRE ligne OPE RH sans porter celles de l'export (autre programme) n'est plus proposé ; un projet sans aucune ligne RH reste une piste. Rang 2 : un N° décision cité par plusieurs postes est départagé par la même ligne OPE (« sûr »). Un nom seul reste « à confirmer ». Sans ligne partagée connue de Grist, rien ne change. Tests : `tests/suite-import-rh-pool.js`.
- **Ordre des OPE neutre** (30/11/2026, Antoine : « « InnovationS en OPE 1 » ça ne veut rien dire et ça me fait peur : OPE 1, 2… ne sont pas des types d'OPE, c'est juste la première (le cas général), et si plusieurs OPE, 2, 3… aucun élément par défaut, l'ordre est globalement random »). Un rang n'a **aucun sens** : l'ordre par défaut est chronologique (`DEFAULT_RANK_MODE = 'date'`, la plus ancienne en OPE 1), jamais selon le financeur ; le financeur se lit dans « Bailleur ».
  Les modes `innovations` et `single` restent dans le code (tests) mais la page ne les propose pas.
- **Écriture partielle** (30/11/2026, Antoine : « oui, écriture partielle » ; puis « je clique sur Écrire 186 projets, ça ne fait rien ? »). « Écrire » n'est plus bloqué par le rouge : il écrit les **projets prêts** et ne touche pas ceux qui restent à régler
  (`planFromTable` les met déjà de côté, `notReady`). Le pied de page le dit (« 23 projets à régler ne seront pas écrits »), la fenêtre de confirmation aussi (« 23 projets restent à régler : ils ne sont pas écrits… envoi ouvert »), la case « J'ai relu le tableau »
  reste obligatoire, et le bandeau d'après (« ✓ Écrit ») rappelle ce qui reste. **Tant qu'un projet reste à régler, l'envoi (`Import_Lots`) reste « À valider »** (`write()` ne valide les lots que si `table.todo === 0`) : il se valide à l'écriture qui termine
  le tableau. Un projet resté à régler garde son choix « nouveau projet ». « Écrire » est grisé seulement quand rien n'est prêt ; **un bouton inactif se voit inactif** (`.ih-root .btn:disabled`, le bleu plein ne changeait pas) et son infobulle donne la raison.
- **Champ de recherche des longues listes** (30/11/2026, Antoine : « il me faut un champ de texte pour sélection dynamique sinon impossible à trouver »). Composant `js/components/search-select.js` (`SearchSelect`, cousin de `FilterCombo` mais à **choix unique**) : il « améliore » un `<select>` **15/12/2026 (variante champ, hors import)** : `data-ss="closed" data-ss-variant="field"` ou `SearchSelect.field(select, { placeholder, min })` donne un champ de formulaire ordinaire (libellé choisi + flèche, liste en surimpression, ouverte vers le haut en bas d'une fenêtre) ; taper ne change rien, Entrée ou un clic choisit, Échap et un clic ailleurs rendent la valeur d'avant ; `data-ss-pin` garde « + Créer… » affiché ; `reload`/`destroy` après un `innerHTML` des options. Utilisé par la To Do, les modèles Publipostage+, les correspondances de l'import, les co-financements ; les références à une table passent par `PosteModal.searchableRefSelect` (« Installée chez », tutelles). Garde-fou : `tests/suite-listes-recherche.js`.
  portant `data-ss` (ajouté par `listbox`/`closedList` dès 10 valeurs) ; le `<select>` reste la source de vérité (valeur, `change`), le champ filtre ses options en direct (tous les mots, sans casse ni accents), choisit la première proposition (Entrée = Valider, ↑/↓ = proposition
  suivante, Échap = abandon de la recherche puis annulation du panneau). Liste « open » (tous les projets de Grist : acronyme, nom, type ; projet parent) ou « closed » (une ligne ; structures, programmes, statuts). « Autre projet… » ou « ligne fille » choisi : le champ prend le focus.
  **Structures** : le nom complet de `Structures.Nom_Complet` suit l'acronyme (« CRPP — Centre de Recherche Paul Pascal ») dans la suggestion, la liste, le message « proche : … » et la recherche ; la valeur écrite reste l'acronyme.
- **« Reversé à » sur les lignes OPE de reversement** (30/11/2026, Antoine : « tous les OPE liés à des conventions de reversement auront deux valeurs : installées à la DR (ou à la DIESE), puis versées au partenaire de la convention ; une colonne de plus pour clarifier les liens ? » → oui).
  Colonne **`Lignes_OPE.Reverse_a`** (« Reversé à », `Ref:Structures`, colonne affichée Acronyme, description pour la bulle d'aide), **créée par le widget** juste avant la première écriture qui en a besoin (`ensureReverseColumn`, comme les montants) ; `installe_chez` n'est jamais touchée.
  Une ligne OPE est « de reversement » (`isReversementLine`) quand `Type_ligne_OPE = Reversement`, ou, **sans type**, quand son projet a `Convention_de_reversement` coché ; un type RH ou Projet l'emporte. Pour une telle ligne **déjà dans Grist**, la structure de l'export (qui cite le partenaire)
  n'est **pas un écart** si elle est égale à « Installé chez » **ou** à « Reversé à » ; différente des deux, connue de Grist et « Reversé à » vide : le partenaire est **proposé en bleu** et écrit dans « Reversé à » à « Écrire » (avec l'ancienne valeur pour l'annulation du lot) ;
  « Reversé à » rempli avec une autre structure : l'écart orange reste. Structure d'export inconnue : anomalie comme avant. Une correction faite à la main sur la structure est respectée. La puce de la ligne montre « DR → SCPO — nom complet » (bleu = à renseigner) et le panneau de la case donne « Reversé à » parmi ses faits.
  Pas encore fait (hors de l'import) : saisir « Reversé à » dans la modale OPE, le lire dans Installation des fonds et le Dashboard (partenaire d'une OPE de reversement).
- **Plusieurs lignes dans le même rang OPE** (30/11/2026, Antoine, projet « AMI Science Po - Entreprendre aux Suds » : OPE-2026-0258 et OPE-2026-0259 toutes deux « OPE 1 », structure BSA dans Grist / Science Po dans l'export : « OPE 2 à rajouter, ou structure affectée à la mauvaise OPE ? »). Un rang (OPE 1 à 4) est une
  **colonne de Projets** (`Ligne_OPE`, `Ligne_OPE_2`…) qui peut contenir plusieurs lignes ; les deux étaient donc bien dans le même rang, sans que rien le dise. La puce affiche maintenant « **OPE 1 · 2 lignes** » (survol : la colonne et les autres N° OPE), et le panneau d'une structure liste « **OPE du
  projet dans Grist** » (rang · N° OPE · structure) et « **OPE du projet dans l'export** » (N° OPE · structure), la ligne ouverte en gras, dès que le projet a plusieurs OPE (`line.gristLines`, `line.slotMates`). L'import ne range ni ne déplace jamais une ligne d'un rang à l'autre (aucune action « ranger en OPE 2 » à ce jour) ; l'écart de structure
  garde ses deux choix (garder Grist / prendre l'export).
- **Zone au-dessus du tableau réduite** (30/11/2026, Antoine : « ça prend 1/3 de l'écran avant d'accéder au tableau quand je fais mes reprises »). Toujours : l'en-tête du widget tient sur une ligne
  tant que cette page est affichée (`body:has(#view-import-historique…)`, la pastille « S » seule sous 1300 px), les précisions des onglets (« totaux par OPE ») passent en infobulle sous
  1400 px, et le message vert **« Brouillon retrouvé »** devient un message flottant (`result.floating`, `.ih-info-toast`, 12 s, ✕) au lieu d'un bandeau qui pousse le tableau. À la
  demande : bouton **▴ Réduire / ▾ Afficher** dans la barre (`#ih-compact`, classe `is-compact` sur `#view-import-historique`) : plus d'en-tête du widget, de puces ni de compteurs
  (sauf l'avertissement « non enregistré dans Grist »), il ne reste que la barre et le tableau. Retenu dans **ce navigateur** (`localStorage`, `suiviProjetInnovationS:importReduit`),
  pas par utilisateur Grist ; sans effet sur l'onglet BO ni avant l'arrivée des lignes (le bouton n'y est pas).
- **Structure inconnue : « + Créer la structure »** (30/11/2026, Antoine : « un moyen de créer la structure, quitte à faire apparaître une modale dédiée »). Dans le panneau d'édition
  d'une structure inconnue de Grist, le bouton ouvre la fenêtre de l'Annuaire (`StructureModal.ask({ initialName, tutelle })`, `js/components/structure-modal.js`) préremplie avec le libellé de
  l'export (un mot court = acronyme, sinon nom complet) et la tutelle retrouvée par la colonne Établissement de l'export (`ope.etablissement`, comparée à `Etablissements`). La structure est
  enregistrée dans `Structures` par la fenêtre elle-même, à son bouton « Créer la structure » (seule écriture immédiate de la page, voulue) ; puis `readGrist()` + `analyse()` relisent Grist, la
  case retrouve la structure (ou, si le libellé saisi diffère, prend l'acronyme créé comme choix annulable) et le message « Créé dans Grist : structure « X » » s'affiche. Fenêtre fermée
  sans enregistrer : le panneau reste ouvert, rien n'est écrit.
- **Rapprochement : un acronyme passe-partout ne rapproche jamais** (30/11/2026, ligne #155 « Projet 24 heures de l'innovation X Keolis » rapprochée du projet test « NomProjetTest » à
  90 % parce que son acronyme est « [projet] » et que le mot « projet » est dans le nom de l'export). `isGenericAcronym` : un acronyme entre crochets (modèle non rempli) ou réduit à un
  mot courant (`projet`, `test`, `nom`, `acronyme`, `exemple`, `tbd`…) est ignoré (`nAcr` vide) ; le projet reste retrouvé par ses N° OPE, ses N° de décision ou son nom.
  La recherche de la page porte aussi sur le nom du projet de Grist rapproché (taper « NomProjetTest » liste tout ce qu'il attire).
- **Statut d'un projet existant : « valeur de Grist, inchangée »** (30/11/2026, Antoine s'étonnait d'un « En attente des dispo des fonds » sur un projet de 2024). L'import ne propose un
  statut que pour un projet CRÉÉ (selon la date de fin) ; sur un projet de Grist, la case montre la valeur de Grist (« En attente des dispo des fonds » est le statut par défaut de la
  modale projet) avec la mention et l'info-bulle, et ne l'écrit jamais.
- **Réattributions regroupées sous leur projet** (26/11/2026, demande d'Antoine ; **affichage seulement, rien n'est écrit dans `Projets`**) : le script
  ajoute à chaque ligne d'export une colonne **« Détail des décisions »** (JSON compact `[{"n":"n° de décision","d":date,"a":montant,"s":statut}]`, une
  entrée par décision de la ligne projet × financeur × OPE). Le widget la lit (`parseDecisions`, tolérant : JSON illisible, tableau absent ou date
  manquante n'empêchent rien), **crée la colonne** dans `Import_Financements` à l'ouverture de la page et **ajoute lui-même le champ** au formulaire
  du script (un formulaire créé avant la colonne est mis à niveau à l'ouverture : `ImportForm.syncFields` ajoute un champ pour chaque colonne voulue
  qui n'en a pas, placé avant le bouton d'envoi, sans rien retirer ni déplacer, rejouable sans effet, publié ou non ; mise en page illisible : rien
  n'est écrit, la boîte « Formulaire du script » dit quel champ ajouter à la main). Seule étape de la personne : un `git pull` du dépôt du script. Les décisions sont triées par date : **la première est la décision initiale**, rappelée en petit sur la
  ligne du projet (« décision initiale n° · date · montant ») ; **chacune des suivantes est une ligne décalée sous le projet** (connecteur, nature,
  n° de décision, date, OPE, montant). La **nature est proposée** : montant en plus → **Réattribution** (« + N € ») ; accepté sans montant →
  **Prolongation à qualifier** (« 0 € · à qualifier ») ; décision non acceptée → **Ignorer** (grisée). Antoine la change dans la liste de la ligne ; le
  choix va dans le brouillon de tri (clé = projet | OPE | n° de décision), jamais dans « J'ai relu le tableau », et revenir à la proposition l'efface.
  Mode actuel : **« signalée seulement »** (aucune ligne créée dans `Projets`). L'interrupteur **« Masquer / Afficher N réattributions »** est dans le
  menu ⋯ Outils (le bandeau de filtres reste sur une ligne) et n'apparaît que si l'export contient des décisions ; la recherche trouve aussi un projet
  par un n° de décision. Pour une OPE partagée (RH), chaque projet affiche ses propres décisions (celles de ses lignes d'export), pas celles des autres projets de l'OPE. Sans la colonne (ancien
  export), la page est identique à avant. **Pas fait, en attente de la réponse d'Antoine (carte « nouveau n° de décision »)** : créer les lignes de
  modification dans `Projets` (parent = projet d'origine, même OPE, `Reattribution_montant`). Code : `parseDecisions`, `decisionKind` dans
  `js/pages/import-historique-logic.js` ; `childRowsHtml`, `kidsLinkHtml` dans `js/pages/page-import-historique.js`.
- **Validation** : « Écrire » passe en `Valide` les envois du tableau (photo du contrôle, `Absentes` = lignes disparues), les validés d'avant en
  `Remplace`, et en `Remplace` un envoi plus ancien encore à valider qui n'a plus aucune ligne comptée.
- **Formulaire** (boîte « Formulaire du script ») : créé par un clic sur une page neuve de Grist (`CreateViewSection`), sans les champs techniques
  `Cle_ligne` et `Exporte_le`, **non publié** ; publié seulement après la case d'accord (mêmes écritures que le bouton Publier de Grist : une ligne
  `_grist_Shares`, le partage de la page, `shareOptions` de la section) ; dépublié par un clic (`shareOptions` vidé). Le widget ne connaît jamais le
  lien (la clé n'est lisible nulle part) : la personne le copie (Partager → Copier le lien) dans `grist.txt` du script. Si les métadonnées ne se
  lisent pas, aucun formulaire n'est créé à l'aveugle.
- **Import BO : détail des dépenses FD02** (onglet BO, une fois par mois ; **codé mais à reprendre plus tard, après la fin de l'import UB Invest et de la reprise de l'historique** : décision d'Antoine, 24/11 ; code : `js/pages/import-detail-logic.js`) : le fichier Excel « Consommation
  détaillée AE » se choisit dans la page (lecture locale, rien ne part avant « Écrire »). Titre en ligne 3 (« Données au JJ/MM/AAAA »), 28 colonnes
  dont 4 vides, reconnues par leur intitulé, pas par leur place ; un fichier d'un autre format est refusé avec la raison. Les lignes alimentent
  **directement** `Depenses_OPE` (pas de table d'arrivée) : une ligne par objet de gestion, clé = exercice + N° OPE + type d'objet + N° EJ + nature
  + sous-SO + code analytique + destination (doublons numérotés `#2`, `#3`). Comparaison avec l'existant : nouvelles, modifiées (avant → après),
  inchangées ; **rien n'est jamais supprimé** (un fichier partiel n'efface pas le reste, un fichier cumulatif ne duplique rien). Un N° OPE du fichier
  absent de `Lignes_OPE` est signalé : ses dépenses sont écrites « sans projet ». « Écrire » ajoute une ligne `Import_Lots` (`Détail`, `Fichier`,
  `Valide`) et journalise avant / après dans `Import_Journal` : le lot s'annule comme les autres (lignes ajoutées retirées, valeurs rétablies).
  La table `Depenses_OPE` et ses colonnes manquantes sont créées par le widget si besoin (le Dashboard la crée aussi à sa première ouverture).

## Dernière page ouverte (12/11/2026)

Le widget revient sur la dernière page ouverte (Dashboard, Finance V2, Projets, Administratif, Installation des fonds, To Do,
Instances, Annuaire) après un rechargement (Ctrl+Maj+R), une fermeture/réouverture ou un changement de page dans Grist. Avant, il
repartait toujours sur le Kanban. Code : `js/app.js` (section « Dernière page ouverte »).

- **Où (changé le 17/12/2026, audit M1)** : dans le navigateur seulement, `localStorage` clé `suiviProjetInnovationS:lastView` = `{"view":"view-todo"}`, écrite
  tout de suite à chaque changement de page. **Plus rien n'est écrit dans Grist** : avant, une écriture `Preferences_Widget.Page_courante` à chaque clic
  remplissait l'historique du document au nom de la personne (colonne auto-créée, `saveViewToGrist`). Conséquence assumée : la page retenue l'est par navigateur,
  plus par utilisateur d'un appareil à l'autre. Une valeur `Page_courante` déjà dans Grist (versions d'avant) sert seulement de repli quand le navigateur n'a
  rien retenu ; la colonne n'est plus créée ni mise à jour. La copie sert aussi à afficher la page retenue **avant** la fin de la lecture des tables (pas d'éclair du Kanban).
- **Quelles pages** : toutes celles qui ont un bouton `.nav-btn[data-view]` dans la barre — une page ajoutée à la barre est
  donc retenue sans rien toucher. Les écrans passagers (fiche projet, Rédaction) ne le sont pas : après un rechargement
  depuis la Rédaction, on retrouve Administratif. Une valeur inconnue (page supprimée, texte illisible) est ignorée : Kanban.
- **Instances** : page retrouvée = `InstancesPage.open()` appelé au démarrage (elle ne chargeait ses données qu'au clic sur
  la barre). L'instance affichée est déjà retenue séparément (`Inst_instance`).
- **Sous-menus** (12/11/2026) : chaque page retrouve aussi son onglet / son étape — Administratif : Notifications ou
  Conventions (`Admin_onglet_actif`, auto-créée, seul l'onglet est écrit au clic ; avant ce jour il n'était pas retenu) ;
  To Do : onglet et vue (`Todo_onglet_actif`, `Todo_vue`) ; Installation des fonds : lieux actifs et zones dépliées (`Install_lieux`, `Install_plus`) ; Instances :
  instance, séance, étape (ODJ, Invités, CR…) et vue (`Inst_*`). Non retenu : l'affichage tableau / cartes d'Administratif.
- **Sous-pages du Dashboard** (07/12/2026, point 10 d'Antoine : « quand on refresh on revient sur le bon sous-menu, pas toujours sur Dashboard ») :
  l'import UB Invest et le contrôle de gestion, qui ne sont pas des onglets de la barre, sont retenus de la même façon (même colonne, même copie
  locale). Valeur : `view-import-historique`, `view-controle-gestion:montants` ou `view-controle-gestion:structure` (le contrôle porte sa vue ;
  une vue inconnue = la vue par défaut, une page inconnue = Kanban). Au rechargement, le **Dashboard s'affiche d'abord** (leurs données ne sont
  pas lues, comme pour toute page), puis la sous-page s'ouvre (`open()`) **une fois toutes les tables lues** (`openPendingSubPage`, js/app.js).
  Un clic sur la barre, le sous-header ou une flèche pendant la lecture est un choix de la personne : la sous-page n'est alors plus rouverte.
  La vue Montants / Structure est retenue en regardant le clic sur `[data-cg-view]` (aucune modification de la page). Non retenu : l'onglet
  UB Invest / BO de l'import, les dossiers ouverts, la ligne ouverte « sur un dossier » de l'import. Tests : `tests/suite-navigation.js`
  (« Sous-pages du Dashboard retrouvées au rechargement »).
- Limite connue : comme les autres préférences, la ligne est propre à un navigateur (id de ligne en cache) ; vider les
  données du site fait repartir sur le Kanban.

## Ouvrir une page dans un nouvel onglet (30/11/2026, étendu à TOUTE entrée de navigation le 08/12/2026)

Clic molette, Ctrl+clic, Cmd+clic ou Maj+clic sur **n'importe quelle entrée de navigation** : un bouton de la barre (Finance, Projets,
Administratif, Instances…), une entrée du sous-header Finance (Dashboard, Import UB Invest, Contrôle de gestion, OPE, Plan d'engagement,
RH, et sa copie dans la barre du contrôle), un onglet ou une vue d'une page (UB Invest / BO, Montants / Structure, Notifications /
Conventions, Personnes / Postes, filtres OPE, étapes d'une séance…) : la même page, sous-page et onglet s'ouvrent dans un nouvel onglet
du navigateur, sans quitter la page de l'onglet courant. Un clic simple navigue comme avant. Code : `js/core/new-tab.js` (module
`NewTab` : registre des entrées, demande `{ view, tabs }`, `targetOf`, `applyTabs`) et `js/app.js` (clics en capture sur le document,
infobulle au survol, reprise de la demande au démarrage : `openRequestedView`, `applyPendingTabs`).

- **Le registre** : une entrée de navigation est reconnue par `NewTab.controlSelector()` = `.nav-btn[data-view]`, `[data-subnav]` et un
  sélecteur par onglet inscrit : `NavHistory.TAB_GROUPS` (partagé avec les flèches ‹ ›) + `NewTab.EXTRA_TABS` (`{ view, attr, within? }`).
  **Un onglet neuf s'y inscrit dans le même commit** ; les fenêtres (`WINDOW_SELECTOR` : fiche projet, diagnostic, aide) sont exemptées.
- **Ce que le nouvel onglet retrouve** : la page (une sous-page s'ouvre comme au rechargement : Dashboard d'abord, puis `open()` une fois
  les tables lues), la vue du contrôle de gestion (dans l'adresse de la page : `view-controle-gestion:structure`, choisie AVANT l'ouverture),
  puis les autres onglets, cliqués une fois la page dessinée (`applyTabs` attend le bouton jusqu'à 6 s, ne ramène jamais une personne déjà
  repartie ailleurs). Un onglet ou une page inconnus sont ignorés : la page s'affiche quand même.
- **Garde-fous** : `tests/suite-new-tab-balayage.js` (registre, clics sur chaque onglet inscrit et chaque entrée du sous-header, démarrage du
  nouvel onglet, balayage du code : tout `role="tab"`, classe `…-tab`, `data-…-tab` / `data-…-view` doit être inscrit) et le **parcours**
  (kind `nouvel-onglet` : onglets réellement affichés, Ctrl+clic, puis une entrée de chaque sorte suivie jusqu'au nouvel onglet).
  Le mesureur du parcours (`__navState`, `__waitSettled` de `tests/parcours/audit-dom.js`) ne compte que la page affichée, l'onglet de la barre et les entrées AFFICHÉES, et attend la fin du
  pré-rendu des pages cachées (`staleViews`, `scheduleIdleRenders` de `js/app.js`) : sans cela, le Dashboard caché qui se redessine 24 à 93 ms après un Ctrl+clic passait pour une navigation
  (échec intermittent du 08/12/2026, 2 parcours complets sur 5 ; jamais sur une page seule). Tests : `tests/suite-parcours-mesure-nouvel-onglet.js`.

- **Pourquoi pas un lien vers le widget** : il tourne dans une iframe de Grist ; son adresse seule (github.io) n'a plus l'API Grist.
  Le nouvel onglet est la **page Grist qui affiche le widget**.
- **Dire au nouvel onglet quelle page ouvrir** : l'adresse (et son `#hash`) de la page Grist n'est pas lisible par le widget (autre
  origine). L'onglet d'origine dépose donc une demande dans le `localStorage` du widget (`suiviProjetInnovationS:openRequests`, partagé
  entre les onglets du même site Grist) ; le widget du nouvel onglet la reprend au démarrage, l'efface, affiche la page (qui
  remplace la dernière page retenue, voir ci-dessus) et écrit un accusé (`suiviProjetInnovationS:openAck`). Une demande expire en
  30 s ; l'onglet qui l'a déposée ne la reprend jamais (rechargement de l'onglet d'origine).
- **Connaître l'adresse de la page Grist** (rien d'officiel, dans l'ordre) : (a) `document.referrer` quand le navigateur l'envoie en
  entier ; (b) l'adresse saisie une fois par la personne (`suiviProjetInnovationS:gristPageUrl`) ; (c) déduite de
  `getAccessToken().baseUrl` (`…/o/<équipe>/api/docs/<docId>`) + origine du parent + numéro de page (`/p/<n>`) de la section
  personnalisée dont l'adresse est celle de ce widget (`_grist_Views_section.parentId`) : `<origine>/o/<équipe>/<docId>/_/p/<n>`.
  La recherche ne se fait qu'au premier survol de la barre (aucune lecture de plus au démarrage) ; une adresse déduite qui a
  marché est mémorisée.
- **Jamais d'échec silencieux** : si l'adresse est introuvable, un dialogue demande de la coller (une fois par navigateur) ; si le
  nouvel onglet ne rend pas d'accusé dans les 20 s (adresse fausse, ouverture bloquée), un message cliquable propose de la corriger.
- Non vérifié en réel (pas d'accès à Grist) : l'adresse déduite (forme `/_/p/<n>`, numéro de page = id de la vue) et l'envoi du
  referrer complet par le navigateur.

## Références plutôt que texte (30/11/2026)

Règle d'Antoine : une colonne qui désigne une entité (instance, personne, modèle, programme, structure…) est une **référence**, jamais un libellé ni un numéro écrit en texte.
L'inventaire des colonnes encore en texte est dans `audit-grist/references-vs-texte/inventaire-2026-11-30.md` (dossier du projet) ; trois groupes simples sont faits.

| Colonne | Avant | Maintenant |
| --- | --- | --- |
| `Preferences_Widget.Inst_instance` (dernière instance ouverte) | Text : le numéro de la ligne écrit en toutes lettres | `Ref:Instances` (colonne affichée `Instances`), écrite comme un nombre (0 : aucune) |
| `Preferences_Widget.Todo_personne` (« C'est moi » de la page To Do) | Text : le numéro de la fiche | `Ref:Annuaire` (colonne affichée `nom_et_Prenom`), écrite comme un nombre (0 : personne) |
| `Instances.Modele_invitation`, `Modele_invitation_specifique`, `Modele_CR`, `Modele_notification`, `Modele_courrier_notification` | Text : le nom d'un modèle Publipostage+ | `Ref:Publipostage_Templates` ou `Ref:Publipostage_Modeles` (selon la version de Publipostage+ : la table qui existe, la nouvelle d'abord), colonne affichée `Name` / `Nom` |

**Conversion en place** (`CoreGrist.convertToReference`) : une colonne déjà créée en texte est convertie au chargement (préférences, au démarrage) ou à l'ouverture de la page Instances (modèles), sans perdre sa valeur
(`ModifyColumn` du type puis `BulkUpdateRecord` des valeurs rapprochées, puis réglage de la colonne affichée). Une seule tentative par colonne et par session ; jamais d'exception.
- **Préférences** (`lenient`) : un identifiant qui ne correspond plus à aucune ligne est vidé (l'oubli est sans conséquence).
- **Modèles** : un nom qui ne correspond à **aucun** modèle (exact, sinon sans tenir compte des majuscules quand un seul convient) **bloque la conversion de sa colonne** : rien n'est écrit, un message dit quel nom corriger, la colonne reste du texte
  et la conversion se refait à l'ouverture suivante. Les autres colonnes sont converties.
- Sans droit de structure (ou métadonnées illisibles), la colonne reste du texte et **tout le code sait encore la lire et l'écrire** : lecture par la forme de la valeur (un nombre est un identifiant), écriture selon le type connu (`CoreGrist.columnType`).
- Le reste de la page Instances manipule toujours des **noms** de modèle : `InstancesData.buildModel` traduit l'identifiant en nom (la table des modèles est lue avec les autres quand une colonne est une référence),
  `InstancesData.modelWriteValue` traduit le nom en identifiant à l'écriture (un nom qui n'est aucun modèle est refusé par un message : une référence ne retient pas un texte inconnu).
- Une colonne créée par le widget quand la table cible existe est **directement** une référence ; la colonne affichée est réglée à la création.

Restent volontairement en texte : la zone de transit `Import_Financements` et les clés `Lot` (écrites par le script d'envoi), `Depenses_OPE.Code_operation`, la table plate `Export_VP` (lue par Sync+), les préférences de filtres (qui retiennent
des libellés). `Lignes_OPE.Bailleur` et `Projets.Bailleur[_n]` suivent le fil de l'import UB Invest. Voir l'inventaire pour les raisons.

## Écarts entre le code et le schéma

L'export `docs/grist_structure` est conforme : les huit tables existent et toutes les
colonnes que le widget manipule y figurent.

### 1. Les trois colonnes 2029 sont encore des formules côté Grist (dépendance externe)

`project-modal.js` construit sa grille budgétaire sur les années 2026 à 2029 et envoie
`c2029_M10_Fonctionnement`, `c2029_M20_Investissement` et `c2029_M30_Personnel` dans
chaque `AddRecord` / `UpdateRecord` — jamais les colonnes de total (`Total_2026`…
`Total_2029`, `Montant_attribue_Total`), qui restent recalculées en direct côté JS
(`updateFinancialTotals()`) et ne sont jamais poussées vers Grist. C'est le comportement
voulu (confirmé le 18 septembre 2026) : seules les 3 masses de données par année
partent vers Grist, jamais un total qui est une formule.

Mais dans le schéma actuel, `c2029_M10_Fonctionnement`, `c2029_M20_Investissement` et
`c2029_M30_Personnel` sont eux-mêmes déclarés comme formules
(`def c2029_M10_Fonctionnement(rec, table): return None`), au même titre que
`Total_2029`. Grist refuse une écriture sur une colonne formule : tant que ces trois
colonnes ne sont pas converties en `Numeric` côté Grist, l'enregistrement d'un projet
échoue dès que l'utilisateur touche au budget 2029. Rien à corriger côté widget ici — la
conversion des colonnes est une action Grist, pas un changement de code.

### 2. `Ligne_OPE` — corrigé le 18 septembre 2026

`Projets.Ligne_OPE` est déclarée `grist.ReferenceList('Lignes_OPE')`. Le widget
la traitait comme une référence simple : il écrivait un identifiant numérique au lieu du
format `['L', id…]` attendu, et à la relecture `setRef()` recevait un tableau dont il
lisait `.id`, ce qui laissait le champ vide même quand une ligne OPE était rattachée.
`setRef()` déballe maintenant le tableau à la lecture et `collectFields()` pousse le
même format que `Partenaire_s_convention_reversement` (`['L', id]` ou `['L']` à vide).

### 3. Champs référence : texte libre bloqué au blur — corrigé le 18 septembre 2026

Les champs référence de la modale projet (`Porteur_1/2/3`, `VP_porteur_signataire_notif`,
`Accompagnateur`, `Instance_ratachee`, `Ligne_OPE`) et le champ Poste de la fiche
Personne laissaient du texte tapé affiché même sans clic sur une suggestion : l'id
interne restait vide mais le champ semblait renseigné, et rien n'empêchait de croire
qu'une valeur libre serait enregistrée. Au blur, si aucune suggestion n'a été
sélectionnée, le champ est maintenant vidé : seul un objet réellement choisi dans la
liste peut être poussé vers Grist.

### 4. `Conventions_statut` redéfini à 4 étapes — la formule `Statut_Macro` reste à aligner côté Grist (29 septembre 2026)

Les étapes de `Projets.Conventions_statut` sont désormais « 1) Convention en redaction »,
« 2) Convention en relecture », « 3) Convention en signature » et « 4) Convention signée
de toutes les parties » (avant : 5 étapes, dont « 5) Convention signée de toutes les
parties »). Le widget accepte encore les anciens libellés en lecture et n'écrit que les
nouveaux ; le classement du Kanban compare le libellé sans son numéro.

En revanche la formule Grist `Statut_Macro` (export `docs/grist_structure`) compare encore
`rec.Conventions_statut` au littéral `"5) Convention signée de toutes les parties"` : tant
qu'elle n'est pas mise à jour vers `"4) …"`, un projet à convention signée reçoit le
libellé de convention comme `Statut_Macro` ; depuis le 08/12/2026 il n'« disparaît » plus : il tombe dans la colonne « À classer »
(voir la section « Kanban : la colonne À classer » en bas de ce fichier). Action Grist (les
formules ne sont jamais écrites par le widget), pas un changement de code. Les colonnes
`next_step`, `Transmise_signee_au_porteur_le` et `Lien_convention` (page Administratif,
onglet Conventions) ne figurent pas non plus dans l'export ; le widget déduit leur table
(`Projets` par défaut, sinon la fiche `Notifications` du projet) des colonnes chargées.

### 5. Date de début du projet et code d'urgence (page Administratif, 1er octobre 2026)

`Projets.Date_debut_Projet` (Date, déjà documentée) est affichée en lecture seule sur les
cartes Notifications (avec les badges) et Conventions (sous l'acronyme) ; colonne vide : rien
ne s'affiche. La couleur dépend de l'écart en jours entre aujourd'hui (jour calendaire local)
et la date, avec des seuils propres à chaque onglet :

| Couleur | Notifications | Conventions |
|---|---|---|
| rouge | date passée, ou début dans moins de 7 jours | date passée, ou début dans moins de 14 jours |
| orange | 7 à 21 jours | 14 à 29 jours |
| neutre | 22 à 60 jours | 30 à 60 jours |
| vert | plus de 60 jours | plus de 60 jours |

Étape terminée (Archivée, Convention signée) : date visible mais neutre. Les seuils sont dans
`URGENCY_RULES` (`js/pages/page-administratif.js`). Aucune écriture dans Grist.

### 6. L'onglet Conventions ne liste que les projets avec une convention (1er octobre 2026)

`Conventions_statut` vaut « Convention en redaction » par défaut pour TOUTE ligne de `Projets`
(`_default_Conventions_statut`), convention ou non. L'onglet Conventions de la page
Administratif ne retient donc que les projets dont `Convention_de_reversement` est coché, comme
le Kanban Projets et la formule `Statut_Macro`. Décocher la case retire le projet de l'onglet
(son statut de convention est conservé et reparaît si on recoche).

### 7. Onglet Conventions : volet automatique, transmission au porteur, responsables, dernière action (3 novembre 2026)

**Barre de signature (30 novembre 2026).** Chaque signataire (UB, partenaire 1, partenaire 2) a une barre
découpée en 3 segments étiquetés, **Relu / Signature / Signé**, à la place de l'ancienne pastille qu'il fallait
cliquer trois fois. Un clic sur un segment vide le remplit (avec ceux d'avant, si on saute une étape) ; recliquer
un segment rempli le retire avec tous ceux à sa droite. Les valeurs Choice écrites restent celles de Grist, sans
reformulation : `Non relu` (barre vide), `Relu`, `en cours de signature`, `Signé` (colonnes
`convention_statut_UB`, `convention_statut_partenaire_1/2`).

**Volet automatique.** Chaque clic sur un segment de la barre d'un signataire
écrit le statut de signature ET `Projets.Conventions_statut` dans la même `UpdateRecord` ; la carte
change donc de volet sans glisser-déposer. Règle : tous les signataires « Signée » → « 4) Convention
signée de toutes les parties » ; sinon le volet suit le signataire le plus avancé (relecture, puis
signature). Un clic qui fait avancer ne recule jamais une carte placée plus loin à la main ; un clic
qui fait reculer ne la fait jamais avancer ; le glisser-déposer reste possible.
`convention_statut_UB/partenaire_1/partenaire_2` et `Conventions_statut` sont donc écrites ensemble.

**Volet « Convention en cours » (30 novembre 2026).** Cinquième volet de l'onglet Conventions, **calculé** : une
convention « signée de toutes les parties » reste dans ce volet tant qu'elle n'a pas été transmise au porteur
**par e-mail ET sur papier** ; dès que `Transmise_signee_au_porteur_le` et `Transmise_signee_au_porteur_papier_le`
sont toutes deux datées, la carte passe dans « Convention en cours » (message « ACRONYME → Convention en cours »).
Effacer une des deux dates la ramène dans « signée de toutes les parties ». Ce n'est **pas** une valeur de
`Conventions_statut` : rien de nouveau n'est écrit dans Grist, `Statut_Macro` et les formules qui lisent ce statut
ne changent pas. Glisser une carte vers « Convention en cours » (ou de là vers « signée ») n'écrit rien et explique
la règle ; la glisser vers une étape plus ancienne écrit cette étape comme avant. Les cartes des deux volets gardent
la cellule « Signée » + icônes e-mail / papier pour modifier les dates.

**Saisie des dates de transmission.** Un choix fait à la souris (calendrier, « Aujourd'hui », « Effacer »)
est enregistré tout de suite. Une date tapée au clavier l'est à Entrée ou quand on quitte le popover
(clic à côté, Tab) ; Échap l'abandonne : le champ date de Chrome déclenche « change » à chaque segment
complet, taper 15 passerait sinon par le 01. Seules les années 1900 à 2100 sont enregistrées.

**Colonnes.** Deux colonnes sont nouvelles et créées par le widget au premier lancement qui suit la
mise à jour (`ensureAdministratifColumns`, avec une description pour les bulles d'aide) :

| Colonne | Type | Usage |
| --- | --- | --- |
| `Projets.next_step_responsable` | **ReferenceList** → `Annuaire` | personnes taguées sur la prochaine étape, écrite au format `['L', id…]` |
| `Projets.Transmise_signee_au_porteur_papier_le` | Date | date de transmission du document papier au porteur |

Colonnes déjà existantes réutilisées : `Transmise_signee_au_porteur_le` (lue comme la date de
transmission **par e-mail**), `convention_Date_derniere_modification` (affichée et modifiable comme
« Dernière action »), `next_step`, `comentaire_general_Suivi_projet`. Les colonnes de `Notifications`
ne sont pas doublonnées : une colonne déjà présente dans `Projets` ou `Notifications` n'est pas recréée.
Si le widget n'a pas les droits de modifier le schéma (ou si Grist refuse), un message liste les
colonnes à créer à la main ; les cartes restent utilisables sans.

**Réglage Grist conseillé.** Sur `next_step_responsable`, régler « Colonne à afficher » sur
`nom_et_Prenom` pour une lecture lisible dans Grist (le widget résout lui-même les noms depuis
`Annuaire`). La future page To Do filtre sur cette colonne.

### 8. Onglet Conventions : sous-étapes du statut de l'UB (10 novembre 2026)

Sous la pastille de statut de **l'UB uniquement** (jamais sous un partenaire), de petites pastilles
datées suivent l'avancement fin de la relecture puis de la signature. Elles apparaissent selon le statut
de l'UB : « Relu » → *V1 disponible* et *Relu par Hélène & Antoine* ; « en cours de signature » →
*Demande de visa* et *Parapheur envoyé* ; « Non relu » et « Signé » → aucune. Une pastille est grise et
pointillée sans date, bleue avec « jj/mm » une fois datée ; un clic ouvre le même popover de date que la
transmission au porteur (mêmes règles de saisie). Une sous-étape ne change jamais le statut ni le volet :
seule la pastille de statut le fait, et les dates déjà saisies restent quand on change de statut.

Quatre colonnes **Date** sont créées par le widget au premier lancement qui suit la mise à jour (dans
`Projets`, avec une description pour les bulles d'aide ; jamais des formules) :

| Colonne | Sous-étape | Visible quand le statut de l'UB est |
| --- | --- | --- |
| `Projets.convention_UB_v1_le` | V1 disponible | Relu |
| `Projets.convention_UB_relu_le` | Relu par Hélène & Antoine (une seule date) | Relu |
| `Projets.convention_UB_visa_le` | Demande de visa | en cours de signature |
| `Projets.convention_UB_parapheur_le` | Parapheur envoyé | en cours de signature |

Comme pour les autres colonnes de cet onglet, une colonne déjà présente dans `Projets` ou `Notifications`
n'est pas recréée ; si le schéma n'est pas modifiable, le message de démarrage les liste.

### 9. Onglet Conventions : mail « Demande de visa » (17 novembre 2026)

Sur la ligne de la sous-étape *Demande de visa* (statut de l'UB « en cours de signature »), une petite enveloppe
ouvre un brouillon rempli dans la messagerie (`mailto:`), d'après un **modèle e-mail de Publipostage+** (GFS
n'est pas ouvert). Code : `js/pages/visa-mail.js` (logique) et `js/pages/page-administratif.js` (bouton, fenêtre).

- **Lecture seule** : table des modèles de Publipostage+ (lignes de type `email` ; noms d'avant `Publipostage_Modeles` :
  `Nom`, `Contenu`, `Objet`, `Destinataires`, `Cc`, `Cci`, ou noms anglais `Publipostage_Templates` : `Name`, `Content`,
  `Subject`, `To`, `Cc`, `Bcc` — les deux sont lus, voir « Noms de Publipostage+ » plus haut) et table des règles de
  liaison (`Publipostage_LiensTables` ou `Publipostage_TableLinks`). Rien n'y est écrit ; elles ne sont
  lues qu'au clic (aucun appel de plus au démarrage).
- **Modèle retenu par utilisateur** : `Preferences_Widget.Mail_visa_modele` (nom du modèle, pas un identifiant :
  préférence d'écran gardée en texte, à la différence de `Instances.Modele_invitation`, devenue une référence) et `Mail_visa_client` (`zimbra` ou vide), colonnes auto-créées.
  Sans modèle retenu, le premier clic ouvre le choix ; le lien « Mail de demande de visa » de la fenêtre de date de
  *Visa* permet de le changer.
- **Contexte de résolution** : la ligne `Notifications` du projet, puis la ligne `Projets`. Les variables suivent
  Publipostage+ : colonne affichée des références, listes, rebonds `Réf.Colonne`, règles de liaison, dates / nombres /
  booléens, texte avant / après.
- **Limites du mailto** : texte brut (la mise en forme saute), aucune pièce jointe, lien de 1 300 caractères au
  plus. Les conditions, boucles et calculs de Publipostage+ ne sont **pas** rejoués : le widget le signale. Toute
  variable sans valeur, adresse invalide, absence de destinataire ou lien trop long est dite dans une fenêtre avant
  l'ouverture (« Ouvrir quand même » reste possible). Option « Ma messagerie est Zimbra » : mêmes contournements
  que Publipostage+.
- Rien n'est écrit dans `Projets` à l'envoi ; la date de *Visa* reste saisie à la main.

### 10. Onglet Conventions : la convention en PDF, pièce jointe (17 novembre 2026)

À partir de l'étape **« en signature »** (étapes 3 et 4, anciens libellés compris), la cellule du lien
(`Lien_convention`) devient la colonne pièce jointe `Projets.Convention_de_reversement_le_cas_echeant`
(Attachments, déjà dans l'export) : même place sur la carte, aucune ligne en plus. Avant (rédaction,
relecture), le lien reste, puisque c'est le Word partagé pour la relecture. Un lien déjà saisi reste
ouvrable à l'étape de signature (petite icône), rien n'est caché.

Dans la cellule : le nom du PDF (clic = **affichage** dans la visionneuse du widget, voir ci-dessous), une icône de
téléchargement (téléchargement forcé par Grist, sous le vrai nom du fichier), une croix au survol pour **retirer le fichier de la
cellule** (il reste dans les pièces jointes du document), et un trombone pour **joindre** un PDF.
Téléverser = `POST {baseUrl}/attachments?auth=<jeton>` (champ multipart `upload`, droit d'édition requis),
puis écriture `['L', …numéros]` sur la ligne de `Projets` — la liste lue après l'envoi, donc les fichiers
déjà là sont conservés. Seuls les PDF sont acceptés (type ou extension). Le jeton est `readOnly:false` :
un jeton `readOnly:true` est plafonné au rôle Lecteur et ne peut ni lire une pièce jointe réservée aux
éditeurs ni en envoyer une. Code partagé avec la fiche projet : `js/core/attachments.js`
(`CoreAttachments`) ; les noms de fichier (`_grist_Attachments`) ne sont relus que pour un numéro inconnu.
Colonne `Lien_convention` et fiche projet inchangées.

**Retirer un fichier depuis la fiche projet (15 décembre 2026).** Chaque fichier de CHAQUE champ pièce jointe de la fiche
(`[data-cp-attachments]` : Notification signée, Convention de reversement) porte une petite croix grise (`project-modal.js` :
`renderAttachments`, `removeAttachment`). Elle retire le fichier de la cellule (jamais du document), tout de suite, sans
confirmation : `UpdateRecord` sur la ligne (`rowId`) avec la liste restante, par la pile commune (`{ undo: { label } }`). La
ligne devient « nom retiré · Annuler » à la même place (hauteur inchangée) ; « Annuler » est un vrai Ctrl+Z quand ce retrait
est le dernier pas, sinon la liste est réécrite avec le fichier à sa place. La pile ignore Ctrl+Z derrière une fenêtre : la
fiche reprend la touche pour ces seuls retraits (`onAttachmentKeys`). Un refus de Grist s'affiche sur la ligne (raison exacte,
« Réessayer ») : les toasts passent derrière la fiche, rien ne se dit ailleurs. « Enregistrer » n'écrit toujours jamais ces
colonnes. Tests : `tests/suite-modale-pieces-jointes-croix.js`.

**Afficher plutôt que télécharger : visionneuse intégrée au widget.** Une adresse `…/attachments/<n>/download`
de Grist ne s'affiche pas dans le navigateur (`Content-Security-Policy: sandbox`, téléchargement forcé selon
la version, même avec `?inline=1`) ; un `blob:` ouvert dans un nouvel onglet est lui aussi téléchargé quand
le navigateur — ou une règle du poste — est réglé pour télécharger les PDF (cas constaté chez Antoine le
17/11). Le clic sur le nom ouvre donc **une fenêtre du widget** (`js/components/pdf-viewer.js`,
`PdfViewer.open`), sans nouvel onglet : le fichier est lu avec le jeton (`CoreAttachments.fetchBytes`, l'API
répond `Access-Control-Allow-Origin: *` aux origines non Grist, sans cookie : `credentials:'omit'`) et dessiné
par pdf.js, **déjà embarqué** pour l'outil de signature (`signature/vendor/pdfjs`, aucune bibliothèque de
plus). L'API des widgets Grist n'expose pas l'aperçu des pièces jointes de Grist, et GFS est trop lourd.
Pensée pour être légère et immédiate : la fenêtre s'ouvre aussitôt (« Chargement du PDF… »), pdf.js se charge
pendant la lecture du fichier et n'est jamais chargé au démarrage ; la première page est dessinée dès que
possible, les autres sont demandées à l'approche de l'écran (marge de 900 px) et libérées en s'en éloignant
(un PDF de 60 pages ne garde que 2 ou 3 toiles) ; au repos, une fois qu'une carte a un fichier, le module et
le worker (1,4 Mo) sont préchargés (`PdfViewer.preload`, une seule fois). Zoom −/+ (40 à 300 %), « Télécharger »
(adresse Grist, fichier enregistré sous son vrai nom), Échap / croix / clic hors fenêtre pour fermer, focus
rendu au nom du fichier. Pas de texte sélectionnable ni de lien actif. Diagnostic : une lecture refusée
(403/404 = règle d'accès, réseau), un contenu qui n'est pas un PDF ou un PDF illisible affichent leur cause
dans la fenêtre (et dans la console) ; « Télécharger » reste le recours. Mesuré avec un vrai PDF de 12 pages :
fenêtre en ~0,1 s, première page en ~0,3 s (en local).

**Fiche projet (même jour).** Les noms de pièces jointes de la fiche (« Notification signée », « Convention de
reversement (pièce jointe) », onglet Général) s'ouvrent aussi dans cette visionneuse : un écouteur par
conteneur (`wireAttachmentViewer`, `js/components/project-modal.js`) intercepte le clic sur `a.cp-attachment-link`.
Le lien garde son `href` Grist : Ctrl/Cmd/Maj/clic milieu, un fichier dont l'extension n'est pas `.pdf`, ou une
visionneuse absente retombent sur le comportement du navigateur (onglet / téléchargement). Un fichier sans nom
connu (« Pièce jointe #n ») passe par la visionneuse, qui dit si ce n'est pas un PDF. La cellule
(`tableId/colId/rowId`) est relue à chaque ouverture de la fiche (la fiche est réutilisée d'un projet à l'autre).

### 11. Champ référence illisible pour l'utilisateur : « Ligne OPE (id N) non lisible » (24 novembre 2026)

Le widget lit les tables avec les droits de l'utilisateur connecté (`docApi.fetchTable`) : en « voir en tant que » un autre utilisateur, ou
pour un collègue limité par une règle d'accès Grist, une ligne ou une table peut ne pas être renvoyée. Le widget n'a alors aucun moyen de
savoir le numéro ou la structure de la ligne OPE ; l'ancien repli écrivait le numéro de ligne Grist brut (« 17 »), pris pour un numéro
d'OPE. `setRef()` écrit maintenant « Ligne OPE (id 17) non lisible » (« Personne », « Programme », « Structure »… pour les autres
références) avec la raison en infobulle : « droits d'accès ne vous la montrent pas » quand seule la ligne manque, ou « la table
Lignes_OPE n'a pas pu être lue (message de Grist) » quand toute la table est refusée (`CoreGrist.readFailure(table)`, mémorisé à chaque
chargement). La valeur n'est pas touchée : enregistrer le projet réécrit la même référence. Un texte non numérique reste affiché tel quel.
Pour qu'un utilisateur voie « N° à venir · structure » ou le numéro, ses règles d'accès doivent lui laisser **lire la ligne** de
`Lignes_OPE` (colonnes `N_OPE` et `installe_chez` au moins) et la structure dans `Structures`. Le panneau Alt+Maj+D indique les lectures
refusées (« ERREUR »).

### Divergences sans effet

Trois clés lues par le code n'existent dans aucune table ; elles sont toujours suivies
d'un repli valide et n'ont pas d'impact visible :

- `Projets.Progression` — l'alias `Progression` vaut toujours `0` ;
- `Etablissements.acronyme` (minuscule) — `Acronyme` prend le relais ;
- `Suivi_Instance.name` (minuscule) — la formule `Nom` prend le relais.

Enfin, le nom de table `Etablissement` au singulier dans `CoreGrist.TABLE_NAMES` ne
correspond à rien : son chargement échoue et est ignoré.

**Recherche de personnes dans les menus de la page Instances (10/11/2026).** La recherche (invités, présentateurs,
relecteurs, projets…) ignore casse, accents et ponctuation, et chaque mot tapé doit se trouver quelque part (nom,
prénom, e-mail, poste), dans n'importe quel ordre : « jean dupont » trouve « DUPONT-MARTIN Jean-Pierre ».

**Protection contre la perte de saisie dans GFS / publipostage+ (10/11/2026).** Le widget ne recharge jamais la page
Grist (aucun `location.reload`) et ne vérifie plus à chaque ouverture que le schéma est modifiable : la formule de
`Preferences_Widget.Email_utilisateur` n'est réécrite (`ModifyColumn`) que si elle n'est pas déjà `user.Email`.
Quand GFS écrit dans `Suivi_Instance`, la page ne relit (cette seule table) que si la colonne `CR_PDF` est touchée ;
auparavant toute écriture de GFS (enregistrement pendant la frappe) relisait les dix tables de la page. Enfin, le pont
(`js/core/grist-bridge.js`) demande **confirmation avant de recharger ou fermer la page** (`beforeunload`) tant que
l'utilisateur travaille dans une iframe reliée : focus dans l'iframe, ou geste (focus, écriture dans le document par
l'iframe) depuis moins de 10 minutes. Limites : un rechargement décidé par Grist (reconnexion, mise à jour du serveur)
peut ne pas laisser le temps de la confirmation, certains navigateurs ne l'affichent pas, et le widget ne voit pas ce
que contient une iframe d'un autre site (il ne peut pas savoir si du texte n'est pas enregistré) : la vraie sécurité
reste une sauvegarde de brouillon côté GFS.

**Étape Invités : une seule ligne et tri (10/11/2026).** Chaque invité tient toujours sur une seule ligne, quelle que
soit la largeur (les colonnes s'adaptent à la largeur du cadre ; nom et poste côte à côte, le poste se tronque et se lit
au survol ; sujets en rang, tous listés au survol ; en dessous d'environ 830 px la page défile horizontalement au lieu de
replier la ligne). Un clic sur l'en-tête **Personne**, **Réponse** ou **Appel du jour** trie : croissant (A → Z ; viendra
puis à confirmer puis excusé ; présent puis pas appelé puis absent), puis décroissant, puis retour à l'ordre d'origine
(invités ajoutés sur un point d'abord) ; à égalité, nom de A à Z. Le tri est retenu par utilisateur
(`Preferences_Widget.Inst_tri_invites`, auto-créée, valeur `clé:sens`).

- **Retours d'Antoine du 07/12/2026 (suite 2 : programmes « fusionnés », « Écrire » à portée de main, code couleur), non validés dans un vrai Grist.** *Ligne du programme* (Contrôle de gestion, structure) : à gauche, le seul programme de Grist qui porte le NOM du programme de l'export (exact, écrit autrement, correspondance retenue, nom proche confirmé par le projet) ; elle ne liste plus les programmes des projets rapprochés (« Labcom'UP, Attractivité des carrières » : un rapprochement discutable collait deux programmes sans rapport) : l'écart d'un projet se dit sur sa propre ligne (« Autre programme », « Mettre dans … »). *Alignement de deux programmes* : sur le nom seulement (casse, espaces, nom contenu dans l'autre en mots entiers, nom voisin), le projet retrouvé le confirme ; jamais parce qu'un projet les relie (sinon « Programme inconnu »). *Choix posé au brouillon* : la fenêtre « Écrire dans Grist » de l'import s'ouvre aussitôt (`ImportHistoriquePage.openWriteConfirm`, dans la ligne d'import du dossier), « Retour » laisse le choix au brouillon avec « Écrire maintenant » à côté du correctif ; les écritures immédiates (renommer, garder, ajouter un programme, retirer un bailleur) n'ont pas de brouillon. *Code couleur* : orange = souci, bleu = modification, gris/blanc = inchangé, aucun autre style (ni rouge, violet, jaune, italique ; le vert n'existe que pour la coche ✓ « conforme » de la colonne du milieu, `.cg-gl.is-ok`) dans `css/controle-gestion.css`, vérifié par un test sur les couleurs calculées. La colonne du milieu de la vue Structure n'a aucun fond propre : elle prend la couleur de sa ligne (test sur les couleurs calculées de toutes les sortes de ligne et sur la feuille). Le survol d'une ligne de projet (et la ligne dépliée) a sa propre teinte, `--cg-hover`, plus claire que le gris des lignes de programme et des détails, jamais la même. *Programmes qui ressortent (07/12/2026, remplacé par la version fluide ci-dessous)* : le nom du programme reste plus gros (14 px) et plus gras que celui d'un projet ; micro-indentation du nom des deux côtés ; les montants gardent leur colonne ; que des gris.

- **Dashboard : colonne « Date limite de financement » (07/12/2026, point 3 bis d'Antoine), non validée dans un vrai Grist.** Une colonne propre entre le statut et la consommation de la liste des projets, **distincte de la fin de l'OPE** (qui reste sur les lignes OPE, d'après UB Invest). Elle lit `Projets.Date_limite_financement`, saisie à la main dans la fiche projet et jamais écrite par l'import (un projet importé n'en a pas : « — »). Chaîne de prolongations / réattributions (`Projet parent`) : **replié**, le dossier montre la date la plus lointaine de ses lignes (celle de la dernière prolongation, pointillé + bulle qui dit laquelle) ; **déplié**, le projet parent montre la sienne (ou « — ») et chaque prolongation la sienne ; à plat, chaque ligne montre la sienne. `DashboardLogic` : `project.limit`, et sur la ligne d'un dossier à prolongations `limitFar` / `limitFarId`. Rien n'est inventé : sans date saisie nulle part, « — ». Les colonnes de la liste passent à six (nom, statut, date limite, consommation, attribué, consommé) et toutes les sortes de lignes en ont six (testé), sans agrandir aucune ligne.

- **Vue Structure « plus fluide » (07/12/2026, maquette cliquable validée par Antoine : « sans ligne mais avec de l'indentation » ; seul retour : le survol d'une ligne doit différer du fond des programmes), non validée dans un vrai Grist.** `css/controle-gestion.css`, vue Structure seulement (la vue Montants garde ses lignes jusqu'à sa refonte). *Plus aucun filet* entre les rangées, ni liseré de chaque côté de la colonne du milieu, ni ombre de filet ; coches et pastilles sans liseré (leur fond suffit). *Programme = titre* (14 px, 800), transparent replié, teinté déplié (`--cg-prog-open`), survolé (`--cg-prog-hover`) ou déplié et survolé (`--cg-prog-open-hover`) ; une rangée d'air de 10 px entre deux programmes (`tbody.cg-air`, `aria-hidden`, ajoutée par `sTableHtml`; la classe `cg-gap` est déjà prise par les lignes d'écart de la bande). *Trois niveaux d'indentation* côté Grist 10 / 28 / 50 px (export 10 / 22 / 34 px), avec un **guide vertical** de 2 px (`--cg-guide`) sous le chevron du programme (16 px) puis sous celui du projet (34 px, détails seulement), posé en `background-image` de la première cellule du côté Grist (jamais sur une ligne dont le côté Grist est la cellule `rowspan` du dessus). *Projet déplié* = un seul bloc teinté avec son détail (`--cg-block`). *Teintes* : celles d'un programme (gris appuyé) ne servent JAMAIS à un projet ; le survol d'un projet (`--cg-row-hover`) et le bloc sont plus clairs d'au moins 6 niveaux de luminance (test sur la feuille et sur les couleurs calculées). Les rangées ne sont pas plus hautes qu'avant. Tests : `suite-structure-compare.js` (« vue Structure fluide », « survol d'une ligne de projet »). Maquette : `/mnt/project-files/controle-gestion/`.
- **Noms de projet : « Acronyme » ou « Titre complet » partout (07/12/2026 14:38, Antoine : « comme pour les dates, il faut bien préciser si on travaille sur l'acronyme ou le nom complet » ; l'acronyme est le défaut), non validé dans un vrai Grist.** Une colonne, un champ de recherche ou un lien qui montre le nom d'un projet dit lequel : Dashboard (en-tête « Acronyme · titre complet » ; « Acronyme » seul quand les boutons de regroupement prennent la place, l'infobulle dit le reste ; infobulles « Acronyme : … » sur le nom en gras et « Titre complet : … » sur la ligne grise), Contrôle de gestion (Montants : « Acronyme » ; Structure : « Acronyme · N° OPE » côté Grist, « Titre complet · N° OPE » côté export, tel qu'UB Invest l'écrit ; « Seulement dans le Dashboard » : « Acronyme (Dashboard) » ; recherche « Acronyme, titre complet, programme, N° OPE… »). Jamais « Projet » tout court. À défaut d'acronyme, le côté Grist montre le titre (l'infobulle de l'en-tête le dit). L'import dit « Titre complet » dans sa propre colonne (autre fil). Tests : `suite-structure-compare.js` (« noms de projet »), `suite-dashboard-date-limite.js` (en-tête de la liste).
- **Projet renommé par sa fiche : tous les endroits se relisent (07/12/2026, Antoine : « le nom n'est pas mis à jour partout, en haut l'ancien, dans l'import le bon »), non validé dans un vrai Grist.** L'import garde ses propres copies de Grist (projets, lignes OPE, programmes), lues à l'ouverture ; la ligne d'import prêtée au Contrôle de gestion gardait donc l'ancien nom après l'enregistrement d'une fiche. Après toute écriture venue d'ailleurs (fiche projet, page OPE, doublons), l'application relit les tables puis lève `tables-refreshed` (avec `detail.source` : qui a écrit) ; l'import relit alors les siennes et rejoue sa comparaison (`ImportHistoriquePage.refreshFromGrist`), sans relire l'export ni toucher au brouillon, et jamais après ses propres écritures (déjà relues). Chaque endroit montre la valeur actuelle du champ qu'il montre : le contrôle et le lien « Ouvrir … » l'acronyme d'abord, sinon le titre (comme le Dashboard), la colonne « Projet » de l'import le titre. Test général (`suite-structure-compare.js`) : titre seul, acronyme seul, les deux, acronyme vidé, avec la ligne du projet, ses rattachés, le lien et la ligne d'import.

- **Structure : jamais de coche verte sur un nom ou un montant différent (07/12/2026 14:52 et 15:03, Antoine : « d'où ça apparaît vert ? rien ne correspond, le nom n'est pas le même, le budget n'est pas le même » ; « OPE-2024-0609 : 16 380 au Dashboard, 9 100 dans UB Invest, coche verte »).** Cause : un dossier d'export est retrouvé par son **N° OPE seul** (premier barreau de `ImportHistoriqueLogic.matchEntry`) ; le nom et les montants n'étaient jamais comparés, donc la coche ✓ (`projectGlyph` = retrouvé et sans écart) s'affichait dès que les N° OPE concordaient. Règle (`StructureCompareLogic.compute`, bloc « Nom et montants ») : un dossier retrouvé n'est **conforme** que si **(1)** son **acronyme** dans Grist est le nom de l'export (casse, accents et espaces près : `node.nameGap` ; Antoine 15:19 : « quand je dis nom, on parle de l'acronyme ») **et (2)** le montant attribué de chacune de ses OPE reliées est celui d'UB Invest à 0,50 € près (`node.amountGaps`, `ope.amountGap`, `AMOUNT_TOLERANCE`). Sinon : `node.gaps` compte l'écart, la coche devient ≠ (projet et OPE), la pastille dit « Acronyme différent » / « Acronyme identique » / « Montant différent » / « Acronyme et montant » (une seule), le détail a une ligne par écart avec un correctif de choix (la case « Projet » ou « Attribué » du dossier dans l'import), le filtre **« Acronyme ou montant différent »** (`valeurs`) les retient et son compteur les compte. **Montant d'une OPE partagée** : la ligne OPE de Grist porte le **total de l'OPE** (l'import écrit la somme de toutes les lignes d'export de ce N° OPE, tous financeurs et tous dossiers : `aggregateOpe`) ; un dossier d'export ne voit que sa **part**. On compare donc le total de Grist au total d'UB Invest (`ope.total` = part de ce dossier + `ope.others`, la part de chaque autre dossier qui cite la même OPE) ; quand ils concordent, la coche reste mais une pastille grise **« Partagée ×N »** (7ᵉ colonne de la ligne OPE) et l'infobulle du glyphe disent pourquoi 16 380 et 9 100 ne sont pas côte à côte ; quand ils diffèrent, le détail donne la composition (« 14 300 € dans UB Invest : 9 100 € (ce dossier) + 5 200 € (autre dossier) »). Tests : `tests/suite-structure-compare.js` (« un écart de nom ou de montant ne donne jamais une coche verte » : jeux nom × montant, tolérance, deux financeurs, OPE partagée ; « jamais de coche verte… » côté page).
- **Deux projets ouverts d'affilée (07/12/2026 14:50, Antoine : « giga pas clair de comprendre quelle ligne est en lien avec quoi »)** : chaque projet ouvert est un bloc teinté (`--cg-block`, sa ligne, son détail, ses OPE ; les OPE sont indentées à 56 px, nettement plus que le nom du projet à 28 px) séparé du bloc voisin par une bande blanche de 10 px (`border-top` de la ligne du projet ouvert) ; le guide vertical court de son chevron à sa dernière OPE. Test « deux projets ouverts d'affilée ».
- **Acronymes identiques (07/12/2026 15:18, Antoine : « il identifie les doublons… mais ce n'est pas des doublons, juste pas les bons noms ? »)** : quand plusieurs dossiers d'export retrouvent des projets de Grist qui portent **le même acronyme** (cas d'une copie : trois projets nommés pareil pour trois dossiers différents), ils ne sont pas des doublons à fusionner mais des projets **à distinguer** : la pastille dit « Acronyme identique », le correctif propose de mettre le **nom de l'export** comme acronyme du projet (`change` de type `edit`, cellule `<clé>|acr` de l'import, écrite à l'« Écrire »). Aucune correspondance retenue n'existe pour les projets (seulement pour programmes, structures et financeurs) : un acronyme court qui n'est pas le nom de l'export reste donc ≠ jusqu'à ce qu'Antoine tranche. Tests : « acronymes copiés ×3 », « 2 858 sur sa propre ligne ».

## Dashboard : années 2022 à 2030 et « Sans année » (07/12/2026)

Antoine 15:05-15:07 : « comment on peut être « sans année » ? », « en désactivant sans année je n'ai plus de consommé », « l'attribué 2022 du coup il a une année ? », « le programme ira jusqu'en 2030, prévoir dès à présent les années manquantes, décochées par défaut ».

- **Une puce par année du programme** : 2022 à 2030 (`DashboardLogic.YEARS`). 2022 est une vraie année (son attribué, `Attribue_2022`, n'est plus rangé « Sans année »). 2027 à 2030 sont affichées mais **décochées par défaut** (`DEFAULT_YEARS`, `FUTURE_YEARS`) ; on peut les cocher, le choix est retenu avec les autres (`Dash_annees`). Les puces sont un peu plus serrées (`#db-years .db-year`) : le bandeau ne devient pas plus haut qu'avec des filtres actifs.
- **« Sans année »** n'apparaît que s'il reste un montant sans date : le **consommé cumulé** de la ligne OPE (UB Invest ne le date pas, `totalCPConsomme` moins le détail `Depenses_OPE`) et ce que les `Attribue_AAAA` ne couvrent pas de `Montant_attribue`. Une OPE sans détail de dépenses n'a donc que du « Sans année » côté consommé.
- **Rien ne se perd en silence** : décocher « Sans année » retire ces montants du total, et la ligne **Total** le dit par une pastille orange « Sans année masquée » (l'infobulle donne l'attribué et le consommé mis de côté, un clic recoche la puce) ; `compute().hiddenNoYear` en est la valeur. Décocher une année datée ne retire jamais le consommé sans année.
- Tests : `tests/suite-dashboard.js` (« années : une puce par année du programme… », `toggleYear` avec le choix par défaut), `tests/suite-dashboard-attribue-ope.js` (2022 daté).

## Contrôle de gestion, vue Structure : tout est cliquable, un seul bandeau d'une ligne (07/12/2026)

Antoine 15:32 : « OPE non cliquable ??? prends des notes », « le gros pâté ici qui rend l'ensemble illisible : les OPE en dessous de manière logique, puis une seule ligne pour les deux trucs sur fond blanc », « les lignes verticales retirées, au moins celle qui sépare Grist / UB Invest ».

- **Règle permanente : tout N° OPE et tout projet affiché sur une page ouvre sa modale** (ligne OPE → `openEditOpeModal`, projet → `ProjectModal.open(…, { tab: 'budget' })`), des deux côtés, acronymes compris. Dans la vue Structure : ligne du projet (acronyme de Grist, candidats, titre de l'export), N° OPE des deux côtés, projets qui portent une ligne (`holderRefs`), phrases du détail (`withProjectRefs`), vue Montants, tableau « seulement dans le Dashboard » (`item.lines`). Un N° OPE de l'export pas encore dans Grist ouvre son dossier dans l'import. Les liens « Ouvrir le projet / la ligne OPE » n'existent plus (redondants). Helpers : `refBtn`, `projectRef`, `opeRef`, `codeRef`, classe `.cg-ref` (bouton qui hérite du style du texte, souligné au survol). Test : « chaque OPE et chaque projet affiché est cliquable sur la page » (`tests/suite-structure-compare.js`, scanne tout le texte du tableau).
- **Ordre d'un projet déplié** : ses lignes OPE juste sous lui, puis **un seul bandeau blanc d'une ligne** (`tr.cg-sw`, toujours la dernière ligne du bloc) : l'état de l'écart (« Aucun écart » ✓ ou le tableau Écart | Correctif quand il y en a), « Dans l'import » + sa pastille d'état + la phrase seulement quand elle apporte quelque chose, puis « Modifier la ligne ici » et « Ouvrir dans l'import ». Un dossier à jour ne répète pas « rien à écrire » : la pastille suffit.
- **Trait vertical** entre le côté Dashboard et le côté UB Invest rétabli (pseudo-élément de `td.cg-mid`, jamais un fond : la colonne du milieu n'a pas de fond propre).

## Dashboard : écart du total attribué avec UB Invest (07/12/2026)

Antoine 15:04 : « le total attribué dans Dashboard en haut à droite est supérieur au total affiché sur UB Invest : une idée de pourquoi, et comment ? ».

- **Règle** (`DashboardLogic.reconcileAttribue`, fonction pure) : le Dashboard additionne, par N° OPE, la **ligne OPE de chaque projet** (ou le montant **saisi dans Projets** quand la ligne n'a pas de montant) ; UB Invest additionne les **lignes de l'export du même financeur**. La différence se décompose **toujours, à l'euro près**, en causes qui ne se recouvrent pas : `cofin` (OPE co-financée : la ligne porte le total de l'OPE, UB Invest ne compte que la part du financeur choisi), `ecart` (ligne OPE pas à jour), `saisi` (montant tapé dans Projets), `hors-export` (ligne de Grist absente de l'export), `annees` (somme des « Attribué AAAA » au-dessus du total de la ligne), `export-seul` (OPE de l'export qu'aucun projet ne porte, en négatif). Périmètre : le choix de financeur seul (toutes années, sans filtre de liste, « Sans année » compris).
- **Écran** : une pastille orange « UB Invest +X € » sur la ligne **Total** (grise « ✓ » quand il n'y a aucun écart, absente sans export chargé) ; un clic ouvre sous la ligne un panneau « Rapprochement avec UB Invest » : *Dashboard − UB Invest = écart*, une ligne par cause (clic = ses OPE, avec le montant de Grist, celui d'UB Invest et la différence ; chaque N° OPE et chaque projet ouvre sa fiche), le total des causes redit l'écart. Quand des années ou des filtres réduisent le total affiché au-dessus, le panneau le dit en une phrase. Le panneau est un état de page (`state.reconOpen`, `state.reconCauses`), pas retenu entre deux ouvertures.
- Tests : `tests/suite-dashboard-rapprochement.js` (cas d'Antoine OPE-2023-0015 : 215 800 € contre 102 700 €, chaque cause seule, 300 jeux aléatoires : décomposition toujours exacte et total du rapprochement = total de la liste ; page : pastille, panneau, clics, mise en page, ligne Total jamais plus haute).

## Contrôle de gestion : « Garder » un acronyme volontairement différent (07/12/2026)

Antoine 16:17 (à propos d'un acronyme de Grist volontairement différent du nom donné par UB Invest) : « on garde, la ligne prend le nom Grist, et en dessous le nom UB Invest associé, sans alerte ».

- **Le cas type** : UB Invest nomme un projet par son **titre complet** ; l'acronyme de Grist est court et voulu. La règle stricte (acronyme = nom de l'export) en faisait un écart permanent. Le correctif d'un écart d'acronyme a donc deux gestes : « Acronyme : « nom de l'export » » (au brouillon de l'import, comme avant) ou **« Garder « acronyme de Grist » »**, qui retient la correspondance **tout de suite** (pas de « Écrire » à attendre).
- **Où c'est retenu** : colonne texte `Noms_UB_Invest` de **Projets** (noms séparés par « ; », créée par le widget au premier « Garder »), comme pour Programmes, Structures, Instances et Grands programmes. Même chemin d'écriture : `ImportCorrespondances` (nature `proj`, clé de brouillon `alias|proj|<nom>`), `ImportHistoriquePage.keepProjectNow(projectId, exportName)` (journal et lot annulables dans l'import ; fenêtre « Correspondances » pour la retirer). Seul l'**acronyme** est « propre » : le titre complet peut être retenu. Pas de « Garder » quand le même acronyme sert à plusieurs projets (des copies à distinguer, pas un choix).
- **Effets** : `StructureCompareLogic` : `node.nameGap` vide et `node.keptName` = nom d'UB Invest (plus de pastille « Acronyme différent », plus dans le filtre « Acronyme ou montant différent », le dossier peut être ✓). Écran : le nom de Grist reste, le nom d'UB Invest est dit **en petit, en gris, dessous** (`small.cg-kept`, deux lignes au plus, la ligne ne grandit que pour ces projets). Import : un dossier dont le nom d'export est un nom retenu retrouve son projet (`nameScore`, « nom UB Invest retenu »).
- Tests : `tests/suite-structure-compare.js` (« un acronyme volontairement différent se garde »), `tests/suite-import-correspondances.js` (« projet (acronyme gardé) »).

## Contrôle de gestion, vue Montants refaite : la chaîne des chiffres, six anomalies, un bouton « Anomalies » (08/12/2026)

Demande d'Antoine (07/12 12:13, 13:11, 15:17 ; 08/12 07:57 et 09:03-09:04) : « repartir des anomalies à remonter, en déduire la structure, puis l'UI » ; les grosses cartes disparaissent au profit de **filtres clairs**.
Maquettes interactives validées : `ui-ux/maquette-controle-gestion-chaine.html` (tableau) et `…-filtres.html` (variante A, bouton « Anomalies »). Code : `js/pages/control-gestion-logic.js` (règles pures), `js/pages/anomalies-panel.js`
(panneau réutilisable), `js/pages/page-controle-gestion.js`, `css/controle-gestion.css` ; tests `tests/suite-controle-gestion.js`.

- **Vocabulaire d'Antoine** : budget déclaré dans la **fiche projet** (`attP`) → **déclaré UB Invest** (`attO`, `Lignes_OPE.Montant_attribue`) → **installé sur l'OPE** (`unit.inst` = le « Montant total » d'UB Invest, **lu tel quel** dans la colonne `Installe` d'`Import_Financements` du dernier envoi valide, jamais recalculé : R5, 10/12 ; colonne absente ou vide = « non lu », `unit.instState`) →
  **engagé** (AE) → **payé** (CP) → **taux** AE / CP. Colonnes, dans l'ordre demandé : Acronyme · N° OPE | Déclaré projet Grist | Déclaré UB Invest | Installé sur l'OPE | Engagé (AE) | Payé (CP) | Taux AE / CP. Entre deux colonnes
  voisines : un ✓ (elles concordent, **vert** : le vert dit « validé », `.cg-gl.is-ok`) ou une pastille orange avec l'écart (« sans projet », « sans OPE » dits en toutes lettres).
- **Une anomalie = un maillon cassé** (six clés dans `CASES`, `casesOf(unit, ctx)`) : `budget` (Budget du projet ≠ UB Invest), `install` (Attribué non installé), `sans-ope` (Projet sans OPE), `sans-projet` (OPE sans projet),
  `ae` (AE > attribué : engagé au-dessus du déclaré UB Invest), `cp` (CP > AE : payé au-dessus de l'engagé). Deux familles : « Budget, de la fiche projet à l'OPE » et « Consommation ». Les anciens cas « années ≠ total » et
  « consommé ≠ détail » sont calculés (`unit.aside`) mais **non affichés** (à reformuler avec Antoine) ; « total ≠ UB Invest » reste le bouton « Comparer à UB Invest » ; les reliquats (OPE clôturées) viendront plus tard.
- **Le tableau** : programmes **repliés** avec leurs totaux, une ligne « Total » en première ligne, « Tout déplier / Tout replier » ; chercher ou filtrer déplie ; une ligne = un N° OPE (nom du projet = acronyme, jamais coupé :
  il passe à la ligne s'il est long) ; la ligne s'ouvre en « Écart | Où corriger » (un écart par ligne, ses boutons à droite : Fiche projet, Ligne OPE, Dans l'import), le détail par année seulement en creusant.
  Les taux sont en % du **déclaré UB Invest** (règle d'arrondi du Dashboard). La date des dernières données UB Invest est dans la légende (`lastImportDate`, rien si aucun envoi validé).
- **Le bouton « Anomalies »** (`AnomaliesPanel`) : dans la barre existante (aucune ligne de plus), il dit le nombre de lignes à vérifier (orange) puis le nombre d'anomalies cochées (bleu) ; son panneau liste les anomalies avec
  leur nombre de lignes ; les anomalies choisies sont rappelées en puces bleues retirables dans la légende ; « Tout effacer », « Voir N OPE », Échap et un clic ailleurs ferment. **Composant d'affichage seulement** : la page hôte garde
  l'ensemble des clés choisies (`state.filter`) et branche `data-cg-abtn / afilter / aun / aclear / aclose` ; la vue Structure le reprendra avec ses propres groupes (`popHtml({ groups, selected, shown, noun })`).
- **Barre resserrée** (1 100 px, une seule ligne) : tant que la bascule Financeur reste dans la barre, la recherche a une largeur minimale de 96 px (`suite-subnav`) ; elle retrouvera 110 px quand le filtre Financeur unique passera au sous-header.

## Contrôle de gestion, 08/12/2026 matin : « Écrire maintenant » muet, financeur du sous-header, OPE partagée, noms jamais coupés

Antoine (07:38 à 07:48) : un correctif posé, « Écrire maintenant » puis « Écrire 1 action dans Grist » ne faisait rien, sans message ; l'acronyme « coupé » était signalé comme un nom différent ; une OPE partagée par 11 projets montrait 47 048 sur chaque ligne et une liste de 350 px ; le filtre Financeur n'était pas dans le sous-header.

- **Cause du blocage** : le dossier du cas d'Antoine avait **deux cellules orange** (acronyme ET titre) ; l'import le garde « À régler » et **n'écrit jamais** un dossier « À régler », mais le contrôle proposait quand même « Écrire maintenant » ; le clic partait donc dans une écriture qui refusait en silence. Corrigé : `writableNode` / `blockedWhy` / `writeCta` : « Écrire maintenant » n'existe que si « Écrire » écrira ce dossier, sinon « À régler d'abord » avec la raison ; `failWrite` / `refuseWrite` (`page-import-historique.js`) : aucune exception, aucun refus ne reste muet (✕ + raison exacte, relecture comprise). Test de bout en bout par type de correctif : `tests/suite-controle-ecrire-bout-en-bout.js` (règle dans `CLAUDE.md`).
- **Noms jamais coupés** : l'import ne raccourcit plus l'acronyme (`defaultAcronyme` sans coupe à 40 caractères) ; un acronyme déjà coupé en base (`isCutAcronyme`, début du nom d'export) n'est **pas** un écart : `node.nameCut`, glyphe ≈ gris, pastille « Nom coupé », bande « Nom coupé » (jamais « Aucun écart » à côté), geste « Rétablir le nom complet ». Tests : `tests/suite-import-noms-jamais-tronques.js`, `suite-structure-compare.js`.
- **Financeur** : une seule bascule dans le sous-header (`SubNav.finHtml()`, `Preferences_Widget.Dash_bailleurs`), dans la barre du contrôle sur les deux vues ; `DashboardPage.bailleurMode()` ; la bascule propre au Dashboard / à l'import / au contrôle est supprimée ; chaque page redessine par `onFinanceurChanged`. Par défaut **InnovationS** : l'import aussi ne montre que les dossiers InnovationS tant qu'on n'a pas choisi « Les deux ». Plan d'engagement et RH ne sont pas rangés par financeur (une colonne Financeur serait nécessaire pour qu'ils le soient). Test : `tests/suite-financeur-sous-header.js`.
- **OPE partagée = la part du projet des deux côtés** (remplace la règle du 07/12) : UB Invest = somme des lignes du dossier pour l'OPE ; Grist = les colonnes budget saisies du projet (`c{année}_{masse}[_rang]`, `typedShareOf`), jamais le total de la ligne OPE ; une case de rang qui porte plusieurs lignes OPE ne se découpe pas (repli sur la règle du total, pour cette OPE). Pastille grise « Partagée ×N » qui ouvre une fenêtre (parts des projets, parts des dossiers, total de l'OPE en gris) ; « Seulement dans le Dashboard » montre la part du projet et la même pastille. Aucune liste de projets dans une cellule (au plus deux, puis « +N »).
- **Vue Structure : le bouton « Anomalies »** (composant `AnomaliesPanel` du fil UI/UX, variante A) remplace les trois grosses cartes : sept anomalies en deux groupes (Projets / Financements), bilan en gris sous les cases (`structureNotesHtml`, paramètre `notes` ajouté au composant), puces retirables dans la légende (`#cg-ssum`). Le panneau et ses handlers servent les deux vues (`filterSet()` / `shutSet()`).
- **Mise en page** : un nom de projet ou d'export ne passe pas trois lignes (titre complet au survol), le chevron ne passe plus seul sur sa ligne, la fenêtre « Partagée » garde chaque part sur une ligne. Classe de la fenêtre : `cg-shp` (`cg-sp` est pris par le panneau Anomalies : toujours `grep` avant de nommer une classe).
- **Jeu de test commun** (OPE partagée par 11 projets, dossier de 2 600 + 2 600, nom d'export de 120+ caractères, acronyme coupé à 40, acronyme de 56 caractères) : `stressTables()` dans `tests/suite-structure-compare.js` (exporté dans `__cgKit`) et `stress()` dans `tests/parcours/data.js` (parcours du vrai widget). Pourquoi la suite l'avait manqué : aucune fixture n'avait d'OPE partagée par plus de 2 projets, de nom long ni d'acronyme coupé, et aucun test ne cliquait toute la chaîne « Écrire maintenant ».

## Dashboard, 08/12/2026 : rapprochement lisible, source du chiffre UB Invest, colonnes sourcées, consommé sans année

Retours d'Antoine : « le pâté » de la ligne « Sans N° OPE » (≈ 50 projets en texte), « d'où vient chaque colonne ? », « aucun des deux chiffres ne match avec UB Invest (8 532 916,52 €) », « Consommé 0 € avec Sans année masquée ». `main`, non validé en réel (jamais lu sur ses données).

- **Sous-liste du rapprochement** (`reconProjectRows`, `reconItemHtml` de `page-dashboard.js`) : au plus 2 projets en boutons sur la ligne de la cause ; au-delà « N projets » puis une ligne par projet (acronyme cliquable, montant saisi, « Ouvrir »), du plus gros montant au plus petit, 5 visibles puis « Voir les N autres » (`state.reconMore`). `DashboardLogic.reconcileAttribue` porte `shares` (part saisie de chaque projet). Le **nombre** d'une cause dit son unité (`reconCountText` : « 4 OPE », « 50 projets »), colonnes fixes (`table-layout:fixed`) : ouvrir une cause ne décale rien. Garde-fous : test général de la suite rapprochement + règle `liste-projets` de `tests/parcours/audit-dom.js` (le parcours enchaîne les clics du panneau : `chains` de `tests/run-parcours.js`, jeu `stress()` avec 50 projets sans N° OPE).
- **Source du chiffre UB Invest** (`reconSourceHtml`, `DashboardLogic.exportReading`) : date de l'export lu (jour de Paris, via `DateInput.toDisplay`), lignes reçues / comptées / non comptées **avec la raison** (envoi d'essai, ligne retirée, sans N° OPE…) et un bouton quand l'import peut les rétablir, financeur compté, et « autres financeurs : +X, soit Y : le total que donne UB Invest » (le total d'UB Invest est celui de TOUS les financeurs : c'est la cause la plus probable de 7 931 115 contre 8 532 916,52 €, écart 601 801,77 € ; **non confirmée**), montants au centime (`eurExact`).
- **Colonnes** : bulle « ? » sur chaque en-tête (Grist ou UB Invest, quels filtres) et ligne « D'où viennent les montants » en pied (`p.db-src`).
- **Consommé sans année** (`everyDatedYear` / `undatedConsCounted` / `withUndatedCons` de `dashboard-logic.js`) : le cumul de la ligne OPE sans date est compté dès que **toutes** les années datées sont cochées, « Sans année » cochée ou non (le consommé ne tombe jamais à 0 à cause d'un filtre) ; avec une partie seulement des années il suit la puce (un cumul depuis l'origine n'est pas comparable à l'attribué d'une année) et la pastille « Sans année masquée » dit exactement ce qui est mis de côté. Choix par défaut, à confirmer par Antoine.
- **Pastilles de statut d'un groupe** : elles comptent les projets de la ligne (réattributions sous leur mère exclues), la somme égale « N projets ».
- **Ouverture du Dashboard depuis une autre page** : l'application pré-rend les pages cachées pendant les temps morts, où le Dashboard ne lisait rien ; à l'ouverture il n'était pas refait (« Chargement des dépenses… » sans fin, ni export ni rapprochement jusqu'au premier clic). `init()` observe maintenant la classe de `#view-dashboard` et lit ses données quand la page apparaît. Test : « rendue cachée puis affichée ».
- Note du pied « projets Idex non comptés » : bouton « Ajouter Idex » (zéro impasse). Vue Montants : la pastille « Installé − déclaré » des totaux dit sur combien d'OPE elle porte (`instN`).

## Kanban : la colonne « À classer » et la table Notifications supprimée (08/12/2026)

**Cause.** `Projets.Statut_Macro` est une formule qui lisait `Notifications.lookupRecords(Projet=rec.id)`. La table `Notifications` supprimée,
Grist met chaque cellule en erreur (`NameError`) : l'ancien classement ne reconnaissait plus aucun statut, et le projet n'était dans aucune colonne.

**Règle.** Un projet n'est jamais perdu : `CoreKanbanStatus.classify(projet, ctx)` (`js/core/kanban-status.js`, logique pure) le place dans une des cinq colonnes,
sinon dans la colonne « À classer », la **première à gauche, comme un backlog** (Antoine, 08/12) ; elle n'existe que tant qu'elle n'est pas vide, et la grille passe alors
à 3 colonnes par rangée (elle ouvre la première). Chaque carte y dit sa raison :
`Table Notifications absente`, `Formule en erreur (NameError)`, `Statut masqué (accès)`, `Colonne absente`, `Statut vide`, `Statut « X » inconnu`.
Sous son titre, la colonne résume par cause (pastilles) et propose deux boutons : « Formule Grist » (fenêtre avec la formule à coller, copiable, rien n'est écrit dans Grist)
et « Droits d'accès » (quand la cause est l'accès). Test général : « chaque projet apparaît exactement une fois » (`tests/suite-kanban-a-classer.js`), plus l'invariant
`projet-perdu` du parcours (profil `sans-notifications`).

**Le widget ne recrée jamais la table `Notifications`** (`CoreGrist.tableAbsent('Notifications')`, aucune écriture). Écrans qui la lisaient :
Kanban (via `Statut_Macro`), Administratif (onglet Notifications), To Do (onglet Notifications) : un message « table supprimée » + bouton « Voir les conventions » ;
Instances (relecture des notifs) : lecture vide sans erreur ; diagnostic d'accès : la table retirée n'est plus comptée comme un problème ; import UB Invest :
`remplissage_automatique_Notifications` n'est écrit que si la colonne existe.

**Formule `Statut_Macro` sans Notifications** (à coller dans Grist, colonne `Projets.Statut_Macro`, aussi disponible dans la fenêtre « Formule Grist ») : voir
`CoreKanbanStatus.MACRO_FORMULA`. Elle corrige aussi `"5) Convention signée…"` en `"4) …"`. Les étapes « Instruction » et « Notifications », qui venaient de la table
supprimée, n'ont plus de source tant qu'Antoine n'a pas choisi où les stocker (colonne Choice dans `Projets` recommandée) : les projets concernés
restent visibles dans « À classer ».


## Le financeur RÉEL d'une OPE décide du filtre « Financeur » ; écarts chiffrés du Contrôle Montants (08/12/2026, après-midi)

**Écarts entre colonnes (Antoine 12:57-12:59).** Un ✓ vert = montants identiques à **0,50 €** près (`TOLERANCE`), jamais « dans une tolérance » ; sinon l'écart est toujours chiffré (« −1 519 ») : **gris** quand il est normal
(payé < engagé : pas encore tout payé ; total « installé » qui ne vient que d'OPE sans installé connu), **orange** quand il est anormal (CP > AE, budget ≠, installé ≠ déclaré). Balayage de chaque paire (OPE, programme, total)
dans `suite-controle-gestion.js` et de toutes les lignes de Structure dans `suite-structure-compare.js`.

**Le financeur d'une OPE (Antoine 14:09, 14:10, 14:15).** Sous le filtre InnovationS, « Déploiement de The hUB et V2 portail » apparaissait au Contrôle Montants (déclaré 0, « AE > attribué ») : ses deux OPE de 2021 sont
financées par le MESRI (OPE-2021-0730) et l'IDEX (OPE-2021-0430). **Cause** : une ligne OPE dont le bailleur n'est pas noté (le MESRI n'est pas dans Grands programmes : l'import n'a pas pu le noter ; ou ligne jamais réécrite)
valait « InnovationS » par défaut (`bailleurClass('')` = `inn`), alors que l'export d'UB Invest (`Import_Financements`), déjà dans Grist, dit qui finance. **Règle unique** (`DashboardLogic.bailleurFromExport(split, keys)`) : le
financeur d'une OPE est, dans l'ordre, celui noté sur sa ligne (`Lignes_OPE.Bailleur`) → celui de l'export (InnovationS dès que l'un des financeurs l'est, sinon le plus gros ; une ligne d'export sans financeur ne dit rien) → celui du
projet → InnovationS (on ne sait rien). Branchée dans `buildDataset` (`entry.bailleur`, `entry.bailleurFrom` = `ligne` | `export` | `projet` : lu par le Dashboard, les alertes et le rapprochement), dans
`ControlGestionLogic.compute` (`unit.bailleur`, `unit.bailleurFrom`) et dans la page OPE (`OpeTypesLogic.compute({ exportFinanceurs })`). La vue Structure classe déjà par le nom de financeur de l'export.
**Test général** (`tests/suite-financeur-reel.js`, vérifié par mutation : 7 tests sur 8 échouent sans la règle) : les 20 combinaisons (bailleur noté × financeurs de l'export), puis un balayage de toutes les vues Finance
(Dashboard, Contrôle Montants et Structure, OPE, Import) sous InnovationS (aucune ligne du projet) et sous Idex (toutes).

**Le filtre ne change jamais un montant.** L'attribué d'une ligne OPE est celui de TOUT le N° OPE (somme des financeurs) ; l'engagé et le payé ne se répartissent pas par financeur (`financeurSplit`). Une OPE co-financée
garde donc le même déclaré sous InnovationS et sous « Les deux » (jamais « AE > attribué » parce qu'un filtre cache l'attribué ; la pastille « plusieurs financeurs » le dit). Quand le déclaré de la ligne est 0 mais que
l'export d'UB Invest en déclare un (`unit.exportAtt`), le détail de « AE > attribué » le dit (« 104 000 € déclarés par UB Invest , non écrits sur la ligne OPE ») au lieu de « rien n'est déclaré à UB Invest ».

## Rapprochement avec UB Invest : du chiffre du site au chiffre du périmètre, ligne par ligne (10/12/2026)

**Antoine 10/12 08:57** : la tuile « UB Invest · même périmètre » disait 7 970 672,37 € quand le site d'UB Invest, filtré sur InnovationS, dit 8 532 916,52 € (562 244 € d'écart, un nombre rond). Ses données ne se lisent pas depuis ici :
le panneau (pastille « UB Invest » de la ligne Total) dit maintenant lui-même de quelles lignes l'écart est fait. **La chaîne** (`DashboardLogic.reconcileAttribue(dataset, split, state)`, lue sur le MÊME export que le reste du widget) : *Total d'UB Invest* (`ubExport`, tous financeurs, toutes années) − **①** autres financeurs = *UB Invest · financeur
choisi* (`subtotal` : le chiffre que le site donne pour ce financeur) − **②** années non cochées − **③** hors des filtres de liste = *UB Invest dans ce périmètre* (la tuile). Chaque ligne se déplie en ce qui la
compose (`details` : financeurs puis N° OPE pour ①, N° OPE pour ② et ③ avec le projet porteur ; 5 visibles puis « Voir les N autres »). *(La ligne ④ « négatifs écartés » du 10/12 matin est supprimée l'après-midi : voir « Montants négatifs » plus bas.)*
**Deux défauts trouvés en relisant** : (1) une ligne d'export SANS financeur (`item.unknown`) valait « autre financeur » côté UB Invest alors que le Dashboard la compte avec son OPE (InnovationS à défaut) : le montant sortait
du chiffre d'UB Invest et une fausse cause « part d'un autre financeur » apparaissait ; elle suit désormais le financeur de son OPE tel que le Dashboard le lit (`entry.bailleur`). (2) Les négatifs écartés n'avaient aucune ligne : le
« total d'UB Invest » du panneau n'était plus celui du site (réglé le 10/12 après-midi par le bouton « Afficher les négatifs », sans ligne ④). Un montant négatif d'UB Invest, négatifs affichés, est lu tel quel (le reste non daté ne descend sous 0 que pour un total négatif) et sa cause « Dans UB Invest, pas dans Grist » est
chiffrée. **OPE partagée** : la règle du 08/12 (la PART du projet, jamais le total de l'OPE) vaut pour une comparaison projet par projet (vue Structure). Le rapprochement compare des OPE des deux côtés : la ligne OPE (total, portée par un
seul projet) et la somme des lignes d'UB Invest de cette OPE (la part de chaque projet, additionnées) ; sous un filtre qui écarte le projet porteur, l'OPE sort ENTIÈRE des deux côtés (③). Tests : `tests/suite-dashboard-rapprochement.js`
(deux describes en fin de fichier, 7 tests, vérifiés par 4 mutations).

**10/12/2026 (Antoine, « mêmes erreurs chaque jour ») : plus aucun correctif du contrôle ne passe par une fenêtre ni par un simple « Ouvrir », non validé dans un vrai Grist.** Créer un projet (`createProjectNow` : Projet, Acronyme, Programme ; note « créé depuis le contrôle »), « C'est le même projet : X » (`linkProjectNow` : nom brut d'UB Invest dans `Projets.Dossiers_UB_Invest`, colonne créée au premier usage ; **il dit seulement quel projet est ce dossier**, jamais que l'acronyme convient : l'écart « Acronyme différent » reste orange avec « Prendre UB Invest : X », « Garder Grist : Y » = nom retenu dans `Noms_UB_Invest`, le seul geste qui accepte l'écart, et « Pas le même projet » = `unlinkProjectNow` ; Antoine 10/12, FdR « coproduits viti-vini » et Terhumen : « je n'ai pas d'erreur associée ? »), écarts de programme / acronyme d'un dossier SANS N° OPE (`setProjectFieldsNow`), montant d'une OPE (`takeAmountNow`, le reste non réparti par année est posé sur l'année du code OPE et dit dans le message), retrait d'une OPE d'un dossier sans N° OPE : un clic, un message, lot annulable. Un « Ouvrir » ne reste que si le widget ne peut pas écrire (`fix.cannotWrite`, raison visible à côté du bouton). Un dossier sans N° OPE retrouvé par son acronyme, son titre exact ou un nom retenu n'attend plus de confirmation (`matchEntry` : `retained`) ; plusieurs candidats = un « C'est le même projet » chacun. **Nom** : le nom d'UB Invest se compare à l'acronyme de Grist, jamais au titre complet ; « Prendre UB Invest » ne remplace jamais un titre par un nom plus court (`titleGap.shorter`). **« Prendre UB Invest » d'un montant = colonne « sans masse »** (Antoine 10/12, OPE-2022-0452 : « la colonne c2022_M30_Personnel n'existe pas ») : UB Invest ne donne aucune masse, le widget n'en devine jamais ; il écrit la part de chaque année dans `c{année}_M00_Sans_masse[_rang]` (part de l'année moins les masses déjà saisies, qui ne sont jamais touchées), colonne créée au premier usage (`takeAmountNow`, `noMassColumn`), jamais « Ouvrir la fiche budget » ; seule une case de rang qui porte plusieurs OPE ou une colonne en formule en dispense, avec sa raison. Mêmes noms que le fil des imports. **« Écrire maintenant » n'écrit QUE son dossier** (Antoine 10/12, NanOVEctors_Lysoso / Nouvelles céramiques : « ça change aussi sur l'autre projet, 3 fois que je corrige ») : le plan d'écriture de l'import reprenait tous les dossiers prêts du brouillon, donc le choix posé plus tôt sur un autre dossier partait avec. `openWriteConfirm({ scope: [clé du dossier] })` → `state.writeScope` → `buildTable({ scope })` : le plan (`planFromTable`) ne contient que ce dossier (ni renommage de programme, ni correspondance, ni rattachement d'autres dossiers) ; la fenêtre annonce et écrit ce plan-là, « Retour » rend le plan complet. Rapprochement : toujours par N° OPE d'abord (`matchEntry` rung 1), le nom en dernier recours ; l'écriture vise `row.target.id` (id Grist du projet). Test : `suite-controle-ecrire-bout-en-bout.js` (noms croisés). **Titre complet** : dès que la ligne « Acronyme » parle, la ligne et la pastille « Titre » disparaissent (`node.titleCovered`), une information une seule fois. **Financeur décoché = nulle part** (Antoine 10/12 : « si le financeur n'est pas coché alors il n'apparaît pas du tout sur la page ») : un dossier d'UB Invest dont toutes les lignes sont d'un financeur décoché ne figure plus ni dans « Dans UB Invest, non affichés » ni dans ses compteurs (`excludedDossiers(…, rowInScope)`) ; « Les deux financeurs » les remontre ; test général `suite-structure-comptage-export.js`. **Anomalie « OPE sans engagement (AE = 0) »** (famille Consommation de la vue Montants, `CASES.ae0`) : montant attribué > 0, montants écrits par l'export (consommé, payé ou disponible), engagé = 0 ; suit les filtres communs. Tests : `suite-controle-aucune-fenetre.js` (général), `suite-controle-ecrire-bout-en-bout.js`, `suite-controle-gestion.js`.

## OPE partagée : chaque projet compte SA part (Dashboard, 10/12/2026)

Antoine : « chaque projet sa part ? ça paraît logique » (la part de chaque projet est dans UB Invest, l'import l'écrit dans les colonnes de budget de Projets). Avant, une ligne OPE partagée (RH, réattribution) était
comptée en entier sur UN projet (le porteur) et à 0 € sur les autres, attribué ET consommé.

- **Règle** (`sharedParts`, `js/pages/dashboard-logic.js`) : quand TOUS les projets d'une ligne OPE ont leur part saisie dans Projets (colonnes `c{année}_{masse}[_rang]` de CE rang, somme > 0), chacun compte
  `poids = sa part saisie / somme des parts saisies` de la ligne : attribué année par année (« Sans année » compris), consommé (dépenses détaillées : copies dont `part` = le poids ; consommé sans détail ; écart « ligne ≠ détail »).
  Le TOTAL de la ligne ne change jamais (attribué = celui de la ligne, UB Invest), il est réparti ; le taux de consommation est donc le même pour chaque projet de la ligne.
- **Repli** : le partage doit être net (au moins 2 projets, UNE ligne OPE la même pour tous, un seul rang par projet qui ne porte que cette ligne, un attribué sur la ligne). Un seul projet sans part saisie = la ligne reste sur son
  porteur comme avant (rien ne bouge avant que l'import ait écrit les parts).
- **Rapprochement** : les deux côtés se lisent au prorata (`entry.part.weight`). Sous un filtre de liste qui écarte un projet de la ligne, seule SA part sort des deux côtés (③, avec son projet nommé), jamais l'OPE entière.
- **Écran** : pastille grise « Part 75 % » sur la ligne OPE (bulle : part, total de la ligne, nombre de projets, source) ; la bulle des dépenses réparties dit le montant d'origine.
- **Limite connue** : les colonnes de budget n'existent que pour 2026-2029 ; les années d'avant restent réparties au même prorata. Le détail par masse (Fonctionnement…) d'une part n'est pas affiché (UB Invest n'en donne pas).
- Tests : fin de `tests/suite-dashboard-rapprochement.js` (« OPE partagée : chaque projet compte SA part », « page : une OPE partagée montre la part de chaque projet » ; 3 mutations).

## Montants négatifs : un bouton dans le filtre du Dashboard, masqués partout par défaut (10/12/2026)

**Antoine 10/12 12:46** : « les attributions négatives sont hors reporting InnovationS (des recettes d'autres programmes) : à part, un bouton dans le filtre en haut avec les programmes pour les afficher ou pas ; sinon on ne les affiche jamais, ni d'un côté ni de l'autre. »
- **Deux états seulement** (`NegativeAmounts`, `js/core/negative-amounts.js`) : *masqués* (défaut : lus 0, jamais comptés, jamais listés, aucune puce, aucune ligne dans le rapprochement) ou *affichés* (lus comme tous les autres montants, des deux côtés, partout). L'ancien mode « à part »
  (08/12) n'existe plus : une préférence `Dash_negatifs` = « a-part » redonne le défaut. La préférence reste par utilisateur (vide = masqués, « inclus » = affichés).
- **Écran** (`NegativeToggle`, `js/components/negative-toggle.js`) : bouton « Afficher les négatifs » dans le filtre du Dashboard (`.db-neg`, juste après le champ Programme, bleu et enfoncé quand ils sont affichés) ; le compte et la somme sont dans la bulle, au survol seulement.
  Sur les AUTRES vues Finance (sous-header, légende du contrôle) : rien tant qu'ils sont masqués ; affichés, une puce bleue « Négatifs affichés » (`.neg-chip`) permet de revenir en arrière (zéro impasse). Le panneau « Montants négatifs » et la ligne ④ du rapprochement sont supprimés.
- **Lecture** : inchangée (`NegativeAmounts.apply('depenses'|'lignes'|'export', …)` enveloppe chaque lecture de montants, garde-fou statique dans `tests/suite-montants-negatifs.js`). Le total d'UB Invest du panneau est donc celui du widget : sans les négatifs il peut différer du site d'UB Invest (le site les compte) ;
  le bouton les ajoute des deux côtés.
- Tests : `tests/suite-montants-negatifs.js` (17), `tests/suite-dashboard-rapprochement.js` (plus de ④, panneau identique masqués / affichés), `tests/suite-subnav.js` (largeur du bandeau et de la puce à 1 100 px) ; vérifiés par 5 mutations.

## Une seule liste d'années pour tout le widget (audit C2, 17/12/2026)

**Constat de l'audit (15/12)** : 13 listes d'années écrites en dur, toutes différentes, la plupart arrêtées à 2026 ; le script ne pouvait envoyer ni le widget lire aucun « Attribué 2027 » (le contrôle « somme des années ≠ total » se serait déclenché sur chaque financement de 2027).
- **Source unique** : `js/core/program-years.js` (`CoreYears`), chargée après `utils.js`. `list()` = programme 2022-2030 ; `attribue()` = années qui portent un « Attribué AAAA » d'UB Invest (colonnes `Attribue_AAAA`, tout le programme) ;
  `budget()` = années de budget saisi dans la fiche projet (colonnes `cAAAA_M10…` de Projets : 2023-2029, c'est le SCHÉMA de Projets) ; `compared()` = années présentes des deux côtés (comparaison fiche projet ↔ UB Invest) ;
  `columns('Attribue_')` ; `current()` = l'année civile à PARIS ; `future()` = les années après l'année en cours ; `setToday(date)` fixe « aujourd'hui » (les tests tournent au 17/12/2026, `tests/loader.js`).
- **Lue partout** : Dashboard (`YEARS`, `OPE_YEARS`, `BUDGET_YEARS`), alertes, Contrôle de gestion (Montants, Structure, OPE), page OPE, modale « ligne OPE », Plan d'engagement. Le Dashboard ouvre sur les années écoulées + l'année en cours :
  `DashboardLogic.futureYears()` / `defaultYearsList()` sont lues à chaque calcul, le 01/01/2027 la puce 2027 est cochée seule (plus de `FUTURE_YEARS` figé).
- **Contrôle de gestion, « Déclaré par année »** : une colonne par année du programme jusqu'à l'année en cours, plus toute année à venir qui porte un montant (fiche projet ou UB Invest) ; le tableau prend toute la largeur du détail
  (il défilait de côté dès 6 années). Même règle pour chaque année : une cellule « Fiche projet » orange quand elle diffère de la cellule « UB Invest ». La bulle « Comparer à UB Invest » a une ligne par année du programme.
- **Exceptions dites une par une** (schéma de Projets, pas une liste d'années lues) : seulement `program-years.js` (la source), `ope-totals.js` (formules d'origine 2026-2028), `project-opes.js` et `redaction-variables.js` (colonnes des OPE 2 à 4, 2026-2029).
  **Fichiers de l'import** (`import-historique-logic.js`, `import-lots-logic.js`) : migrés par le fil Imports sur `CoreYears.columns('Attribue_')` (2022-2026 exigées, 2027-2030 facultatives : un ancien envoi ne les porte pas), ils n'ont plus d'exception.
  **Ordre à respecter pour le script** : le widget crée les colonnes `Attribue_2027…2030` d'`Import_Financements` et les champs du formulaire à l'ouverture de la page Import UB Invest ; le script ne les envoie qu'après.
  **Budget d'un projet (champ `Budget` ajouté à la lecture de Projets, `grist-api.js`)** : celui de l'année civile EN COURS à Paris (`CoreYears.current()`), montants saisis de la fiche (`CoreOpes.yearAmount(projet, année)`), sinon `Total_AAAA`, sinon `Montant_annuel_charge_attribue` ; il passe seul de 2026 à 2027 le 01/01/2027. Aucun écran ne lit ce champ aujourd'hui : le choix de l'année (l'année en cours) n'a pas d'effet visible ; si une carte le montre un jour, elle dit l'année. Garde-fou : `tests/suite-annees-une-seule-liste.js` (comportement 2026 / 2027 / 2028, repli `Total_AAAA`, balayage : aucune année écrite en dur dans une lecture de montant).
- Tests : `tests/suite-annees-une-seule-liste.js` (source, passage au 01/01/2027 à Paris, une année de 2027 lue au Dashboard et au Contrôle, **balayage : un fichier qui réécrit une liste d'années fait échouer la suite**),
  `tests/suite-controle-gestion.js` (colonnes de « Déclaré par année »).

## Contrôle de gestion, Montants : le « Déclaré UB Invest » est celui du dernier envoi (audit C1, 17/12/2026)

**Constat de l'audit (15/12)** : la colonne lisait `Lignes_OPE.Montant_attribue`, la copie que Grist garde depuis le dernier « Écrire » de l'import. Quand UB Invest changeait un montant sans que personne ne clique « Écrire » (OPE-2024-0001 : 60 000 → 99 999 dans l'envoi),
le Contrôle gardait « 60 000 ✓ 60 000 » et son total, alors que le Dashboard bougeait. **Avis du fil expert (17/12)** : « c'est R1 et R2 appliquées », aucune carte (aucune règle de calcul de plus : des sommes de lignes).
- **Lecture** (`ControlGestionLogic.compute`) : `unit.attO` = la somme des lignes de l'OPE dans le DERNIER envoi valide (`financeurs` = `DashboardLogic.financeurSplit`, négatifs lus selon le réglage), `unit.yearsO` = leurs montants par année ; `unit.attG` = la ligne OPE de Grist (le côté « Grist ») ;
  `unit.ubFrom` dit d'où vient le déclaré (`'envoi'`, ou `'ligne'` quand AUCUN envoi n'est lu : la ligne OPE reste alors la seule source, rien à comparer). Une OPE = une ligne OPE = TOUTES ses lignes d'envoi, comme l'import les écrit (`aggregateOpe`) ; la part de chaque projet reste celle de la vue Structure.
- **« Ligne OPE pas à jour »** (neuvième anomalie, famille Budget, `unit.stale`) : l'OPE est dans le dernier envoi ET sa ligne OPE de Grist porte un autre montant. Le détail dit les deux côtés et l'écart en mots (« soit X de plus / de moins dans UB Invest ») ;
  UN bouton qui écrit, « Prendre UB Invest : X € » (`CoreLabels.takeUb`), sans fenêtre ni fiche : `ImportHistoriquePage.takeLigneAmountsNow(ids)` met à jour, par id de ligne Grist, les montants que l'import écrirait (`amountFields` + `aggregateOpe` : attribué, années, consommé, disponible, dates),
  seulement ce qui diffère ; un lot annulable au journal de l'import ; message ✓ dans la page, ou ✕ avec la raison exacte et « Réessayer ». Une OPE absente de l'envoi n'est jamais écrite.
- **OPE absente du dernier envoi** (`unit.absent`) : R2, une ligne disparue n'est plus comptée côté UB Invest : déclaré 0, aucune anomalie « pas à jour », aucun bouton « Prendre UB Invest : 0 € » ; son installé dit « pas reçu : pas dans le dernier envoi d'UB Invest » (cause comptée dans le total).
- **OPE absente du dernier envoi = ORANGE « à vérifier » (23/12/2026, Antoine : « ça ne devrait jamais arriver, sauf erreur de saisie »)** : une dixième anomalie `absente` (« OPE absente du dernier envoi », famille Budget, orange) : pastille « absente » orange, UNE ligne de détail « OPE absente du dernier envoi · Grist : OPE-xxxx · fiche projet X · numéro mal saisi, ou OPE pas encore rattachée », comptée dans `counts`, « Anomalies », « N à vérifier » de l'en-tête du programme (plus jamais « rien à vérifier » avec une OPE absente) ; les deux notes « N pas dans l'envoi » (sous le déclaré UB Invest) et « dont X pas dans l'envoi » (sous les fiches) sont orange. INCHANGÉ (R1/R2) : côté UB Invest « pas dans l'envoi », aucun montant ni écart chiffré, aucun « Prendre UB Invest », l'OPE reste hors de tout total UB Invest (aucun calcul de plus). Zéro impasse : « Signaler » (`CoreSignal`, `js/core/signal.js`, un code pour le Contrôle et Finance V2) copie un message pour le gestionnaire (numéro mal saisi) ou la DR (OPE pas rattachée), n'écrit RIEN ; échec = raison + « Réessayer ». La vue Structure montrait déjà ces OPE en orange (« absente d'UB Invest », « Seulement dans Grist »). Tests : `suite-controle-declare-dernier-envoi.js` (recette du fil expert : une OPE, neuf OPE, Signaler de bout en bout, en-tête, notes) et `suite-signaler.js`.
- **R4, négatifs masqués (23/12/2026)** : un négatif n'est ni compté ni affiché d'AUCUN côté tant que le bouton « Afficher les négatifs » est éteint. La valeur d'envoi qui se compare à la copie de Grist (somme des lignes de l'OPE : attribué, engagé, payé) se lit par `NegativeAmounts.read` (un négatif vaut 0, la même règle que `apply` pour la copie de Grist) : une OPE toute négative n'est plus « Ligne OPE pas à jour » (ni compteur, ni « Prendre UB Invest »), allumé elle se compare comme toute autre ; le disponible négatif (un dépassement) n'est PAS masqué ; `attW` (ce que le bouton écrit) ne dépend pas du réglage. Tests : `suite-controle-declare-dernier-envoi.js` (« R4 général » sur 2 réglages × 3 familles × 5 situations, page, disponible).
- **Recette du fil expert, 2e tour (23/12/2026)** : (1) le « Déclaré UB Invest » d'un programme ou du Total dont TOUTES les OPE sont absentes du dernier envoi (`totals.absentN > 0 && declN === 0 && bareN === 0`) dit « — », jamais un 0 (R1) ; (2) R4 : négatifs écartés, une OPE dont CHAQUE ligne d'envoi est négative (`unit.negOnly`) et que ni un budget de fiche ni rien d'autre ne tient (`attP` ≤ tolérance) est retirée de `units` dans `compute` (`unit.hiddenNeg`) : pas de ligne, pas de ✓, pas dans « N OPE », ni dans les compteurs ni dans « masquées » ; affichés, elle se compare comme toute autre ; (3) un attribué négatif (négatifs affichés) ne passe pas par « Engagé > attribué » (`casesOf` : `attO >= 0`) et n'a pas de taux (« — », survol « Attribué négatif ») ; la comparaison fiche ↔ UB Invest reste. Finance V2 lit le même `compute` : sa ligne disparaît aussi. **Tenue par un budget de fiche > 0** (`unit.negHeld`, règle posée le 23/12 et SOUMISE à Antoine, pas validée) : la ligne reste (le budget de Grist ne disparaît pas), son côté UB Invest dit « — », aucune anomalie de montant (budget, engagé, payé, « pas à jour »), aucune pastille ni ✓, aucun bouton qui écrit ; le programme et le Total comptent sa fiche à part (« dont X hors comparaison », `totals.heldN/heldP`, hors de `attPBase/attOBase`) et son engagé / payé hors taux (« hors taux » sous le montant, `totals.aeRate/cpRate`), sans jamais nommer un négatif ni dire « aucun montant déclaré » (UB Invest en déclare un, masqué : le texte dit « Rien à comparer dans cette vue ») ; négatifs affichés, elle se compare comme toute autre. Le payé n'est plus orange « au-dessus du déclaré » quand l'attribué est négatif. Le détail « par année » d'une OPE absente ou tenue par une fiche dit « — » côté UB Invest à chaque année et au total (jamais un 0 qu'UB Invest n'a pas envoyé) et ne met aucune année de la fiche en orange (`yearsTable`, `silent`).
- **« Signaler » = un seul texte pour le Contrôle et Finance V2 (23/12/2026)** : `CoreSignal.ASKS.absente` donne les trois demandes (à la DR : OPE à rattacher, constat « n'est pas dans le dernier envoi d'UB Invest » (le widget ne sait pas qu'elle n'est « pas rattachée »), demande « Peux-tu vérifier qu'elle est bien rattachée à son projet ? » ; à la gestion : Numéro à vérifier ; à la personne qui suit le projet : Fiche à relire) ; `CoreSignal.open` ouvre la fenêtre « Signaler à … » (la même que V2 : puces, message, « Copier le message », voile / Fermer / × / Échap) ; V2 lit ses `asks` ici. Le bandeau « Installé pas reçu » propose « Signaler » (et non « Ouvrir l'import ») quand la cause est une OPE absente du dernier envoi ; les deux boutons si d'autres causes s'y mêlent. Aucune écriture dans Grist.
  Les anomalies de la chaîne se calculent sur ce 0 (budget de la fiche ≠ UB Invest, engagé > attribué : « rien n'est déclaré à UB Invest pour cette OPE »).
- Tests : `tests/suite-controle-declare-dernier-envoi.js` (11 : cas de l'audit, balayage 4 × 4 montants × 4 situations d'envoi, absente, années, plusieurs lignes, sans N° OPE, page, clic de bout en bout + annulation du lot, refus de Grist, aucun bouton quand rien à prendre) ;
  `suite-controle-gestion.js` (neuf anomalies, le jeu de la page porte l'envoi et ses années), `suite-montants-negatifs.js`, `suite-financeur-reel.js` (le déclaré est celui de l'envoi). Trois mutations attrapées sur C1 ; pour C2, une mutation par page lisant les années (page OPE, fiche OPE, Structure, Dashboard, Contrôle) est attrapée par un test de comportement (lecture de la ligne OPE, anomalie sur une OPE absente, bouton qui ouvre au lieu d'écrire).
- **Engagé, payé et disponible** restent lus sur la ligne OPE de Grist (même famille que ce constat, hors périmètre : « Prendre UB Invest » les met aussi à jour avec le montant, mais le Contrôle ne les compare pas encore à l'envoi) : à voir avec Antoine.

### C1 « bis » : engagé, payé et disponible sont lus dans le dernier envoi aussi (recette du fil expert, 17/12/2026)
**Constat** : en cliquant « Prendre UB Invest » sur la capture de livraison, l'engagé passait de 11 700 à 26 000 et le payé de 7 800 à 20 000 : le Contrôle les lisait dans la copie de Grist, le même défaut que l'attribué, et la chaîne mélangeait deux sources.
- **Lecture** : `DashboardLogic.consommeSplit(lignes du dernier envoi)` → par N° OPE `{ AE, CP, dispoAE, dispoCP }`, calculé par `ImportHistoriqueLogic.aggregateOpe`, **la fonction qui écrit la ligne OPE** (valeur de la ligne la plus récente qui en donne une, jamais une somme ; `null` quand l'envoi ne donne rien). `unit.ae/cp/dispoAE/dispoCP` = l'envoi ; `unit.aeG/cpG/dispoAEG/dispoCPG` = copie de Grist. Une valeur que l'envoi ne donne pas garde celle de Grist ; une OPE disparue du dernier envoi n'a plus ni engagé ni payé (R2, « pas reçu ») ; sans envoi lu, la ligne OPE reste la source.
- **Anomalie** : `unit.staleFields` dit quels maillons diffèrent (`att`, `ae`, `cp`, `dispoAE`, `dispoCP`) ; le détail dit la valeur d'UB Invest puis celle de Grist (« engagé 26 000 € (Grist 11 700 €) ») ; le bouton « Prendre UB Invest : X » porte la valeur du premier maillon qui diffère et écrit tout ce qu'écrit l'import.
- **Contre-essai du fil d'audit (17/12)** : « pas à jour » se juge CLÉ PAR CLÉ (deux écarts opposés sur deux lignes OPE d'un même rang ne se compensent pas) et sur ce que le bouton ÉCRIT : `consommes.att` = la somme de TOUTES les lignes de l'OPE, négatifs compris (`unit.attW`), jamais le montant lu selon le réglage des négatifs ; sinon une ligne à 42 250 (48 750 − 6 500), négatifs masqués, restait « pas à jour » pour toujours.
- **Recette du fil expert (17/12)** : (1) une OPE partagée par plusieurs projets n'a jamais de ✓ (pastille grise « par projet » + ligne grise : deux projets qui se compensent font le même total ; la part de chaque projet se compare dans la vue Structure) ; (2) une OPE de Grist absente du dernier envoi (R2) : déclaré « pas dans l'envoi » (jamais un 0 d'UB Invest), pastille grise « absente », UNE ligne grise sans orange ni « Budget ≠ UB Invest », et le total dit « N pas dans l'envoi » (survol : combien d'OPE, combien de fiches) ; le budget des regroupements se compare sans elles (`totals.attPBase`/`attOBase`), comme l'installé ; l'en-tête d'un programme dit « N pas dans l'envoi » au lieu de « rien à vérifier » quand une OPE manque (une seule voix avec la ligne grise), et le survol de la pastille de budget d'un total donne l'arithmétique « fiches = X sur N OPE comparées + Y sur N pas dans l'envoi » (recette ok du 17/12, 429f14a) ; la question gris ou orange est posée à Antoine par le fil expert ; (3) une année sans colonne dans la fiche projet (2022, 2030) est dite « la fiche projet n'a pas de colonne 2022 », pas une erreur de saisie.
- **Reste hors lot** : le Dashboard lit encore le consommé de la ligne OPE (pourcentages, panneaux) ; à traiter avec lui si Antoine le demande.
- Tests : `tests/suite-controle-declare-dernier-envoi.js` (lecture, balayage 3 × 4 × 3, OPE disparue, même lecture que l'import, e2e du bouton), 4 mutations attrapées.

### Valeurs calculées par le script d'export (audit M10, 17/12/2026)
Le script (`resumer_ope`, `export_data.py`) calcule lui-même le **disponible** AE/CP (somme du positionné − somme du consommé, tous exercices ; faux pour une OPE en report) et la **part du projet** (attribué ÷ total du projet) : ce ne sont pas des champs d'UB Invest.
Le widget ne dit donc plus « calculé par UB Invest » (l'écart de disponible dit « calculé par le script, pas donné par UB Invest ») et le contrôle « parts d'un projet = 100 % » est retiré (la part fait 1 par construction, il ne pouvait rien dire). Le disponible n'est pas un enjeu d'Antoine (10/12) : on l'étiquette, on ne le soigne pas.
Reste côté script (fil Imports) : envoyer les champs de l'API tels quels s'ils existent.

## Financements sans N° OPE : dans le total d'UB Invest, listés, jamais écartés (R3, 14/12/2026)

**Antoine 14/12 15:26** : « les financements acceptés sans N° OPE : oui ils ont bien été attribués » ; « le total sans masse et le total des masses doivent être égaux, si écart anomalie à détecter ; on va éviter les calculs dans le widget autre que des sommes de lignes ».
Avant : ces lignes (736 658 € le 10/12, la plus grosse part de l'écart de 562 244 € avec le site) étaient rangées à part (`latestVersions(…).bare`) et ne comptaient dans aucun total ; le panneau disait « sans N° OPE (aucun montant) ».
- **Une seule lecture** : `DashboardLogic.noOpeLines(rows, lots)` (brut : `noOpeLinesRaw`) = les lignes du DERNIER envoi valide sans N° OPE, dernière version de chaque ligne (projet · financeur · ligne budgétaire), plus une ligne
  qui n'a ni N° OPE ni nom de projet ; chacune telle que l'envoi la porte (`id`, `Projet`, `Programme`, `Financeur`, `Montant_attribue`, `Attribue_AAAA`…), lue selon le réglage « Afficher les négatifs » comme tout l'export.
  Le filtre financeur n'y est PAS appliqué (chaque écran l'applique sur `Financeur`, comme pour `exportLines`). Le contrôle de gestion réutilise cette fonction, aucune copie.
- **Total d'UB Invest** : `exportReading` (`amount`, `read`, `noOpe`) et `reconcileAttribue(dataset, split, state, bareLines)` additionnent ces lignes avec les autres (`ubExport`). Dans la chaîne « hors filtres », chaque ligne est
  un financement sous la clé `sans-ope|id` (jamais un N° OPE) : un autre financeur → ①, une année décochée → ②, un filtre de liste → ③ (aucun projet ne la porte), sinon leur PROPRE cause « Attribué sans N° OPE »
  (`sans-ope`, jamais mêlée à « Dans UB Invest, pas dans Grist » : un financement attribué dont l'OPE n'est pas encore créée ou rattachée n'est pas un projet absent) les liste « Sans N° OPE · projet » avec leur montant (compteur « N lignes », jamais « N OPE »).
- **Pas de règle de plus** : aucun rattachement par le nom côté Dashboard (c'est celui de la vue Structure du contrôle de gestion), aucun calcul : des sommes de lignes. Un montant saisi dans Projets pour le même projet reste sa
  propre cause (« Saisi dans Projets ») : les deux lignes se compensent sans qu'aucune ne soit cachée.
- Tests : `tests/suite-dashboard-sans-numero-ope.js` (fonction partagée, lecture de l'export, chaîne ①②③, négatifs, 300 exports × 7 combinaisons de filtres, page) ; `suite-dashboard-rapprochement.js` mis à jour (une ligne sans N° OPE est « comptée »).
- **Contrôle de gestion, vue Montants (R3, 14/12/2026, recette du fil expert)** : `ControlGestionLogic.compute({ noOpe })` reçoit `DashboardLogic.noOpeLines` (page : `DashboardPage.state.noOpe`, lue selon le réglage des négatifs). Chaque financement
  devient UNE ligne (`unit.bare`, id `sans-ope|<id de la ligne d'export>`) du groupe « Sans N° OPE » (dernier du tableau, `C.NO_OPE`) : son montant est dans « Déclaré UB Invest » du total (`totals.attO` = `attLines` des OPE + `attBare`
  des financements, `bareN` lignes ; `totals.units` ne compte que les OPE), sous lequel le total dit « dont X sans N° OPE ». Une ligne sans OPE n'a ni installé (jamais « pas reçu »), ni engagé, ni payé, ni budget de fiche : aucune anomalie, aucun
  autre total ne bouge (la pastille de budget compare `attLines` aux fiches ; l'arithmétique de l'installé du survol ajoute « + Z sur N financements sans N° OPE »). Le taux du total se lit sur tout le déclaré. Le montant par année de la ligne
  (`Attribue_AAAA`) entre dans le total attribué de son année (« Comparer à UB Invest »). Filtre Financeur : appliqué à `Financeur` (InnovationS à défaut), les masquées sont comptées dans « N masquées » (le survol les détaille). Une ligne lue 0
  (négatif masqué, ou 0 € d'UB Invest) n'est ni listée ni comptée. Pastille grise « sans OPE » (R8 « attribué sans OPE ») ; le détail dit le constat, la cause (« UB Invest ne lui a pas encore donné de N° OPE » : OPE pas encore créée par le gestionnaire, ou pas encore rattachée par la DR) et le geste (le faire dans UB Invest ; à l'envoi
  suivant, puis l'import, la ligne rejoint son projet). Le projet de Grist qui porte le même nom (acronyme, `Noms_UB_Invest`, `Dossiers_UB_Invest`, casse et accents sans importance, jamais une ressemblance, jamais deux projets au même nom) n'est qu'une
  référence cliquable : aucun montant n'y est déplacé. Tests : `tests/suite-controle-gestion.js` (« R3 : … » règles pures et page).

## OPE du dernier envoi pas encore dans Grist : comptées et listées (Contrôle de gestion et Finance V2, 23/12/2026)

Antoine (23/12) : « normalement c'est vraiment en lecture seule sans calcul poussé ou recoupement d'info donc les totaux devraient être les bons ». Le tableau partait des lignes OPE de Grist et des fiches projet : une OPE présente dans le
dernier envoi mais pas encore importée n'était ni comptée ni listée, sans un mot.
- **Calcul** : `ControlGestionLogic.compute({ horsGrist: true })` ajoute une unité `offGrist` par N° OPE de `financeurs` (le dernier envoi) qu'aucune ligne OPE ne porte : des sommes de lignes, installé, engagé et payé lus par N° OPE.
  Comme une ligne OPE importée, l'OPE compte entière (tous ses financeurs), sous le financeur que dit l'export : **l'importer ne change pas le total**. Aucune anomalie, aucune écriture. `totalsOf` rend `offN` / `attOff`, compris dans
  `attO` et hors de la comparaison au budget des fiches. Les noms d'UB Invest viennent de `financeurSplit(...).names`.
- **Contrôle de gestion** : groupe « Pas encore dans Grist » (avant « Sans N° OPE »), pastille « à importer », bouton « Dans l'import » au détail ; la ligne Total dit « dont X pas dans Grist ».
- **Finance V2** : l'OPE d'un projet sans ligne OPE (nom exact) se dit sur la ligne du projet, avec « À importer » ; une OPE sans projet reconnu fait sa propre ligne, dans son programme d'UB Invest (ou « Pas encore dans Grist »).
  Dans l'onglet Import, elle reste dans la liste de son dossier (nouveau projet, projet à confirmer…) ; « Lire l'envoi » la compte dans le total du Dashboard.
- Tests : `tests/suite-controle-ope-pas-dans-grist.js` (règle générale « déclaré = somme des lignes du dernier envoi », « importer ne change pas le total », Contrôle, Finance V2, gestes).

## Menus et panneaux déroulants : un clic ailleurs et Échap les ferment (10/12/2026)

Antoine (10/12, « un détail non urgent ») : le panneau du bouton « Anomalies » s'ouvrait mais ne se fermait pas au clic ailleurs ; il fallait retourner sur le bouton. **Cause** : la page n'écoutait les clics que dans sa propre zone
(`#cg-root`, `#ih-root` : `root.addEventListener('click', …)`) ; un clic sur l'en-tête, le sous-header ou le fond de page n'arrivait jamais jusqu'à elle, et Échap n'était entendu que si le focus était dans la page. Mesuré dans un vrai navigateur
sur le Contrôle de gestion : un clic ailleurs fermait le panneau sur une ligne du tableau ou la légende, mais pas sur le titre du widget, la marge ni le fond sous le tableau.

**Règle (toute page, présente ou future)** : un bouton qui ouvre un menu, une bulle ou un panneau porte `aria-haspopup` et `aria-expanded` ; la page écoute le **document** (`document.addEventListener('click', …, true)` en capture, et `keydown` pour Échap), pas seulement sa
racine ; la fermeture retire la fenêtre sans tout redessiner (la ligne cliquée reste vivante) ; un panneau plein écran (`aria-modal`, comme les Alertes du Dashboard ou le menu des Instances) est refermé par son voile. Corrigés : Contrôle de gestion
(`closeOutside` / `escapeOutside` : Anomalies, bulle « Comparer à UB Invest », « Partagée ×N »), Import UB Invest (`closeMenusOutside` / `escapeMenusOutside` : Outils, Colonnes, menu d'une colonne, bulle d'aide, bilan ; le bouton « X k€ attribués » porte désormais
`aria-expanded`), Dashboard (Échap ferme les Alertes même focus sur la page). Déjà bons : Administratif (popovers, écoute document), OPE, Dashboard (voile).

**Garde-fous** : `tests/suite-clic-exterieur.js` éprouve chaque `[aria-haspopup]` affiché de six pages (Contrôle Montants et Structure, Dashboard, Import, OPE, Administratif) : ouvrir, puis un vrai clic (appui, relâchement, clic) sur l'en-tête, le fond de page, la zone de la vue,
un texte de la page, et Échap sur `<body>` ; il compte ce qu'il vérifie et refuse un bouton sans `aria-expanded` (impossible de savoir s'il est ouvert). La page de test n'a pas de mise en page : « affiché » = sans `hidden` / `.hidden`. Le parcours du vrai
navigateur (règle `menu-ouvert`, `menusSweep` de `tests/run-parcours.js`) refait la même chose avec la souris : clic sur le titre du widget, puis Échap focus retombé sur la page. Les deux échouent sur l'ancien code (vérifié par mutation).

## Copier un N° OPE, un montant ou un acronyme en un geste (10/12/2026)

Antoine (10/12) : « j'ai besoin de pouvoir copier-coller facilement les numéros d'OPE, les montants et les acronymes : soit tu me laisses sélectionner à la souris, soit une très discrète icône de copie, mais ça va peut-être alourdir ? ». **Pourquoi la sélection ne suffit pas** : un N° OPE
ou un acronyme est un BOUTON (il ouvre sa fiche, règle du 07/12) et un navigateur ne sélectionne pas le texte d'un bouton ; un double-clic ne prend de toute façon qu'un morceau de « OPE-2024-0609 » (le tiret coupe le mot) ; un montant est découpé par ses espaces.

**Ce qui est fait (`js/core/copy-value.js`, `CoreCopy`, `css/copy-value.css`)** : UNE seule puce « copier » pour tout le widget (un élément, créé au premier survol ; rien au repos, aucun ajout dans un tableau, aucune ligne qui grandit). Elle apparaît à côté de la valeur survolée
après 220 ms (traverser un tableau n'en fait pas apparaître), un clic copie la valeur exacte (« Copié » 1,3 s) ; Ctrl+C pendant qu'on survole une valeur, sans texte sélectionné, la copie aussi ; un texte sélectionné à la souris se copie comme toujours. Presse-papiers refusé (widget dans un
cadre sans autorisation) : la valeur est sélectionnée et la puce dit « Ctrl+C pour copier ». **Ce qui est copiable est reconnu à ce que c'est, pas à la page qui l'affiche** : un N° OPE (`OPE-AAAA-…`, copié tel quel) ; un montant exact (« 16 380 € », « −35 750 », « 8 532 916,52 € », avec ou sans « € » dès qu'il
a ses espaces de milliers) copié en NOMBRE (« 16380 », « -35750 », « 8532916,52 ») pour se coller dans un tableur ou Grist, jamais un montant arrondi (« 0,8 M€ »), une année, un compte ni un pourcentage ; un bouton qui ouvre la fiche d'un projet (`CoreCopy.PROJECT_REFS`) : son acronyme, sans l'étiquette de
type (« · Prolongation ») ni le nom du porteur de la carte ; `data-copy="valeur"` pour ce qu'une page désigne elle-même, `data-no-copy` pour exclure. Jamais dans un champ de saisie. Hors périmètre : les cartes du Kanban (glissables), les montants noyés dans une phrase (« 7 800 € attribués »), les noms de projet en texte brut de l'import.

**Où se pose la puce** (`place`) : jamais sur du texte, une icône ou un bouton voisin. Elle essaie l'angle haut-droit de la valeur (à cheval sur la marge de la ligne), puis à droite, à gauche, sous elle, l'autre angle, le bout de la cellule, et prend le premier endroit libre (échantillon de neuf points + `elementsFromPoint`). Une première version
posée à droite de l'acronyme cachait le début du N° OPE (« ATELIER ▢ OPE-2024-0001 »), une seconde, à l'angle, cachait la ligne du dessus d'une cellule à deux lignes serrées : d'où ce choix dynamique.

**Garde-fous** : `tests/suite-copier-valeurs.js` (valeurs reconnues et refusées, une seule puce, clic = presse-papiers, Ctrl+C survolé / sélection intacte, presse-papiers refusé, et un balayage des six pages qui relève avec ses propres critères tout N° OPE, montant exact et acronyme affiché et exige sa
puce avec la bonne valeur ; un bouton de projet avec un attribut inconnu de `PROJECT_REFS` le fait échouer) ; règle `copie` du parcours (`copySweep` de `tests/run-parcours.js`, vrai navigateur : puce affichée, dans l'écran, sans rien cacher, clic = bonne valeur, retirée quand le pointeur s'éloigne). Les deux échouent sans le module et avec une puce
posée toujours à droite (vérifié par mutation). **Une page nouvelle n'a rien à faire** ; son bouton de projet doit porter un attribut `data-…project…` listé dans `PROJECT_REFS`.

## Kanban : tous les projets, sans filtre (15/12/2026)

Antoine : « des projets n'apparaissent pas dans le Kanban quand aucun filtre n'est sélectionné ». Règle : **sans filtre ni colonne masquée, le nombre de cartes = le nombre de lignes de Projets**, quelles que soient les données
(`tests/suite-kanban-tous-les-projets.js`, 400 projets aux valeurs piégées dans tous les champs affichés). Les chemins par lesquels un projet sortait ou pouvait sortir du tableau :

- **Colonne hors de l'écran (cause reproduite)** : avec « À classer », six colonnes de 190 px minimum dépassaient à droite dès 1 250 px et moins (« Projet en cours » hors de l'écran à 1 100 px ; la barre de défilement est tout en bas
  d'une page très haute) ; même défaut à cinq colonnes entre 716 et 1 204 px. Les colonnes rétrécissent maintenant (`minmax(0, 1fr)` avec « À classer », 190 px au plus étroit sans elle) : **jamais de défilement horizontal**.
  Garde-fou : règle `colonne-hors-ecran` du parcours (toutes les colonnes entièrement à l'écran).
- **Une carte qui échoue** retirait toutes les autres (exception au dessin) : `safeCard` met une carte minimale (« Carte illisible », cliquable) ; `safeClassify` classe un statut illisible dans « À classer » ; un filtre qui ne sait pas lire
  une ligne la laisse affichée ; si le dessin échoue, l'erreur est dite avec « Réessayer » (jamais un tableau vide ou périmé en silence).
- **Colonnes masquées** (préférence retenue) : le bouton qui les rend dit combien de projets elles cachent (« Instruction (12) »), et le diagnostic d'accès (Alt+Maj+D) l'écrit avec le nombre de lignes de Projets lues par le widget.
  Une colonne repliée garde toutes ses cartes et son compteur.
- **Mesure en lecture seule** (`displayCheck`) : « Kanban : N projets dans des colonnes masquées, sur M lignes de Projets » ; M est ce que le compte a le droit de lire : une règle d'accès par ligne sur Projets cache d'autres lignes
  que le widget ne peut ni voir ni compter (à comparer avec le nombre de lignes de la table dans Grist).
- Les lignes homonymes (même nom, même type), les projets fils et les types inconnus ne retirent aucune carte (testé).

## Ouvrir le widget n'écrit rien d'inutile et relit peu (17/12/2026, audit M1 et M3)

Mesure de l'audit sur le jeu de test : 17 écritures au démarrage (31 `UpdateRecord Projets {Jalon_installation_fonds}`, deux créations puis une suppression de ligne de
préférences), une écriture `Page_courante` par clic, 54 lectures de tables (`Preferences_Widget` ×18, `_grist_Tables` ×7, `_grist_Tables_column` ×7). Chaque écriture
entre dans l'historique du document au nom de la personne qui OUVRE.

- **Page courante** : dans le navigateur seulement (voir « Dernière page ouverte »).
- **Reprise de l'ancien statut d'Installation** (`Statut_installation_fonds` → `Jalon_installation_fonds`) : plus faite à l'ouverture. La page, et la To Do, lisent
  l'ancienne colonne telle quelle (`InstallationLogic.rawJalonIndex`) : rien n'est perdu ; la nouvelle colonne est écrite quand la personne déplace le projet.
- **Ligne de préférences** : UN seul créateur, `CoreUtils.ensurePrefsRow(rows)` (js/core/utils.js). Une création en cours est attendue, jamais doublée (deux pages qui
  démarrent ensemble) ; une ligne créée pendant la session est reconnue même si la table a été lue avant. Une page n'écrit plus jamais `['AddRecord', PREFS_TABLE…]` :
  balayage dans `tests/suite-ouverture-sans-ecriture.js` (seule exception : la sonde d'identité de To Do, ligne créée puis supprimée aussitôt).
- **Lectures du démarrage** : pendant la fenêtre de démarrage (`openSharedWindow` → `closeSharedWindow`), `Preferences_Widget`, `_grist_Tables` et `_grist_Tables_column`
  ne sont demandées qu'une fois à Grist, **quel que soit l'appel** (`CoreGrist.getTable` partagé ou `docApi.fetchTable` direct : `installWindowReadCache`, js/core/grist-api.js).
  Toute écriture vide cette mémoire avant et après sa réponse ; un échec n'est jamais gardé ; fenêtre fermée, rien n'est gardé. Les tables de données ne sont jamais mises
  en mémoire (les pages les relisent pour voir les écritures des autres).
- **Pas fait** : le chargement différé des pages lourdes (Import 431 Ko, Instances 300 Ko) et les relectures faites À L'OUVERTURE d'une page (Import 16 tables, Instances 12) :
  ce sont des lectures de données, pas de préférences ; à traiter page par page.
- **Garde-fous** : `tests/suite-ouverture-sans-ecriture.js` (premier lancement : aucune donnée de projet écrite, une ligne de préférences gardée ; seconde ouverture : zéro écriture ;
  dix demandes simultanées = une création ; balayage du code ; lectures du démarrage ; écriture vide la mémoire), `tests/suite-navigation.js` (parcours de toutes les pages
  de la barre : aucune écriture), `__TEST_READS__` du faux Grist (une entrée par lecture arrivée au document).

### Alertes du Dashboard, onglet « Écarts » : le côté UB Invest est le dernier envoi (audit R1, 23/12/2026)
- Avant : l'onglet lisait `Lignes_OPE.Montant_attribue` (la copie que Grist garde depuis le dernier « Écrire ») sous l'étiquette « UB Invest (AE) » : le défaut C1, resté ici. Exemple (données inventées) : « UB Invest 20 150 € contre 48 100 €, écart −27 950 € » pendant que le Contrôle disait « pas dans l'envoi ».
- Maintenant : `OpeControlLogic.compute(dataset, { financeurs, consommes })` lit le dernier envoi par la même Map que le Contrôle (`state.financeurs`, négatifs selon le réglage) : somme des lignes de financement de l'OPE, par année aussi, consommé de l'import. La copie de Grist n'est plus que `item.ligne`, dite « Ligne OPE (Grist) » dans une note.
- OPE de Grist qui porte un montant mais n'est PAS dans le dernier envoi (R2) : statut `absent`, pastille « Absente » (le mot du Contrôle de gestion) en ORANGE « à vérifier » (règle d'Antoine du 23/12/2026 : ce n'est pas censé arriver, sauf erreur de saisie sur UB Invest), « UB Invest » et « Écart » « — » (aucun montant ni écart chiffré, hors écart cumulé), comptée dans « OPE à vérifier » et le badge de l'onglet (`counts.gaps`). Un bouton « Signaler » ouvre la même fenêtre que le Contrôle (`CoreSignal.open` : à qui, message à copier), sans rien écrire. Ligne OPE de Grist différente de l'envoi (`item.stale`) : note « pas à jour », « Prendre UB Invest » dans le Contrôle de gestion la met à jour.
- Sans aucun envoi lu, la ligne OPE reste la seule source (comportement d'avant). Garde-fous : `tests/suite-ope-control.js` (describe « le côté UB Invest est le dernier envoi », dont un test général contre le Contrôle sur 64 situations) et `tests/suite-dashboard-alerts-page.js`.
- **Contrôle de gestion, vue Montants : un regroupement « pas reçu » partout dit « — » (23/12/2026)** : quand TOUTES les OPE d'un programme ou du Total sont `consoUnread` (ni consommé, ni payé, ni installé lus, ou OPE absente du dernier envoi), l'engagé et le payé du regroupement affichent « — » (survol : « Pas reçu : le dernier envoi d'UB Invest ne porte ni engagé ni payé pour ces N OPE ») au lieu d'un 0 qui se lit comme une valeur ; une seule OPE reçue suffit pour que la somme soit un chiffre, et une OPE dont l'installé est lu garde son 0 (c'est une valeur). `totalsOf` donne `lineN` et `consoUnreadN`. Test : `tests/suite-controle-declare-dernier-envoi.js` (programmes ORPH, FARE, SAT, REV et Total).

## Finance V2 : la nouvelle page Finance, à côté de l'actuelle (23/12/2026)

Antoine, sur la maquette interactive : « ok pour la maquette, pour être non destructif, peux-tu me créer un onglet en haut financeV2 sans toucher à l'autre ? […] Les données sont connectées des deux côtés
proprement. » L'onglet **Finance ne change pas** (ni page, ni réglage) ; il ne disparaîtra que quand Antoine le dira.

- **Code** : `js/pages/finance-v2-logic.js` (règles pures), `js/pages/page-finance-v2.js` (page), `css/finance-v2.css` (préfixe `fv-`), section `#view-finance-v2`.
- **Données** : aucune lecture ni aucun calcul de montant à elle. Les tables de `CoreState` et l'envoi que `DashboardPage.loadExpenses` a lus, passés aux fonctions du Contrôle de gestion
  (`ControlGestionLogic.compute` et `totalsOf`). À filtre égal, les totaux sont ceux du Contrôle, à l'euro (`tests/suite-finance-v2.js`).
- **Une ligne = une OPE** sous son programme (ou son axe), une chose à faire d'abord : la plus en amont de la chaîne. « moi » = un bouton qui écrit, « autre » = un message à copier (« Signaler », aucune écriture),
  « suivi » = un retard en gris, sur l'exercice en cours, d'après l'Import BO (`Depenses_OPE`) ; muet s'il ne couvre pas cet exercice.
- **✓ = les mêmes montants (Antoine, 23/12/2026 : « là il dit ok deuxième colonne alors que pas les mêmes montants ? »)** : la coche sous « Attribué » ou « Installé » n'existe que si le total ET chaque ligne ont le montant
  du maillon d'avant (0,50 €). Sinon une pastille grise dit la différence des deux totaux et s'ouvre sur ses causes (`FinanceV2Logic.bridge` : attribué sans N° OPE, installé pas reçu, installé ≠ attribué), dont la somme EST
  la différence, au centime ; chaque cause montre ses lignes. Jamais de coche sous Engagé ni Payé (un avancement n'est pas une égalité).
- **Un montant en cause = une cellule orange** (`row.off`), même si la première chose à faire de la ligne est ailleurs ; les autres se disent « +1 » (`row.also`) et dans la ligne ouverte. Le compteur d'une colonne, la liste qu'il montre et ses cellules orange sont les mêmes lignes ; les retards ont leur compteur gris. **OPE de Grist absente du dernier
  envoi = orange, « Pas dans l'envoi »** (Antoine, 23/12/2026 : « ce n'est pas du tout censé arriver, sauf erreur de saisie sur UB Invest » ; la ligne « Où en est-il » de la fiche dit pareil), avec un message à copier : rien d'affiché côté UB Invest, aucun écart chiffré.
- **« pas reçu »** = une OPE du dernier envoi sans son installé, son engagé ou son payé (jamais de ✓) ; **« — »** = rien n'est attendu (pas d'OPE, OPE absente de l'envoi, exercice sans montant). La coche dit au survol
  pourquoi il n'y a pas de retard. **Taux** = engagé et payé ÷ attribué total, réattributions comprises (Antoine, 23/12/2026).
- **Un projet sans OPE dont le financement est accepté sans N°** : une seule ligne (le Contrôle en fait deux) ; mêmes unités, mêmes totaux.
- **Par exercice** : attribué des années choisies, engagé et payé de l'Import BO ; installé, taux et choses à faire restent sur tous les exercices, l'en-tête le dit. Aucune comparaison sur cette vue : ni compteur, ni cellule orange.
- **Écritures** : `ImportHistoriquePage.takeLigneAmountsNow` (« Prendre UB Invest »), `fixRangsNow` (« Remettre en ordre »), `ParentCheckUI` (projet parent), `CoreWrite.updateRow` sur `Lignes_OPE.Type_ligne_OPE`.
- **D'où vient chaque chiffre, au survol** (Antoine, 23/12/2026) : `sourcesOf` (page-finance-v2.js) donne la bulle de chaque en-tête et de chaque montant, Dashboard et Structure : source, date de l'envoi ou du BO, exercices.
  Quand un exercice est choisi, l'en-tête garde la source (« UB Invest, 2026 »). Une colonne neuve sans source fait échouer `suite-finance-v2.js`.
- **« Détail BO »** (menu des exercices, éteint par défaut) : les colonnes Engagé et Payé d'une vue par exercice, et l'engagé et le payé de l'Import BO dans la ligne ouverte.
- **Structure** (`page-finance-v2-structure.js`) : programme, projet, financements, Grist à gauche (montant de la ligne OPE), UB Invest à droite (dernier envoi). Mêmes rapprochements que la vue Structure du Contrôle ;
  « Régler » ouvre sous la ligne les gestes de l'onglet Import, les mêmes (`FinanceV2Import.inPlaceHtml`), sans changer d'onglet. **✓ seulement si les deux montants sont les mêmes** et que le Dashboard n'a rien sur cette ligne ;
  sinon la raison en gris (« Sans N° OPE », « OPE cofinancée », « OPE partagée », « Fiche ≠ attribué » avec « Voir la ligne »), hors du compteur d'écarts. Aucune ligne OPE dans Grist = « — », jamais 0.
- **Import UB Invest** (`finance-v2-import-logic.js`, `page-finance-v2-import.js`) : À régler (chaque bouton écrit un lot annulable), Prêts à écrire (« J'ai relu »), À signaler (message à copier), Rien à faire ; le BO et « Lire l'envoi » à côté.
  Tout passe par `ImportHistoriquePage` (`planOf`, `writeReadyNow`, `undoLotNow`) ; une écriture refusée remet le choix du brouillon, la ligne reste « À régler ». **Notes** : les cartes Plan d'engagement et RH de la page Finance.
- **Réglages** : `Preferences_Widget.Finance_V2` (Texte, JSON : `fin`, `neg`, `years`, `q`, `prog`, `statut`, `type`, `group`, `bo`), colonne créée au premier réglage changé, jamais à l'ouverture. Aucun `Dash_*` n'est lu ni écrit.
- La page vide « Suivi opérationnel » est sortie de l'en-tête le même jour (audit des parcours, étape 1).

## Vocabulaire du Contrôle de gestion : « Attribué » partout (E5, 23/12/2026)

Antoine a choisi « « Attribué » partout » pour le montant donné par UB Invest. La vue Montants dit donc « Attribué UB Invest », « Attribué par année », « Attribué par financeur »
et « attribué par UB Invest » ; la colonne du côté Grist dit « Montant projet Grist ». Les sections plus haut qui écrivent « Déclaré » racontent l'état d'avant cette date
(les clés du code, `attO` et `attP`, ne changent pas). L'anomalie s'appelle « Montant projet ≠ UB Invest » (mêmes mots que la colonne, recette du fil expert du 23/12).
