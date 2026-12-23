# Guide d'interface : lisible d'abord

Ce guide est lu avant de livrer toute interface du widget (page, fenêtre, volet, tableau). Il vient d'un constat d'Antoine (07/12/2026) :
les premières versions livrées sont trop souvent « brouillonnes et illisibles pour un humain ». Dans ce widget, **l'interface est la fonctionnalité** :
un écart que personne ne comprend en cinq secondes n'est pas livré.

Modèle à copier : la page **Instances** (`css/instances.css`). Mesure du 07/12 sur jeu fictif, 1280 px de large :

| Écran | Tailles de police | Couleurs de texte | Pastilles à l'écran | Caractères à l'écran |
|---|---|---|---|---|
| **Instances (référence)** | **5** | **3** | 20 | **688** |
| Dashboard, projets dépliés | 9 | 6 | 22 | 1 156 |
| Contrôle de gestion, Montants | 9 | 7 | 49 | 2 190 |
| Contrôle de gestion, Structure (dossiers dépliés) | 9 | 9 | 74 | 5 141 |
| Import UB Invest (review) | 10 | 7 | 20 | 3 913 |

Ce qui rend Instances lisible : un chiffre ou un état par tuile (20 px gras) avec un libellé de 11 px dessous ; une frise numérotée ; des cartes blanches
qui se ressemblent toutes ; un seul bleu pour ce qui est actif ; presque aucune phrase.

## 1. La règle d'or : trois temps, jamais plus

Un écran se lit **de haut en bas en trois temps** :

1. **Où est le problème ?** Une ligne de puces cliquables (un chiffre + 2 à 3 mots).
2. **Lequel exactement ?** Un tableau : une ligne = une chose.
3. **Que faire ?** Une action par ligne, à droite (jamais dans une phrase).

Corollaires :
- **Chaque information est dite une seule fois** sur l'écran. Si la ligne du tableau dit « 3 écarts », le détail ne le répète pas en badge, puis en puce, puis en phrase.
- Le **détail d'une ligne est une liste** (sujet · constat · action), pas un paragraphe, et pas plusieurs blocs titrés (« Dans l'import », « Correctifs proposés »…).
- **Un état par objet** : une ligne ne peut pas afficher à la fois un ✓ vert et « À régler ». Si deux états coexistent, ils ont deux colonnes différentes, nommées.
- **Une fenêtre ne redit ni son titre ni une autre ligne** (Antoine, point 15) : pas de ligne « Projet » qui répète le sujet ; si la fenêtre doit dire de quel projet il s'agit, il est dans le titre (sous-titre), sauf si une valeur affichée le dit déjà. Grist et export identiques = une seule ligne « Grist et export ». Gardé par `tests/suite-import-fenetres-sans-doublon.js` (ouvre toutes les cases d'un tableau réaliste).

## 2. Le budget de lisibilité (à ne pas dépasser, par écran)

| Mesure | Plafond | Pourquoi |
|---|---|---|
| Tailles de police | **5** (voir §3) | Instances en a 5 ; les écrans à 9 ou 10 tailles ont une hiérarchie illisible. |
| Couleurs de texte | **4 par ligne** : texte, secondaire (gris), accent (bleu), + 1 couleur d'état ; **5 par écran** (le vert « validé » et l'orange « souci » peuvent y coexister ; le blanc d'un bouton plein ne compte pas) | Mesuré par le parcours (`couleur-ecran`, `couleur-ligne`). Un seul gris de texte (`--text-muted`), un seul bleu de texte (`--accent-ink`). |
| Pastilles par ligne de tableau | **2** (état + compteur) | Les lignes à 3 pastilles et un triangle ne se lisent pas. |
| Libellé d'une pastille ou d'un bouton | **3 mots** | Une pastille n'est pas une phrase. |
| Texte coupé | **jamais net** | Un texte coupé finit par « … » (dans un bloc, pas une boîte flex) et dit son texte entier en infobulle (`js/core/cut-tip.js`, posé tout seul) ; la barre de filtres d'une page tient sur UNE ligne à 1100 px. Règles `coupe` et `barre` du parcours. |
| Constat dans un tableau | **10 mots** | Au-delà : le texte long va dans une bulle « ? » ou un volet replié. |
| Paragraphe visible sans clic | **2 lignes** | « Lecture : … » de 3 lignes en bas de page = bulle « ? ». |
| Colonnes d'un tableau | **7** | |
| Explications permanentes à l'écran | **0** | Légende, mode d'emploi, définitions : bulle « ? » (`HelpTooltip`). |

## 3. Typographie (police Manrope, jetons de `style.css`)

Cinq rôles, pas une taille de plus :

| Rôle | Taille / graisse | Usage |
|---|---|---|
| Chiffre clé | 20 à 22 px / 800 | Le chiffre d'une tuile, un total. |
| Titre | 16 px / 800 (titre de page 19 px) | Titre de page ou de section. |
| Texte | 13 px / 500 à 700 | Le contenu : noms, valeurs, boutons (12,5 px accepté pour les boutons-puces). |
| Secondaire | 12 px / 600, couleur `--text-muted` | Libellé sous un chiffre, précisions, dates. |
| Étiquette | 11 px / 800, majuscules, `letter-spacing:.06em` | **En-têtes de colonnes uniquement.** |

À proscrire : 9, 10, 10,5, 11,5, 12,5, 13,5, 14, 14,5, 15, 17, 18 px (17/12/2026 : plus aucune dans les feuilles de style, gardé par `tests/suite-budget-ecran.js` ; un écran garde 5 tailles au plus, règle `police` du parcours). Un texte qui doit rester lisible n'est jamais en dessous de 11 px. Les nombres sont alignés à droite avec `font-variant-numeric: tabular-nums`.

## 4. Espacement et formes

- **Échelle d'espacement : 4 · 8 · 12 · 16 · 24 px.** Ni 5, ni 7, ni 10.
- Écart entre cartes : 12 px. Marge intérieure d'une carte : 12 à 16 px. Hauteur minimale d'une ligne de tableau : 40 à 44 px ; en-tête de colonne : 34 px.
- **Rayons** : pastilles et boutons-puces 999 px ; cartes 16 px ; sous-blocs 12 px ; champs 7 à 8 px.
- **Une carte = une idée.** Si une carte contient un titre, un chiffre, des puces, une légende et deux lignes de précisions, c'est deux cartes (ou une carte et une bulle).
- Aucun bloc qui occupe de la place sans rien dire (une carte presque vide à côté de deux cartes pleines : la retirer ou la fusionner).
- **Économie de place verticale** (règle d'Antoine) : un nouveau sélecteur ou onglet va dans le bandeau existant, jamais sur une nouvelle ligne ; la hauteur des cartes ne grandit pas ; les bilans et journaux vont dans un volet replié ou une bulle.

## 5. Couleurs d'état : un vocabulaire, partout

**Tableaux de comparaison et d'import : trois états, plus le vert « validé »** (Antoine, 07/12/2026, « il faut HARMONISER : ORANGE = soucis, BLEU = modification, GRIS ou BLANC = inchangé, là il y a encore quelques freestyle » ; puis, 21:27 : « le vert c'est pour les éléments validés, genre le tick pour dire que c'est équivalent, les 100 % etc. »).
Dans le tableau d'import UB Invest et ses fenêtres (récap, rattachements, sens inverse, correspondances), et à appliquer au Contrôle de gestion :

| Couleur | Sens | Exemples |
|---|---|---|
| **Orange** (`--ih-maybe`) | un souci : à confirmer, en erreur, absent de Grist | « À régler », « Fin avant l'ouverture », financeur « MESRI ? » |
| **Bleu** (`--ih-new`) | une modification : ajout, remplissage, retrait, rattachement | « Modification », « Ajout », case qui sera écrite, ligne qui sera retirée |
| **Gris ou blanc** (`--ih-same`) | inchangé, information, mis de côté | case identique, « Plus tard », date d'instance absente de l'export |
| **Vert** (`--success`, `--success-text`) | **validé** : équivalent des deux côtés, 100 % exact, enregistré, prêt | coche ✓ « conforme » du Contrôle de gestion, « 100 % » consommé, « ✓ enregistré », « prêt » |

Interdits : rouge, violet, jaune, **italique**, et tout style propre à une seule case (un ajout est bleu comme une modification : le mot « Ajout » le dit). Le fond dit l'état, le texte
et le liseré ne reprennent que ces couleurs. **Le vert dit « validé », rien d'autre** : une coche, un chiffre exact (100 %), un « enregistré », un « prêt » — jamais en fond de ligne, jamais pour un état en cours, jamais « pour faire joli » ; un sélecteur vert porte `.is-ok`, `.is-full`, `.is-ready` ou `.db-saved` (le test `tests/suite-da-vert-valide.js` l'impose). Dans le tableau d'import, les ✓ restent gris (point 12 d'Antoine). Seule autre exception : le bouton rouge qui **confirme une suppression** (`.ih-cbtn.is-danger`), parce que c'est une action, pas un état. Dans un tableau à deux côtés, la colonne du milieu n'a **aucun fond propre** : elle prend la couleur de sa ligne (blanc sur blanc, gris sur la ligne de programme).
Un nouvel état ne crée pas une couleur : il prend l'une des trois. Mise en œuvre : les jetons `--ih-new`, `--ih-maybe`, `--ih-same` de `css/import-historique.css` (`--ih-sure` et `--ih-bad` n'existent plus) ;
le test `tests/suite-import-couleurs.js` mesure les couleurs calculées de chaque case sur un tableau qui montre tous les états et échoue sur toute autre couleur ou sur un italique.

Vocabulaire général des autres écrans :

| Sens | Jeton | Où |
|---|---|---|
| À corriger / bloquant | `--danger` (rouge) | Écart avéré, manquant, erreur. |
| À confirmer / à régler | `--warning` (orange) | Rien n'est faux, mais une décision est attendue. |
| Réglé / conforme | `--success` / `--success-text` (vert) | ✓, « prêt », « à jour ». |
| Actif / action | `--accent` (bleu) | Sélection, bouton principal, lien. |
| Neutre | gris (`--text-muted`, `--surface-sunken`) | Tout le reste. |

**Orange et rouge = un problème, seulement.** Jamais une couleur « de marque » ou « pour que ça ressorte » : une étiquette de financeur (Idex…), de programme, de type ou d'instance
prend le gris ou le bleu ci-dessus (gris soutenu pour la mettre en avant). Cas d'école (07/12, Antoine) : « Idex a une étiquette orange, ça fait penser à une erreur » : l'étiquette est grise,
et seul un financeur **absent** de Grands programmes (« MESRI ? ») reste orange. Un test (`suite-import-bailleur.js`, « Orange réservé aux problèmes ») balaie les feuilles de style.

**Thème clair ET thème sombre : le widget suit Grist (15/12/2026, Antoine : « le widget ne semble pas adapté au mode sombre, à corriger partout » puis « oui pour un vrai thème sombre »)** : l'API de widget de Grist pose `color-scheme: dark` et `data-grist-appearance="dark"` sur `<html>` quand l'utilisateur a le thème sombre de Grist (ou « suivre le système » en système sombre) ; le widget a donc deux jeux de couleurs, choisis par ce seul sélecteur (aucun JS) : `style.css` (jetons du clair dans `:root`, du sombre dans `html[data-grist-appearance="dark"]`) et `css/theme.css` (alias de couleurs, pastilles de statut du Dashboard `--st-…`, jetons propres à chaque page, couleurs tournantes). Cas réel qui a tout déclenché : chiffres blancs sur blanc dans les cases du budget de la modale projet, vus chez une collègue en thème sombre.
Règles, **à suivre pour tout écran, fenêtre, pastille ou graphique neuf** :
- **Aucune couleur en dur dans une feuille de style ni dans le code d'une page** : un jeton de `style.css` (`--surface`, `--text`, `--text-muted`, `--border`…), sinon un alias (`--bg-xxxxxx` fond, `--fg-xxxxxx` texte, `--bd-xxxxxx` liseré : le nom dit la valeur claire d'origine) ; une couleur vraiment neuve = une ligne dans `css/theme.css` (clair + sombre). Exceptions fermées (`tests/suite-theme-sombre.js`) : texte blanc sur un fond plein coloré, ombres, voiles de fenêtre, feuilles de papier (A4, page PDF, curseur d'interrupteur).
- **Un texte COLORÉ prend le jeton « encre »** (`color:var(--accent-ink)`, `--accent-hover-ink`, `--success-ink`, `--warning-ink`, `--danger-ink`, et les jumeaux locaux `--ih-new-ink`, `--ok-ink`…) ; un FOND coloré garde le jeton plein (`background:var(--accent)`). En clair les deux valent la couleur d'origine ; en sombre l'encre est éclaircie pour rester lisible sur un fond sombre ou teinté. Un texte sur `background:var(--text)` (toast, bulle d'aide) prend `color:var(--inverse-fg)`.
- **Tout champ dit lui-même sa couleur de texte ET son fond**, jamais « ce que le navigateur choisit ». Un message ou un bandeau d'erreur est lu comme un champ : texte jamais proche de son fond (3:1 au moins ; 4,5:1 pour un champ).
- Une couleur posée par le code d'une page (pastille de statut, accent d'une colonne) passe par des jetons (`var(--st-en-cours-bg,#e8f0fe)` : clair en repli), jamais par un `style="color:#…"`. Un widget imbriqué (Grist-BI, publipostage+) reçoit le thème par le pont (`js/core/grist-bridge.js`).
- Garde-fous : `tests/suite-theme-sombre.js` (contraste de chaque couple de jetons dans les deux thèmes, aucune couleur en dur, alias définis des deux côtés, composants rendus pour de vrai), `tests/suite-modale-contraste-champs.js` (tous les champs et messages d'erreur de la modale projet, en clair et en sombre, dans trois états), et le **parcours** : `node tests/run-parcours.js --theme=sombre` (règle `contraste` : AUCUN texte affiché ne se fond dans son fond, après chaque clic ; elle tourne aussi en clair).

Règles : **la couleur n'est jamais seule** (toujours un mot ou une icône en plus : daltonisme, impression). Pas de violet, jaune, rose « décoratifs » : une couleur de plus = un sens de plus à apprendre.
Contrastes : `--text-muted` ≥ 4,5:1 (valeurs déjà posées dans `style.css` ; ne pas éclaircir).

### Instances, étape Invités : présence prévue ≠ présence constatée (Antoine, 14/12/2026)

« Séparer un peu les couleurs de la présence théorique (colonne Réponse) et de la présence réelle (Appel). » Deux présences, **deux familles de couleurs qui ne se mélangent jamais** :

| Présence | Colonne | Couleurs | Sens |
|---|---|---|---|
| **Prévue** | Réponse | **bleu** = viendra · **gris** = excusé(e) · **orange** = à confirmer | ce que la personne a répondu à l'invitation |
| **Constatée** | Appel du jour | **vert** = présent(e) · **rouge** = absent(e) | ce qui s'est passé |

- La **ligne** de l'invité prend la couleur de la présence qu'elle montre : bleu pâle ou gris pâle tant qu'il n'y a pas d'appel, vert ou rouge pâle une fois l'appel fait (`InstancesLogic.presenceTone`) ; une seule présence par ligne, la constatée remplace la prévue.
- Un **filet** sous « Réponse » (bleu) et sous « Appel du jour » (vert) rappelle la famille ; l'infobulle du bouton de tri dit « présence prévue » / « présence constatée ». Le résumé « Invités » de la vue d'ensemble suit la même règle (réponse = bleu / gris).
- **Jamais de vert ni de rouge dans la colonne Réponse, jamais de bleu dans Appel** : une nouvelle pastille de présence prend une couleur de SA famille. Les teintes sont des variables (`--prevu`, `--reel-ok`… en tête du bloc « Deux présences » de `css/instances.css`). Garde-fou : `tests/suite-instances.js` (« présence prévue et présence constatée : jamais la même couleur », qui lit les couleurs calculées des pastilles, lignes, en-têtes et du résumé).

### Glyphes : un signe = un sens

| Signe | Sens unique |
|---|---|
| ✓ | conforme / réglé |
| ≠ | valeurs différentes (Grist ≠ export) |
| ≈ (gris) | **nom coupé** : l'acronyme de Grist est le début du nom de l'export (l'import l'avait raccourci) ; ni ✓ ni ≠, un seul geste « Rétablir le nom complet » |
| ✕ | manque / absent |
| ? | à confirmer |
| ▲ (triangle plein) | **à régler dans l'import** (et rien d'autre) |
| ⏱ | mis de côté (« Plus tard ») |
| ⚡ | réglé automatiquement à « Écrire » |
| personne / boîte / flèches ⇄ | type d'une ligne OPE : RH / Projet / Reversement (`OpeType`, à gauche du N° OPE ; sans type, rien) |
| contour pointillé | valeur devinée, pas encore écrite (page OPE : « Valider » l'écrit) |

Au 07/12, le même triangle orange désigne **deux choses différentes** sur le Dashboard : un souci d'accès à Grist (pastille de l'en-tête, répétée à droite du bandeau de filtres) et « à régler dans l'import » (ligne d'un projet). À ne pas multiplier. Avant d'inventer un signe, regarder ce tableau.

### Filtres et listes (08/12/2026)

- **Un seul filtre Financeur** (InnovationS / Idex / Les deux), dans le sous-header (`SubNav`), retenu par utilisateur, actif sur **toutes** les vues Finance (Dashboard, Import, Contrôle montants et structure, OPE, Plan, RH). Jamais un second sélecteur de financeur dans une page : `tests/suite-financeur-sous-header.js` balaie les vues. Plan et RH ne sont pas rangés par financeur : la pastille « InnovationS seulement » le dit.
- **Anomalies** : un seul bouton « Anomalies » dans la barre existante (composant `AnomaliesPanel`), jamais de grosses cartes de compteurs ; le panneau liste les cases avec leur nombre, le bilan en gris dessous ; les filtres choisis sont des puces bleues retirables dans la légende du tableau.
- **Jamais une liste de projets en texte** dans une cellule : au plus deux noms, puis « +N » ou une pastille cliquable (« Partagée ×N » ouvre la fenêtre des parts). Même règle dans le panneau « Rapprochement avec UB Invest » du Dashboard : « N projets » puis une ligne par projet (acronyme cliquable + montant), 5 visibles puis « Voir les N autres » ; le parcours la vérifie (règle `liste-projets`, panneau ouvert). Un nom (projet, titre d'export) ne passe pas trois lignes (le titre au survol dit le reste) : une ligne ne grandit pas à l'infini.
- **Un nombre dit son unité** quand une colonne en mélange (« 4 OPE », « 50 projets »), et une pastille qui ne porte pas sur toutes les lignes dit sur lesquelles (survol et légende).
- **OPE partagée** : chaque côté montre la **part du projet** ; le total de l'OPE n'est dit qu'en gris dans la fenêtre « Partagée ×N ».

## 6. Tableaux, listes, détails

- Texte à gauche, nombres à droite, état à droite ; un en-tête court (1 à 2 mots) par colonne.
- **Une ligne = un fait.** Pas de ligne qui mélange un nom, 2 statuts, 3 compteurs et un triangle.
- **Compter plutôt qu'énumérer** : « 3 écarts » dans la ligne ; la liste au dépliage.
- **Détail d'une ligne** : `[point d'état] [sujet en gras] [constat ≤ 10 mots] [action à droite]`.
  - Valeurs qui diffèrent : `ancienne valeur (barrée, grise) → nouvelle valeur (grasse)`, jamais une phrase « Grist « 01/04 » ≠ export « 01/01 » ».
  - Action : bouton bleu clair = un choix à faire ; texte vert avec ⚡ = réglé tout seul ; bouton gris = à faire à la main. **Un seul type de bouton par sorte d'action**, légende donnée une fois en haut de l'écran.
- Les liens de navigation (« Ouvrir le projet », « Voir dans l'import ») sont dans l'en-tête du détail, jamais mêlés au texte.
- État vide : une phrase et, si possible, une action. État chargé trop long : une ligne « Chargement… » qui ne décale rien.
- **Longues listes : champ de recherche dynamique dès dix choix** (Antoine, 15/12/2026 : « ici dans la partie installée chez il me faudrait un champ de recherche. Plus globalement, vérifier s'il reste des drop down sans champ de recherche dynamique »). Composants communs, jamais une copie :
  - une **référence à une table** (structure, établissement, personne, poste, ligne OPE, projet…) : le champ `cp-ref`, `PosteModal.searchableRefSelect(parent, id, libellé, table, [champs], valeur, colonne, { sorted, className })` (acronyme + nom complet en grisé, tous les mots tapés doivent s'y trouver, ↑/↓/Entrée/Échap, « + Créer… » si rien ne correspond, `setValue(id)` pour préremplir) ;
  - un **choix dans une liste de textes** (personnes de la To Do, modèles Publipostage+, tables, éléments d'une correspondance, valeurs d'une colonne Choice) : `SearchSelect.field(select, { placeholder, min })` ou `data-ss="closed" data-ss-variant="field"` (le `<select>` reste la source de vérité, même id, mêmes « change » ; taper ne change rien, Entrée ou un clic choisit, Échap et un clic ailleurs rendent la valeur d'avant ; la liste s'ouvre vers le haut quand le champ est en bas d'une fenêtre ; `data-ss-pin` garde « + Créer… » toujours affiché ; après un `innerHTML` des options, `SearchSelect.reload(select)`) ;
  - un **menu** des Instances : un `filterInput(...)` et `ftAttr(...)` sur chaque ligne dès huit entrées.
  - Restent natives, avec leur raison : les listes **courtes et fixes** (type de ligne OPE à 3 valeurs, statut, étape, nature d'une ligne : moins de dix choix, une recherche y serait plus longue que la lecture).
  - Garde-fou : `tests/suite-listes-recherche.js` classe chaque `<select>` du code (recherche / courte / façade cachée) : un `<select>` de plus fait échouer le test et dit quoi décider ; et aucun `<select>` visible de dix choix ou plus sans champ de recherche (fenêtres ligne OPE, structure, personne, projet, To Do).
- Filtres retenus par utilisateur sur toute nouvelle vue.

## 7. Mots

- Titres de 2 à 6 mots. Boutons : un verbe (« Écrire », « Rattacher »).
- Le vocabulaire est celui d'Antoine : « Import UB Invest » = totaux par OPE ; « Import BO » = détail des dépenses. Pas de mot interne qui ne figure pas à l'écran ailleurs (« famille », « dossier » seulement s'ils sont définis dans une bulle).
- Pas de phrase qui commence par « Aucun… » dans un état sain si un ✓ suffit.
- Les explications de colonne Grist (champ Description) passent par `HelpTooltip` : « ? » sur chaque champ qui en a une.
- **Un nom de projet dit lequel (Antoine, 07/12/2026 : « comme pour les dates »)** : toute colonne, tout champ de recherche, tout lien qui montre le nom d'un projet se nomme « Acronyme » ou « Titre complet », jamais « Projet » tout court. L'acronyme est le défaut partout ; le titre complet se lit dans la fiche ou la ligne grise sous l'acronyme, et côté export UB Invest.

## 8. Interactions (rappels de l'audit du 10/11)

- Actions destructives annulables (Ctrl+Z) ; confirmations en boutons colorés ; **jamais de bouton grisé sans explication** (la raison au survol ou dessous).
- **Grisé : un seul rendu, partout (23/12/2026, lot 2 de l'audit d'interface)** : fond gris, texte gris qui se lit (≥ 4,5:1 dans les deux thèmes), icône éteinte (une icône seule ne doit jamais avoir l'air de répondre), curseur barré. La règle est dans `style.css`, aucune page n'en écrit une autre (ni opacité, ni couleur). La raison est l'infobulle de l'élément lui-même : `CoreUtils.greyOut(bouton, 'raison')` pour griser, `greyOut(bouton, '')` pour rendre le bouton et son infobulle ; dans un gabarit, `disabled` et `title` vont ensemble. Garde-fous : `tests/suite-grise.js`, règle `grise` du parcours.
- Tout se fait aussi au clavier : Tab, Entrée, Échap ; focus visible.
- **Zone de clic : 24 px au moins, en hauteur et en largeur (23/12/2026, lot 2 de l'audit d'interface).** C'est la zone qui RÉPOND qui compte, pas le dessin : une petite icône reste petite, son bouton porte `position:relative` et un `::before { content:""; position:absolute; inset:-4px; }` qui agrandit la zone sans rien déplacer. Un bouton qui écrit tout de suite dans Grist (barre « Relu / Signature / Signé ») a son dessin à 24 px et ses mots entiers. Deux piles serrées sont assumées : les trois actions d'un point d'ordre du jour, les sous-étapes de l'UB. Garde-fous : `tests/suite-zones-clic.js`, règle `cible` du parcours (hors anciennes pages Finance et Annuaire).
- Dans la page Instances, `.in-root button{color:inherit}` est plus fort qu'une classe seule : un bouton à fond plein s'écrit `.in-root .in-xxx{…;color:#fff}`, sinon son texte sort noir sur bleu.
- **Tout onglet, sous-onglet ou entrée de navigation s'ouvre dans un nouvel onglet du navigateur au clic molette / Ctrl+clic** (Antoine, 30/11 puis 08/12/2026 : « on n'oublie ENCORE des consignes, c'est maladif »), et le nouvel onglet retrouve la même page, sous-page et onglet. Un onglet neuf = un bouton `data-…-tab` qui marque l'onglet en cours (`aria-selected` / `aria-pressed`) **et une ligne dans le registre** (`NavHistory.TAB_GROUPS` ou `NewTab.EXTRA_TABS`) ; l'infobulle et le reste sont génériques. Exempt : les onglets d'une fenêtre (fiche projet, diagnostic). Garde-fous : `tests/suite-new-tab-balayage.js` et le kind `nouvel-onglet` du parcours.
- **Aller à la ligne d'un projet dans une autre page (23/12/2026)** : un élément `data-goto="notif|conv|install:<id du projet>"` et rien d'autre à câbler (`js/core/project-focus.js`) : la page s'ouvre sur sa ligne, entourée deux secondes, malgré un filtre ou un volet replié, **sans enregistrer un seul réglage** ; une saisie en cours pose la question d'abord ; clic molette et Ctrl + clic marchent. Jamais « ouvre telle page puis cherche-le ». En tête de la fiche projet, la ligne « Où en est-il » (`js/components/project-way.js`) dit les cinq étapes : **vert = validé, tout le reste gris** (ni orange, ni bleu, ni montant) ; ‹ › passent au projet précédent / suivant de la page d'où l'on vient. Garde-fou : `tests/suite-ou-en-est-il.js`.
- Un seul bouton principal (bleu plein) par zone.
- **« Choisi » n'est jamais en bleu plein (23/12/2026, lot 2 de l'audit d'interface).** Un seul choix dans une barre = pilule blanche à texte bleu (`--accent-hover-ink`) ; une ligne de menu ou un choix parmi plusieurs = fond `--accent-soft`, même texte. Le bleu plein reste à l'action principale. **Quatre hauteurs de bouton à texte** : 36 (page, fenêtre), 30 (onglet, puce, action de ligne), 26 (dans une barre d'onglets de 30), 24 (dans une cellule). Un socle de page (`.in-root button…`) s'écrit avec `:where()`, sinon il bat les classes. Les anciennes pages Finance gardent leur allure. Garde-fous : `tests/suite-zones-clic.js`.
- **Toute fenêtre (`.cp-modal`) suit la base commune `js/core/window-guard.js`** (audit approfondi M4, 17/12/2026 : « aucune fenêtre ne retient Tab, Échap ne dit rien après une saisie, la croix perd la saisie sans question »). Rien à câbler dans une fenêtre neuve : une croix `data-cp-close`, un bouton « Annuler » `data-cp-cancel`, et c'est tout. **Tab reste dans la fenêtre du dessus** (dernier → premier, Maj+Tab inverse), **le focus entre à l'ouverture et retourne au bouton qui l'a ouverte**, et **la croix ET Échap posent la même question dès qu'il y a une saisie** : « Abandonner la saisie ? » avec « Continuer la saisie » (par défaut, bouton plein) et « Abandonner » ; la question remplace le pied de la fenêtre (même hauteur, rien ne se recouvre), le reste de la fenêtre ne répond plus, Échap pendant la question = « Continuer la saisie ». « Annuler » est un geste explicite : il ferme sans question. Pas de question non plus pour une fenêtre sans champ (formule à copier, avis) ni pour la création d'un projet dont le brouillon est gardé (`ProjectDraftUi.safeToClose`). Garde-fou : `tests/suite-fenetre-base-commune.js` (les six sortes de fenêtres + un balayage du code : une fenêtre sans `data-cp-close` doit être inscrite avec sa raison).
- **Zéro impasse : aucun message de refus ou d'alerte sans bouton qui règle le problème** (Antoine, 08/12/2026 : « zéro impasse, on l'avait dit… et toi tu me codes un bouton qui dit qu'il ne sert à rien et qui ne propose même pas de correction »). Un bouton qui répond « ne peut pas être fait ici » est un bug, pas une protection : faire l'action en demandant confirmation (bouton coloré qui rappelle ce qu'elle emporte, annulable par Ctrl+Z), ou proposer l'action voisine qui règle la cause (« Retirer du projet »), ou « Réessayer » pour une panne. « Compris » et « Fermer » ne règlent rien. Seuls les messages de saisie d'une fenêtre (`.cp-error` : le champ est l'action) s'en passent. Tests : `tests/suite-zero-impasse.js` (dans le code : chaque `role="alert"` a son bouton ou son lien ; **aucune dette depuis le 08/12** : Import (« Réessayer l'écriture », « Recharger le fichier », « Relire Grist », « Réessayer »), Contrôle de gestion et mail de visa corrigés, toute nouvelle alerte sans action fait échouer la suite) et la règle `impasse` de `tests/parcours/audit-dom.js` (à l'écran, sur le vrai widget).
- **Une action posée au brouillon n'est jamais une impasse** (Antoine, 07/12/2026 : « c'est ok qu'elle soit au brouillon et que je relise, mais ne me laisse pas dans une impasse… propose-moi « Écrire » directement, je relis et pouf ça part »). Juste après le geste, la fenêtre de confirmation « Écrire dans Grist » (récap, « J'ai relu », bouton) s'ouvre toute seule ; « Retour » laisse le choix au brouillon, et le correctif garde un bouton **« Écrire maintenant »** à côté de lui. Un texte « sera fait à « Écrire » » sans bouton à portée de main est interdit. Test : `tests/suite-structure-compare.js` (« tout correctif qui se pose au brouillon… »).

## 9. Avant de dessiner : quelle maquette ?

**Toute maquette proposée à Antoine est interactive** (consigne du 07/12 : « propose-moi des maquettes interactives »). Une image ou un « avant / après » statique ne compte pas : il doit pouvoir cliquer, déplier, filtrer, survoler, avec des données fictives réalistes, à 1100 px de large.

| Travail | Maquette demandée |
|---|---|
| Nouvelle page, refonte structurante | **Maquette interactive validée par Antoine avant le code** (Artifact « Design » ou page HTML cliquable) |
| Un bloc d'une page existante (détail, fenêtre, volet) | **Mini-maquette interactive** du seul bloc (états replié / déplié, survol, action) |
| Micro-modification, correctif | Pas de maquette : capture à 1100 px après |

**Ne pas refondre ce qui est déjà accepté.** Quand Antoine a validé une version livrée (live), on ne propose pas une autre version à la place : seulement des micro-modifications, une capture à l'appui.

Ordre de travail : 1) écrire en une phrase **la question que l'écran pose à l'utilisateur** (« Quels projets d'UB Invest manquent au Dashboard, et que faire ? ») ; 2) lister les informations **dont il a besoin pour répondre** (le reste va en bulle ou disparaît) ; 3) dessiner en 3 temps (§1) ; 4) coder ; 5) relire avec la checklist.

## 10. Checklist de relecture visuelle (à passer avant chaque livraison)

Joindre à la livraison une capture **à 1100 px de large** (largeur d'un widget encastré), avec **au moins 8 lignes réalistes**, dépliées. Cocher :

**Lecture**
- [ ] **Test des 5 secondes** : quelqu'un qui n'a jamais vu l'écran dit, en 5 secondes, où est le problème et ce qu'on peut faire.
- [ ] Les trois temps sont visibles (où / lequel / quoi faire).
- [ ] Chaque information n'apparaît **qu'une fois** à l'écran.
- [ ] Aucun paragraphe de plus de 2 lignes ; aucune phrase là où une valeur suffit.
- [ ] Aucune ligne n'affiche deux états contradictoires.

**Densité** (comptés sur la capture)
- [ ] ≤ 5 tailles de police, ≤ 4 couleurs de texte.
- [ ] ≤ 2 pastilles par ligne ; libellés de 3 mots maximum.
- [ ] Aucune carte presque vide ; aucun bloc qui répète un autre.
- [ ] La hauteur n'a pas grandi : rien de nouveau n'occupe une ligne de plus (bandeau, cartes).

**Forme**
- [ ] Espacements dans l'échelle 4 · 8 · 12 · 16 · 24 ; rayons dans la liste du §4 ; aucun style en dur qui existe déjà en jeton (`grep` avant d'écrire ; classes `in-*` : voir l'avertissement de la mémoire projet).
- [ ] Rien n'est coupé ni ne déborde à **1100 px** (pastilles rognées à droite, textes tronqués sans `title`), **ni à 1000 px** (PC portable, §13) : `node tests/run-parcours.js --width=1000`.
- [ ] Un signe = un sens (tableau du §5) ; couleur jamais seule ; **orange/rouge uniquement pour un vrai problème** (une étiquette neutre n'est jamais orange).
- [ ] Tableau d'import / de comparaison : orange = souci, bleu = modification, gris ou blanc = inchangé, **vert = validé seulement** (coche, 100 % exact, enregistré, prêt) ; pas de rouge, de violet ni d'italique (§5).
- [ ] États **vide**, **chargement** et **erreur** vus ; un champ neuf fixe sa couleur de texte et son fond ; aucune couleur en dur (jeton, alias ou `css/theme.css`), texte coloré = jeton « encre » ; vu **dans les deux thèmes** (`run-parcours.js --theme=sombre`, §5).

**Usage**
- [ ] Un bouton principal par zone ; actions destructives annulables ; tout élément grisé dit sa raison dans son infobulle, avec le rendu commun.
- [ ] Clavier : Tab, Entrée, Échap ; focus visible.
- [ ] **Chaque onglet, sous-onglet ou entrée de navigation neuf est inscrit au registre du clic molette / Ctrl+clic** (§8), et je l'ai essayé : un Ctrl+clic ouvre un nouvel onglet qui arrive sur le même onglet.
- [ ] Bulles « ? » pour toute explication ; filtres retenus par utilisateur si la vue est nouvelle.
- [ ] Un test de non-régression par comportement (le visuel, lui, se vérifie sur la capture).

## 11. Mesurer soi-même

Les scripts de mesure (captures + densité : tailles de police, couleurs, pastilles, caractères) sont dans le dossier partagé du projet, `ui-ux/outils/`, à copier hors du dépôt (comme `audit-ux/outils/`). Ils chargent le vrai `index.html` avec le simulateur de Grist des tests (`tests/mock-grist.js`) :
`node shots.js` (captures) et `STEPS=./metrics.js node shots.js` (chiffres du §2). Mesure sur jeu fictif : les ordres de grandeur comptent, pas les unités.

## 12. Libellés des écarts et des boutons de correctif (Contrôle de gestion, Import)

Règle d'Antoine, 08/12/2026 : « « garder grist : [acronyme] » ou « prendre l'import [acronyme] », c'est encore et encore le même retour, ce n'est pas clair pour l'utilisateur. » Tous les libellés
vivent dans `js/core/labels.js` (`CoreLabels`) : on n'écrit pas un libellé de ce genre à la main dans une page.

- **Deux côtés, toujours les mêmes mots** : « **Grist** » (ce que le document porte déjà ; le Dashboard le lit) et « **UB Invest** » (ce que le fichier d'UB Invest dit). Jamais « l'export »,
  jamais « l'import » comme côté (l'import est l'outil), jamais « Dashboard » pour parler du côté gauche d'une phrase.
- **Un écart = une phrase** qui dit ce qui diffère et de quel côté : « Acronyme différent : « Farm Labs » dans Grist, « Farm Lab » dans UB Invest. » (`CoreLabels.differs`).
- **Un bouton qui choisit un côté dit d'où vient la valeur** : « **Garder Grist : X** » ou « **Prendre UB Invest : Y** » (`keepGrist`, `takeUb`) ; en masse : « Garder Grist pour 3 projets ».
  Le verbe d'action vient en premier. La valeur est coupée avec « … » au-delà de 44 signes ; la valeur entière est dans l'infobulle.
- **Les autres gestes** disent leur objet : « Créer dans Grist : X », « Confirmer Grist : X », « C'est le même projet : X », « Choisir Grist : X · OPE-… », « Appliquer maintenant : X » (`CoreLabels.verbs`).
- **Aucune fenêtre, aucun simple « Ouvrir » pour un correctif (Antoine, 10/12/2026 : « l'outil fait les ajouts directement dans Grist, c'est tout l'intérêt de l'outil d'import »)** : créer un projet, dire « c'est le même projet » (il RELIE le dossier, `Dossiers_UB_Invest` ; il n'accepte jamais l'écart d'acronyme, qui reste orange jusqu'à « Garder Grist » ou « Prendre UB Invest »), écrire un écart de programme / d'acronyme / de montant d'un dossier d'UB Invest = UN bouton qui écrit tout de suite (journal, lot annulable, message visible ✓ / ✕ raison exacte). Jamais la fiche projet (ses champs obligatoires ne s'appliquent pas à un import), jamais « Ouvrir la fiche budget ». Seule exception : le widget ne PEUT pas écrire (colonne en formule, budget réparti sur plusieurs masses…) ; le bouton « Ouvrir » porte alors sa raison à côté de lui (`fix.cannotWrite`, `.cg-bwhy`). Garde-fous : `tests/suite-controle-aucune-fenetre.js` (une situation de plus à chaque nouveau cas) et la règle `ouvrir` du parcours.
- **Le nom d'UB Invest est UN nom (Antoine, 10/12/2026 : « si les noms correspondent, pas d'alerte sur le nom du tout »)** : l'export n'a pas de « titre complet ». Il se compare à l'**acronyme** de Grist (ou à un nom retenu) ; égal = aucune alerte (ni « Acronyme » ni « Titre complet différent »). « Prendre UB Invest » ne remplace jamais un titre complet par un nom plus COURT ; la ligne « Titre complet » se tait quand la ligne « Acronyme » règle déjà le dossier.
- **Aucun correctif sans bouton qui agit.** Interdits : « Choix à faire » seul, « À la main », « Automatique », « Posé au brouillon », « Compris » (zéro impasse, §8). Un correctif réglé par
  « Écrire » est un bouton qui dit son geste (« Relier OPE-… à ce projet ») et ouvre la fenêtre « Écrire » ; un correctif choisi se dit « ✓ … » avec « Écrire maintenant ».
- **Aucun code interne à l'écran** : ni nom de table ou de colonne (Lignes_OPE, Import_Financements…), ni identifiant de lot.
- Garde-fous : `tests/suite-libelles-clairs.js` (rendu réel + balayage du code, vérifié par mutation) et la règle `libelle` du parcours (`tests/parcours/audit-dom.js`).

## 13. PC portable : de 1000 à 1366 px (Antoine, 11/12/2026)

Capture d'Antoine sur un PC portable (widget d'environ 1 000 px) : « le titre passe sur 4 lignes et déborde, les onglets sur deux lignes, Annuaire est coupé ; sur un écran moins large c'est pas fou fou ». **Le widget se lit de 1 000 à 1 366 px sans rien qui passe à la ligne, déborde ou se recouvre** ; 1 100 px reste la largeur de capture, 1 000 px la largeur d'essai du bas de la plage.

- **L'en-tête tient sur UNE ligne** (62 px ; 46 px sur l'import) et se compacte par **paliers qui se remplacent dans l'ordre** (`style.css`, jamais un retour à la ligne) : ≤ 1 340 px le nom du widget se réduit à « S » (le texte reste lu par les lecteurs d'écran, le `title` du `<h1>` le dit au survol) ; ≤ 1 110 px marges de 16 px et onglets resserrés ; ≤ 880 px deux rangées (marque et flèches, puis onglets). Chaque palier garde **≥ 25 px de réserve** : une barre de défilement verticale en prend 15, et la pastille ⚠ d'accès (la pièce conditionnelle la plus large) est toujours comptée. **Un onglet de plus dans la barre = un palier à revoir** : `tests/suite-entete-responsive.js` échoue sinon (balayage de 881 à 1 500 px, avec et sans pastille, avec et sans barre de défilement, page d'import comprise).
- **Une rangée de boutons ou de bascules ne vit jamais dans la cellule d'une colonne de tableau** : elle déborde sur la colonne voisine dès que la place baisse (Dashboard : « Réattributions sous leur projet / À plat » recouvrait « Statut du projet »). Elle prend sa rangée, sur toute la largeur, au-dessus des titres (`.db-views`) ; les groupes passent à la ligne l'un sous l'autre, jamais l'un sur l'autre.
- **Les colonnes de chiffres se resserrent sous 1 110 px** (variable `--db-cols` du Dashboard, colonnes de la page OPE) pour que la première colonne garde son nom (« Total » disparaissait) et que la dernière (actions) ne passe pas sous un défilement latéral. Une carte qui défile de côté garde **toutes ses actions visibles** à 1 000 px (réserve de 15 px).
- **Exception assumée** : le tableau de revue de l'import UB Invest (13 colonnes, première et deuxième figées) défile de côté à toute largeur utile du widget : c'est son parti pris (voir `css/import-historique.css`), pas un oubli.
- Garde-fous : `tests/suite-entete-responsive.js` (iframes de 560 à 1 500 px sur le vrai balisage et la vraie police), `tests/suite-dashboard-date-limite.js` (boutons de regroupement jamais sur un titre, 900 à 1 366 px), et le parcours à 1 000 px (`npm run parcours:portable`, règles `entete`, `deborde`, `coupe` dont « libellé réduit à 0 px »).

## Historique

- 17/12/2026 (audit approfondi, lot 2) : base commune des fenêtres (§8 : Tab retenu, focus rendu, croix et Échap posent « Abandonner la saisie ? ») ; fiche projet à 900 px de large et « ? » d'aide sur la ligne de leur libellé (Bailleur, Porteurs…), garde-fou `tests/suite-fiche-budget-mise-en-page.js`.
- 15/12/2026 : « Installée chez » (fenêtre ligne OPE) devient un champ de recherche, et toutes les listes de dix choix ou plus du widget aussi (tutelles d'une structure, personnes de la To Do, modèles Publipostage+ et mail de visa, correspondances de l'import, tables de la Rédaction, valeurs Choice des co-financements, salles et programmes des Instances) ; §6, garde-fou `suite-listes-recherche`.
- 15/12/2026 : chiffres blancs sur blanc dans les cases du budget de la modale projet (vu chez une collègue, thème sombre de Grist) ; puis, à la demande d'Antoine, **vrai thème sombre qui suit Grist** sur tout le widget (jetons `style.css`, alias `css/theme.css`, jetons « encre », règle `contraste` du parcours, `tests/suite-theme-sombre.js`, `tests/suite-modale-contraste-champs.js`, §5). Rouge de la création conservé : le message « Champs obligatoires manquants » y est un refus d'enregistrer (bloquant = `--danger`, tableau du §5) ; en modification tout est déjà orange. Le gris discret `--text-faint` clair a été foncé (#98a2b3 → #747e91) pour atteindre 3:1 sur tous les fonds.
- 14/12/2026 : anomalie « Prolongation sans parent » posée sur les lignes du Contrôle de gestion et de l'import (pastille orange « Sans parent », trois boutons qui écrivent : « Rattacher à X », « Rattacher à… », « Créer le projet initial »), sans fenêtre (§12) ; garde-fou `tests/suite-projet-parent.js`.
- 14/12/2026 : Instances, étape Invités : présence prévue (Réponse : bleu / gris / orange) et présence constatée (Appel : vert / rouge) ne partagent plus aucune couleur (§5, garde-fou dans `suite-instances.js`).
- 11/12/2026 : §13 PC portable (1 000 à 1 366 px) : en-tête en paliers sur une ligne, boutons de regroupement du Dashboard sur leur rangée, colonnes resserrées, garde-fous `suite-entete-responsive` et parcours à 1 000 px.
- 08/12/2026 : §12 libellés des écarts et des boutons de correctif (« Garder Grist : X » / « Prendre UB Invest : Y »), dictionnaire `CoreLabels`, garde-fous `suite-libelles-clairs` et règle `libelle` du parcours.
- 08/12/2026 : règle « clic molette / Ctrl+clic sur tout onglet » (§8 et checklist §10) : oubliée sur le sous-header Finance et les onglets de l'import et du contrôle (« On n'oublie ENCORE des consignes, c'est maladif ») ; désormais gardée par un balayage du code et du vrai écran.
- 07/12/2026 : première version (point d'Antoine : « des V1 très brouillon, assez illisibles pour un humain »). Exemple traité : le détail d'un dossier du Contrôle de gestion (la version livrée par le fil Dashboard, `a6fbe2f`, a été retenue par Antoine). Même jour : maquettes **interactives** uniquement ; pas de refonte d'une version live validée.
- 07/12/2026 (21:27) : le vert est le quatrième sens du code couleur, « validé » (coche d'équivalence, 100 % exact, enregistré, prêt) ; garde-fou `tests/suite-da-vert-valide.js` et audit du parcours.
- 15/12/2026 : Type « Arret » (projet fils d'un projet arrêté) : étiquette « Arrêt », anomalie « Sans projet parent » étendue, champ « Projet parent » (liste de recherche) dans la modale projet pour prolongation, réattribution et arrêt ; garde-fou `tests/suite-type-arret.js`.
