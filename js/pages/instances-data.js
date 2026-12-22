/** Page « par instance » — schéma Grist, lecture/écriture et normalisation des lignes.
 *
 * Aucun DOM ici : js/pages/page-instances.js rend ce que ce fichier prépare, et
 * js/pages/instances-logic.js porte les règles pures (créneaux, conflits, validations).
 *
 * Tables créées à la première ouverture de la page (CoreGrist.ensureTable/ensureColumns, comme
 * Preferences_Widget et les colonnes de la page Administratif) : Instance_Invites, Instance_Points,
 * Instance_Relectures, Instance_Validations, Export_VP ; colonnes ajoutées à Instances et à
 * Suivi_Instance (une ligne de Suivi_Instance = une séance). Règles Grist respectées partout :
 * colonnes formule jamais écrites, références écrites en identifiants (RefList en ['L', ...ids]),
 * dates en secondes UTC à minuit.
 */
(function (global) {
  'use strict';
  const L = global.InstancesLogic;
  const text = v => v == null ? '' : String(v);
  const refId = v => (v && typeof v === 'object') ? (Number(v.id) || 0) : (Number(v) || 0);
  // RefList brute Grist : ['L', 1, 2] (ou null) ; ChoiceList : ['L', 'a', 'b'].
  const refList = v => Array.isArray(v) ? v.filter(x => typeof x === 'number' && x > 0) : [];
  const choiceList = v => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x !== 'L') : [];
  const toList = ids => ['L'].concat(ids);

  function choiceCol(id, values) { return { id, type: 'Choice', isFormula: false, widgetOptions: JSON.stringify({ choices: values }) }; }
  const col = (id, type, extra) => Object.assign({ id, type, isFormula: false }, extra || {});
  const C = L.CHOICES;
  const values = map => Object.keys(map).map(k => map[k]);

  // --- Colonnes ajoutées aux tables existantes (description = bulle d'aide, voir HelpTooltip) ---
  const BASE_INSTANCES_COLUMNS = [
    col('Heure_debut', 'Text', { description: "Heure de début habituelle des séances de cette instance (HH:MM). Préremplie dans chaque nouvelle séance." }),
    col('Duree_min', 'Int', { description: "Durée habituelle d'une séance, en minutes. L'heure de fin se calcule à partir de l'heure de début et sert aux créneaux de présence des invités." }),
    col('Etapes_actives', 'ChoiceList', { description: "Étapes suivies par cette instance dans la page Instances (ordre du jour, cellule op, invités, mail d'invitation, compte rendu, envoi du compte rendu, notifications liées). Vide : toutes les étapes.", widgetOptions: JSON.stringify({ choices: L.STEPS.map(s => s.stored) }) }),
    col('Relecteurs_CR', 'RefList:Annuaire', { description: "Personnes qui relisent chaque compte rendu de cette instance avant sa validation." }),
    col('Invites_permanents', 'RefList:Annuaire', { description: "Listing de base de l'instance, repris dans chaque nouvelle séance. Les personnes ajoutées sur un point restent propres à leur séance." }),
    col('Modele_invitation', 'Text', { description: "Nom du modèle de mail d'invitation (modèle de type e-mail de Publipostage+, rangé dans GFS)." }),
    col('Modele_invitation_specifique', 'Text', { description: "Nom du modèle de mail d'invitation des invités spécifiques (ajoutés sur un point : un mail par personne, avec son horaire de passage). Modèle de type e-mail de Publipostage+ dont les variables partent de la ligne de l'invité (table Instance_Invites). Le modèle des invités habituels est « Modele_invitation »." }),
    col('Modele_CR', 'Text', { description: "Nom du modèle de mail d'envoi du compte rendu (modèle de type e-mail de Publipostage+, rangé dans GFS)." }),
    col('Modele_notification', 'Text', { description: "Nom du modèle de mail des notifications de cette instance (modèle de type e-mail de Publipostage+). La vue « Relecture & envoi » de l'étape Notifications le remplit pour chaque projet." }),
    col('Modele_courrier_notification', 'Text', { description: "Nom du modèle du courrier de notification (modèle de type document de Publipostage+). La vue « Relecture & envoi » l'affiche en lecture tant que la notification signée n'est pas déposée dans le projet." })
  ];
  // Modèles de mail et de courrier de l'instance (30/11/2026, règle d'Antoine : une colonne qui désigne une entité est une référence) : une RÉFÉRENCE vers la table des modèles de
  // Publipostage+ (colonne affichée : le nom), plus le nom en texte. Renommer un modèle ne casse plus rien. La table porte l'un de deux noms selon la version de Publipostage+
  // (js/pages/visa-mail.js lit les deux) ; sans aucune des deux, les colonnes restent du texte. Un document où elles existent déjà en texte les voit converties en place
  // (convertModelColumns) ; le reste du widget continue de manipuler des NOMS : seuls la lecture (buildModel) et l'écriture (modelWriteValue) traduisent.
  const MODEL_COLUMN_IDS = ['Modele_invitation', 'Modele_invitation_specifique', 'Modele_CR', 'Modele_notification', 'Modele_courrier_notification'];
  const MODELS_TABLES = ['Publipostage_Templates', 'Publipostage_Modeles'];
  const MODEL_NAME_COLUMN = { Publipostage_Templates: 'Name', Publipostage_Modeles: 'Nom' };
  const modelNameOf = row => text(row && row.Name != null && row.Name !== '' ? row.Name : row && row.Nom).trim();
  const modelRefColumn = (def, table) => col(def.id, 'Ref:' + table, { description: text(def.description).replace(/^Nom du modèle/, 'Modèle'), display: { column: MODEL_NAME_COLUMN[table] } });
  // Les colonnes ajoutées à Instances : les modèles en référence quand la table de Publipostage+ existe (`modelsTable`), en texte sinon.
  const instancesColumns = modelsTable => BASE_INSTANCES_COLUMNS.map(def => (modelsTable && MODEL_COLUMN_IDS.includes(def.id) ? modelRefColumn(def, modelsTable) : def));
  const INSTANCES_COLUMNS = instancesColumns('');
  // Commentaire général de la cellule op sur la séance (07/12/2026, Antoine : « en haut un espace commentaire non lié à un projet »), en tête de l'étape « Cellule op ». Le texte sert
  // aussi de bulle d'aide tant que la colonne n'existe pas (voir HelpTooltip.markup, avec texte de repli).
  const GENERAL_COMMENT_HELP = "Commentaire de la cellule op sur toute la séance, sans lien avec un point de l'ordre du jour (saisi en haut de l'étape « Cellule op » de la page Instances). Interne : jamais envoyé aux invités.";
  const SEANCE_COLUMNS = [
    col('Mail_invitation_le', 'Date', { description: "Date d'envoi du mail d'invitation à la séance. Une date renseignée vaut validation de l'étape « Mail d'invitation »." }),
    col('CR_V0_le', 'Date', { description: "Date à laquelle la première version (V0) du compte rendu a été rédigée." }),
    col('CR_V0_par', 'Ref:Annuaire', { description: "Personne qui a coché « V0 rédigée »." }),
    col('CR_PDF', 'Attachments', { description: "Version PDF du compte rendu, exportée à la main depuis GFS une fois le texte bien relu. Alimente le bouton « Télécharger le CR » de la page Instances (c'est le dernier fichier de la cellule qui est proposé)." }),
    col('Mail_CR_le', 'Date', { description: "Date d'envoi du mail du compte rendu. Une date renseignée vaut validation de l'étape « Envoi du compte rendu »." }),
    // Heure de fin propre à la séance (07/12/2026, Antoine : « impossible de changer l'heure de fin ») : la fin n'était que début + durée habituelle de l'instance, sans moyen de la changer.
    col('Duree_min', 'Int', { description: "Durée de cette séance, en minutes, quand elle n'est pas la durée habituelle de l'instance (colonne Duree_min de la table Instances). Vide : durée habituelle. L'heure de fin affichée par la page Instances = heure de début + cette durée ; on la change depuis la page (clic sur l'heure de fin), pas besoin d'écrire ici." }),
    col('Commentaire_cellule_op', 'Text', { description: GENERAL_COMMENT_HELP })
  ];
  // Dernière instance ouverte : une RÉFÉRENCE vers Instances (30/11/2026, règle d'Antoine : une colonne qui désigne une entité n'est jamais du texte). Les documents où elle
  // avait été créée en texte (l'identifiant en toutes lettres) la voient convertie en place par convertPrefs, sans perdre la valeur.
  const INSTANCE_PREF = col('Inst_instance', 'Ref:Instances', { display: { column: 'Instances' } });
  const PREFS_COLUMNS = [
    INSTANCE_PREF, col('Inst_seances', 'Text'), col('Inst_etape', 'Text'), col('Inst_odj_vue', 'Text'), col('Inst_cadre', 'Text'), col('Inst_tri_invites', 'Text'), col('Inst_notif_vue', 'Text'), col('Inst_messagerie', 'Text'), col('Inst_notif_large', 'Text'), col('Inst_notif_programmes', 'Text'), col('Inst_recap', 'Text'),
    col('Inst_lien_portee', 'Text') // fenêtre « Lier à un autre point » : « autres instances » ou « toutes » (01/12/2026)
  ];

  // Grands programmes (table `Grands_Programmes`, colonne Nom) auxquels un point d'ordre du jour est rattaché.
  const PROG_TABLE = 'Grands_Programmes', PROG_COL = 'Grands_programmes';

  // --- Tables propres à la page (ordre = ordre de création : les références doivent exister) ---
  const NEW_TABLES = [
    { id: 'Instance_Invites', cols: [
      col('Seance', 'Ref:Suivi_Instance'), col('Personne', 'Ref:Annuaire'), choiceCol('Origine', values(C.origine)),
      col('Ecrit_le', 'Date'), col('Passage_envoye_le', 'Date'), col('Passage_envoye_heure', 'Text'),
      choiceCol('Reponse', values(C.reponse)), col('Dispo_de', 'Text'), col('Dispo_a', 'Text'), col('Commentaire', 'Text'), choiceCol('Appel', values(C.appel))
    ] },
    { id: 'Instance_Points', cols: [
      col('Seance', 'Ref:Suivi_Instance'), col('Ordre', 'Int'), col('Titre', 'Text'), choiceCol('Nature', values(C.nature)),
      col('Duree_min', 'Int'), col('Projets', 'RefList:Projets'), col('Invites', 'RefList:Instance_Invites'),
      col('Presentateurs', 'RefList:Annuaire', { description: "Personnes qui présentent ce point à la séance (une ou plusieurs). Indépendant de la liste des invités du point : choisir un présentateur ne l'invite pas." }),
      choiceCol('Lien_type', values(C.lien)), col('Lien', 'Text'),
      col('Parent', 'Ref:Instance_Points', { description: "Point de l'ordre du jour dont cette ligne est un sous-point (vide pour un point). Un sous-point a les mêmes propriétés qu'un point et se découpe dans la durée de son parent." }),
      // Lien posé à la main avec un point d'une autre séance (01/12/2026, bouton « Lier à un autre point ») : le point le plus ANCIEN dont celui-ci est la suite. Une référence (jamais du texte),
      // écrite sur le point le plus récent ; « repris dans » se déduit en cherchant les points qui pointent vers celui-ci. Un point fait suite à un seul point.
      col('Lie_a', 'Ref:Instance_Points', { display: { column: 'Titre' }, description: "Point d'une séance précédente dont ce point est la suite (lien posé à la main avec le bouton « Lier à un autre point » de la page Instances ; vide sans lien). Ce point est le plus récent des deux : le lien se lit aussi depuis le point plus ancien." }),
      // Notes à la main sur un point (01/12/2026) : texte libre, replié par défaut dans l'ordre du jour (icône « note » de la ligne). Colonne créée par le widget, pas de table en plus.
      col('Notes', 'Text', { description: "Notes internes sur ce point de l'ordre du jour (texte libre, saisi à la main depuis l'icône « note » du point dans la page Instances). Elles ne sont pas envoyées aux invités ; l'étape « Cellule op » les reprend." }),
      // Grands programmes d'un point (01/12/2026, pastille discrète de la ligne) : une liste de références vers `Grands_Programmes` (InnovationS, PUI…), jamais du texte. Créée par ensureSchema
      // SEULEMENT quand cette table existe dans le document (une référence vers une table absente ferait refuser toute la création).
      // Commentaires de la cellule op sur un point (01/12/2026, étape « Cellule op ») : une seconde zone de texte par point, à côté des notes de l'ordre du jour (qui restent en lecture seule dans l'étape).
      // Point « en option » (03/12/2026, demande d'Antoine) : ni horaire ni durée comptée, affiché tout en bas de l'ordre du jour. Une case à cocher créée par le widget (type Bool), pas de table en plus.
      col('En_option', 'Bool', { description: "Point en option : il n'a pas d'horaire ni de durée comptée dans l'ordre du jour, et s'affiche en bas de la liste, après les points chronométrés (case posée depuis le bouton « horloge barrée » de la ligne ou en glissant le point sous « En option », page Instances). Sans effet sur un sous-point : il suit son point." }),
      col('Notes_cellule_op', 'Text', { description: "Commentaires de la cellule op sur ce point de l'ordre du jour (texte libre, saisi dans l'étape « Cellule op » de la page Instances). Internes : ils ne sont pas envoyés aux invités. Les notes de l'ordre du jour sont dans la colonne Notes." }),
      col(PROG_COL, 'RefList:' + PROG_TABLE, { display: { column: 'Nom' }, description: "Grand(s) programme(s) auquel ce point de l'ordre du jour est rattaché (table Grands programmes ; un point peut en avoir plusieurs, par exemple PUI et InnovationS). Posé par la petite pastille de la ligne dans la page Instances, qui permet aussi de classer l'ordre du jour par programme." })
    ] },
    { id: 'Instance_Relectures', cols: [
      col('Seance', 'Ref:Suivi_Instance'), col('Personne', 'Ref:Annuaire'), choiceCol('Statut', values(C.relecture)), col('Relu_le', 'Date')
    ] },
    { id: 'Instance_Validations', cols: [
      col('Seance', 'Ref:Suivi_Instance'), col('Etape', 'Text'), col('Date', 'Date'), col('Par', 'Ref:Annuaire')
    ] },
    // Table plate lue par Sync+ vers le document du VP (outil de signature). Écrites par le widget : Seance, Projet,
    // A_envoyer, Mis_a_dispo_le, Mis_a_dispo_par. Formules : jamais écrites. Retour de Sync+ : Signee, Signee_le, PDF_signe.
    { id: 'Export_VP', cols: [
      col('Seance', 'Ref:Suivi_Instance'), col('Projet', 'Ref:Projets'), col('A_envoyer', 'Bool'),
      col('Mis_a_dispo_le', 'Date'), col('Mis_a_dispo_par', 'Ref:Annuaire'),
      col('Instance', 'Text', { isFormula: true, formula: 'getattr($Seance.Instance, "Instances", "") if $Seance else ""' }),
      col('Date_instance', 'Date', { isFormula: true, formula: '$Seance.date if $Seance else None' }),
      col('Acronyme', 'Text', { isFormula: true, formula: '$Projet.Acronyme if $Projet else ""' }),
      col('Porteur', 'Text', { isFormula: true, formula: 'getattr($Projet.Porteur_1, "nom_et_Prenom", "") if $Projet else ""' }),
      col('Labo_porteur', 'Text', { isFormula: true, formula: 'try:\n  return getattr($Projet.Porteur_1.Poste2.Structure2, "Nom_Complet", "") if $Projet else ""\nexcept Exception:\n  return ""' }),
      col('Montant', 'Numeric', { isFormula: true, formula: 'getattr($Projet, "Montant_attribue_Total", 0) or 0 if $Projet else 0' }),
      col('PDF_notification', 'Attachments'),
      col('Signee', 'Bool'), col('Signee_le', 'DateTime:Europe/Paris'), col('PDF_signe', 'Attachments')
    ] }
  ];

  const READ_TABLES = ['Instances', 'Suivi_Instance', 'Lieux', 'GFS_Fichiers', 'Instance_Invites', 'Instance_Points', 'Instance_Relectures', 'Instance_Validations', 'Export_VP', PROG_TABLE];

  // Tolérant (04/12/2026, demande d'Antoine : les chargées de programme n'avaient pas accès à la relecture des notifications) : un refus de Grist sur UNE table ou UNE colonne
  // (compte sans droit de structure, table cachée par une règle d'accès : elle n'est alors pas listée et la création est tentée puis refusée) ne bloque plus toute la page.
  // Chaque refus est rendu dans `issues` ({ table, step, err }) ; la page dit, étape par étape, ce qui manque (voir unreadableTables).
  // Interrupteur de la création automatique (07/12/2026). Suspendue quelques heures le 07/12 : Grist avait affiché « Error accessing document [MetaTableModel: tableData not yet loaded] »
  // juste après la création de Suivi_Instance.Duree_min ; Antoine a précisé le 08/12 que c'était une montée de version de Grist en cours sur l'instance Dinum, pas le widget. Rétablie
  // (le widget crée lui-même ce dont il a besoin, règle d'Antoine du 18/11) ; l'interrupteur reste : faux, ouvrir la page n'écrit NI table NI colonne NI conversion et `ensureSchema({ force: true })`
  // reste la porte d'une création voulue.
  const DEFAULT_AUTO_SCHEMA = true;
  const config = { autoSchema: DEFAULT_AUTO_SCHEMA };
  async function ensureSchema(opts) {
    if (!config.autoSchema && !(opts && opts.force)) return { models: { converted: [], blocked: [] }, issues: [], skipped: true };
    const api = global.CoreGrist, issues = [];
    const attempt = async (table, step, run, fallback) => { try { return await run(); } catch (err) { issues.push({ table, step, err }); return fallback; } };
    const hasProgrammes = await api.tableExists(PROG_TABLE);
    for (const table of NEW_TABLES) {
      const cols = hasProgrammes ? table.cols : table.cols.filter(c => c.id !== PROG_COL); // pas de table Grands_Programmes : pas de colonne qui y pointe
      await attempt(table.id, 'table', async () => {
        const created = await api.ensureTable(table.id, cols.map(c => { const { description, ...info } = c; return info; }));
        if (!created) await api.ensureColumns(table.id, cols);
      });
    }
    const modelsTable = await findModelsTable();
    await attempt('Instances', 'colonnes', () => api.ensureColumns('Instances', instancesColumns(modelsTable)));
    await ensureStepChoices(api);
    await attempt('Suivi_Instance', 'colonnes', () => api.ensureColumns('Suivi_Instance', SEANCE_COLUMNS));
    const models = await attempt('Instances', 'modèles', () => convertModelColumns(modelsTable), { converted: [], blocked: [] });
    return { models, issues };
  }

  // Étape « Cellule op » (01/12/2026) : la liste de choix de Instances.Etapes_actives, créée avant elle, n'a pas ce libellé (Grist le montrerait en erreur). On l'y ajoute, les autres choix et
  // leurs couleurs restent ; au mieux : un refus (droits) laisse la liste telle quelle et l'étape se règle quand même.
  async function ensureStepChoices(api) {
    try {
      const have = api.columnChoices ? api.columnChoices('Instances', 'Etapes_actives') : [], wanted = L.STEPS.map(s => s.stored);
      if (have.length && wanted.some(label => have.indexOf(label) < 0)) await api.ensureChoices('Instances', 'Etapes_actives', wanted.concat(have.filter(label => wanted.indexOf(label) < 0)));
    } catch (err) { console.warn('Étapes de l\'instance : liste de choix non mise à jour', err.message); }
  }
  // La table des modèles de Publipostage+ de ce document ('' quand elle n'existe pas).
  async function findModelsTable() {
    for (const table of MODELS_TABLES) { if (await global.CoreGrist.tableExists(table)) return table; }
    return '';
  }
  // Nom d'un modèle → identifiant de sa ligne : le nom exact (espaces de bord écartés), sinon le même nom sans tenir compte des majuscules quand un seul modèle le porte.
  function matchModel(value, target) {
    const wanted = text(value).trim();
    const exact = target.rows.find(row => modelNameOf(row) === wanted);
    if (exact) return exact.id;
    const loose = target.rows.filter(row => modelNameOf(row).toLowerCase() === wanted.toLowerCase());
    return loose.length === 1 ? loose[0].id : 0;
  }
  // Convertit en place celles des colonnes de modèles encore en texte. Un nom qui ne correspond à aucun modèle BLOQUE la colonne (une référence ne peut pas garder un texte inconnu) :
  // rien n'est écrit et le message dit lequel corriger. Rend { converted: [colId], blocked: [{id, unmatched}] } ; un message d'information prévient une fois.
  async function convertModelColumns(modelsTable) {
    const out = { converted: [], blocked: [] };
    if (!modelsTable) return out;
    for (const def of BASE_INSTANCES_COLUMNS.filter(item => MODEL_COLUMN_IDS.includes(item.id))) {
      const result = await global.CoreGrist.convertToReference('Instances', modelRefColumn(def, modelsTable), { match: matchModel });
      if (result.status === 'converted') out.converted.push(def.id);
      else if (result.status === 'blocked') out.blocked.push({ id: def.id, unmatched: result.unmatched });
    }
    const note = global.CoreUtils && global.CoreUtils.showToast;
    if (note && out.converted.length) note(`Colonnes de modèles de Instances converties en références vers ${modelsTable} (${out.converted.join(', ')}) : renommer un modèle ne les casse plus.`, false);
    if (note && out.blocked.length) {
      note(`Colonnes de modèles de Instances laissées en texte : ${out.blocked.map(item => `${item.id} (« ${item.unmatched.join(' », « ')} » introuvable dans ${modelsTable})`).join(' ; ')}. Corrigez le nom dans Grist : la conversion se fera à la prochaine ouverture.`, true);
    }
    return out;
  }
  // Colonnes de préférences de la page : « dernière instance ouverte » en référence quand la table Instances existe (sinon, en texte comme avant : une référence vers une table absente
  // ferait refuser toute la création).
  const hasInstancesTable = () => global.CoreGrist.tableExists('Instances', { trustSchema: true });
  async function prefsColumns() {
    return (await hasInstancesTable()) ? PREFS_COLUMNS : PREFS_COLUMNS.map(def => (def === INSTANCE_PREF ? col('Inst_instance', 'Text') : def));
  }
  // Texte d'origine converti en référence vers Instances, valeur gardée (une instance disparue est oubliée). Appelée une fois les colonnes créées.
  async function convertPrefs() {
    if (!(await hasInstancesTable())) return 'skipped';
    const result = await global.CoreGrist.convertToReference('Preferences_Widget', INSTANCE_PREF, { lenient: true, match: global.CoreGrist.matchById });
    return result.status;
  }
  // Valeur à ÉCRIRE dans Instances.<colonne de modèle> pour le modèle nommé : l'identifiant de sa ligne quand la colonne est une référence (0 pour « aucun »), le nom quand elle
  // est encore du texte. null : aucun modèle de ce nom (une référence ne peut pas le retenir). `raw` : les tables lues par fetchAll.
  function modelWriteValue(raw, field, name) {
    const match = /^Ref:(.+)$/.exec(global.CoreGrist.columnType('Instances', field));
    if (!match) return name;
    if (!text(name).trim()) return 0;
    const id = matchModel(name, { rows: (raw && raw[match[1]]) || [] });
    return id || null;
  }

  // Tables PROPRES à la page (créées par le widget) : leur lecture peut être refusée à un compte sans que le reste de la page tombe (voir unreadableTables).
  const PAGE_TABLES = NEW_TABLES.map(t => t.id);
  // Celles de ces tables que ce compte n'a pas pu lire : { table: { err, createErr } }. `err` : l'erreur de lecture (annotée par le diagnostic d'accès) ; `createErr` : le refus de la
  // création de la table à l'ouverture (table absente et compte sans droit de structure). Une table illisible est lue comme VIDE par buildModel : sans cette liste, la page afficherait
  // « Aucun point » au lieu de dire que le compte n'a pas le droit de les lire. `raw` : les tables lues par fetchAll ; `issues` : le retour de ensureSchema.
  function unreadableTables(raw, issues) {
    const out = {};
    PAGE_TABLES.forEach(name => {
      if (!raw || !raw[name + '__error']) return;
      const refused = (issues || []).find(item => item.table === name && item.step === 'table');
      out[name] = { err: raw[name + '__errorObj'] || new Error(raw[name + '__error']), createErr: refused ? refused.err : null };
    });
    return out;
  }

  // Lit les tables de la page ; une table absente (Lieux, GFS_Fichiers) donne [] plutôt qu'une erreur.
  // Tout part en même temps, la composition des instances comprise : son identifiant et les types de ses colonnes viennent du
  // schéma déjà connu (aucun appel), elle n'a donc pas à attendre la fin des autres lectures (avant : 2 à 3 allers-retours en série).
  async function fetchAll() {
    const raw = {};
    // Une colonne de modèle devenue référence : on lit aussi la table des modèles, pour retrouver leur nom (le reste de la page ne manipule que des noms).
    const modelsTable = (() => { for (const id of MODEL_COLUMN_IDS) { const m = /^Ref:(.+)$/.exec(global.CoreGrist.columnType('Instances', id)); if (m) return m[1]; } return ''; })();
    await Promise.all([
      ...READ_TABLES.concat(modelsTable && READ_TABLES.indexOf(modelsTable) < 0 ? [modelsTable] : []).map(async name => {
        try { raw[name] = await global.CoreGrist.getTable(name); } catch (err) { raw[name] = []; raw[name + '__error'] = err.message; raw[name + '__errorObj'] = err; }
      }),
      fetchComposition(raw)
    ]);
    return raw;
  }
  // Table « Composition instances » (invités par défaut des instances) : retrouvée par son nom, lue sans jamais bloquer la page.
  async function fetchComposition(raw) {
    raw.Composition = []; raw.Composition__id = ''; raw.Composition__types = {}; raw.Composition__refNames = {};
    try {
      // Schéma déjà connu d'abord (aucun appel) ; une absence ne prouve rien (voir CoreGrist) : on interroge alors Grist.
      let id = L.findCompositionTable(global.CoreGrist.knownTableIds ? global.CoreGrist.knownTableIds() : []);
      if (!id && global.CoreGrist.gristInstance) id = L.findCompositionTable(await global.CoreGrist.gristInstance.docApi.listTables());
      if (!id) return;
      raw.Composition__id = id;
      // Types de colonnes (cache des métadonnées, aucun appel) : une référence ne désigne une instance que si elle pointe vers la table Instances.
      const types = (global.CoreGrist.columnTypes && global.CoreGrist.columnTypes(id)) || {};
      // Référence vers une AUTRE table (ni Instances ni Annuaire) : on lit son libellé, jamais son numéro (numéros sans rapport avec Instances).
      const targets = [];
      Object.keys(types).forEach(col => { const m = /^Ref(?:List)?:(.+)$/.exec(types[col]); if (m && ['Instances', 'Annuaire'].indexOf(m[1]) < 0 && targets.indexOf(m[1]) < 0) targets.push(m[1]); });
      // La composition et les tables de libellés sont lues ensemble : un aller-retour, pas deux.
      const [rows] = await Promise.all([
        global.CoreGrist.getTable(id),
        ...targets.slice(0, 3).map(async table => {
          try {
            const names = {}; (await global.CoreGrist.getTable(table)).forEach(row => { const label = refRowLabel(row); if (label) names[row.id] = label; });
            raw.Composition__refNames[table] = names;
          } catch (err) { /* table illisible : sa colonne sera ignorée */ }
        })
      ]);
      raw.Composition = rows; raw.Composition__types = types;
    } catch (err) { raw.Composition__error = err.message; }
  }
  const REF_LABEL_KEYS = ['Instances', 'Instance', 'Nom', 'Nom_Complet', 'Libelle', 'Intitule', 'Name', 'Acronyme'];
  function refRowLabel(row) {
    for (const key of REF_LABEL_KEYS) if (text(row[key]).trim()) return text(row[key]).trim();
    const other = Object.keys(row).find(k => k !== 'id' && typeof row[k] === 'string' && row[k].trim() && !k.startsWith('gristHelper'));
    return other ? row[other].trim() : '';
  }

  // --- Écritures : commit([{ op:'add'|'update'|'remove', table, id?, fields? }]) ---
  // Mises à jour et suppressions s'appliquent tout de suite au cache local (l'écran suit sans attendre Grist) ;
  // un lot qui contient un ajout attend la réponse de Grist (pour connaître l'identifiant créé). Un échec recharge tout.
  function createStore(raw, hooks) {
    const rows = name => raw[name] || (raw[name] = []);
    // `meta.label` : le nom du geste dans la pile Ctrl+Z (js/core/undo.js : « Point déplacé vers… ») ; sans lui, le libellé se déduit des lignes écrites.
    // « Écrire seulement ce qui change » (22/12/2026) : une mise à jour ne part qu'avec les colonnes dont la valeur diffère de la ligne que la page montre ; une mise à jour
    // qui ne change plus rien disparaît du lot (et un lot vide n'appelle pas Grist, ni ne remplit la pile Ctrl+Z). Une valeur de forme différente (0 pour vide dans une
    // référence, par exemple) reste un changement : on n'écarte jamais une écriture dont on n'est pas sûr (CoreWrite, js/core/write-changed.js).
    function onlyChanged(ops) {
      if (!global.CoreWrite) return ops;
      return ops.map(o => {
        if (o.op !== 'update') return o;
        const row = rows(o.table).find(r => r.id === o.id);
        if (!row) return o;
        const fields = global.CoreWrite.changedFields(row, o.fields);
        return Object.keys(fields).length ? (Object.keys(fields).length === Object.keys(o.fields).length ? o : { ...o, fields }) : null;
      }).filter(Boolean);
    }
    async function commit(allOps, meta) {
      const api = global.CoreGrist && global.CoreGrist.gristInstance;
      if (!api) throw new Error('Grist non disponible');
      const ops = onlyChanged(allOps);
      if (!ops.length) return [];
      const hasAdd = ops.some(o => o.op === 'add');
      const apply = () => ops.forEach(o => {
        if (o.op === 'update') { const row = rows(o.table).find(r => r.id === o.id); if (row) Object.assign(row, o.fields); }
        if (o.op === 'remove') { const list = rows(o.table); const i = list.findIndex(r => r.id === o.id); if (i >= 0) list.splice(i, 1); }
      });
      const actions = ops.map(o => o.op === 'add' ? ['AddRecord', o.table, null, o.fields] : (o.op === 'update' ? ['UpdateRecord', o.table, o.id, o.fields] : ['RemoveRecord', o.table, o.id]));
      if (!hasAdd) { apply(); if (hooks && hooks.changed) hooks.changed(); }
      try {
        const result = await (meta && meta.label ? api.docApi.applyUserActions(actions, { undo: { label: meta.label } }) : api.docApi.applyUserActions(actions));
        const ids = [];
        if (hasAdd) {
          apply();
          const ret = (result && result.retValues) || [];
          ops.forEach((o, i) => {
            if (o.op !== 'add') return;
            const id = typeof ret[i] === 'number' ? ret[i] : (ops.filter(x => x.op === 'add').length === 1 ? global.CoreUtils.extractAddedRecordId(result) : null);
            ids.push(id);
            rows(o.table).push(Object.assign({ id }, o.fields));
          });
          if (hooks && hooks.changed) hooks.changed();
        }
        return ids;
      } catch (err) {
        if (hooks && hooks.failed) hooks.failed(err);
        throw err;
      }
    }
    return { commit, rows };
  }

  // --- Normalisation ---
  const LIEU_LABEL_KEYS = ['Nom', 'Nom_Complet', 'Libelle', 'Lieu', 'Salle', 'Name', 'Intitule', 'Acronyme'];
  const LIEU_SUB_KEYS = ['Capacite', 'Nb_places', 'Places', 'Description'];
  function lieuLabel(row) {
    for (const key of LIEU_LABEL_KEYS) if (text(row[key]).trim()) return text(row[key]).trim();
    const other = Object.keys(row).find(k => k !== 'id' && typeof row[k] === 'string' && row[k].trim() && !k.startsWith('gristHelper'));
    return other ? row[other].trim() : 'Lieu ' + row.id;
  }
  function lieuSub(row) {
    for (const key of LIEU_SUB_KEYS) {
      const v = text(row[key]).trim();
      if (v) return key === 'Capacite' || key === 'Nb_places' || key === 'Places' ? v + ' places' : v;
    }
    return '';
  }
  function instanceName(row) {
    for (const key of ['Instances', 'Nom', 'Instance', 'Nom_Complet', 'Acronyme']) if (text(row[key]).trim()) return text(row[key]).trim();
    return 'Instance ' + row.id;
  }
  function personName(row) {
    return text(row.nom_et_Prenom).trim() || [row.Prenom, row.NOM].map(text).filter(Boolean).join(' ') || 'Personne ' + row.id;
  }
  const keyOfStep = {};
  L.STEPS.forEach(s => { keyOfStep[s.stored] = s.key; });

  // env = { annuaire, postes, projets, notifications, programmes } : tables déjà chargées par le widget (CoreState).
  function buildModel(raw, env) {
    // grade : colonne « grade » de Postes2 (VP, Directeur.trice etablissement, Agent…) ; seuls VP et directeur d'établissement ressortent
    const postesById = new Map((env.postes || []).map(p => [p.id, { nom: text(p.Nom_du_poste).replace(/\s+/g, ' ').trim(), grade: text(p.grade != null ? p.grade : p.Grade).trim() }]));
    const people = (env.annuaire || []).map(a => { const name = personName(a), post = postesById.get(refId(a.Poste2)) || { nom: '', grade: '' }, poste = post.nom, email = text(a.Email); return { id: a.id, name, poste, grade: post.grade, gradeKind: L.gradeKind(post.grade), email, search: [name, [a.Prenom, a.NOM].map(text).join(' '), poste, email].join(' ') }; })
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const peopleById = {}; people.forEach(p => { peopleById[p.id] = p; });
    const notifByProject = {};
    (env.notifications || []).forEach(n => { notifByProject[refId(n.Projet)] = text(n.notifications_Statut); });
    // signees : numéros des pièces jointes de la colonne « Notifications_Signees » (la notification signée, relue par la vue « Relecture & envoi »).
    // programme : libellé du programme du projet (colonne Programme, ou Programme_Axe_InnovationS comme le Kanban), pour le filtre de la vue « Relecture & envoi » ; '' sans programme.
    const programmeById = new Map((env.programmes || []).map(r => [r.id, text(r.Programme).trim()]));
    const programmeOf = p => {
      const raw = p.Programme != null && p.Programme !== '' && p.Programme !== 0 ? p.Programme : p.Programme_Axe_InnovationS, id = refId(raw);
      return (id && programmeById.get(id)) || (typeof raw === 'string' ? raw.trim() : '');
    };
    // Type de la ligne (Projets.Type_projet, demande d'Antoine du 30/11/2026) : un projet peut avoir plusieurs lignes de même nom (prolongation, réattribution). `typeTag` / `typeKind` /
    // `typeTitle` : l'étiquette à côté du nom (js/core/project-type.js) ; `label` : le nom avec son type (« INNOVX · Prolongation »), pour les listes, les messages et l'accessibilité ;
    // `typeText` : ce que la recherche du menu trouve en plus du nom ; `typeRank` : à nom égal, la ligne initiale avant ses prolongations.
    const PT = global.CoreProjectType;
    const typeOf = p => (PT ? PT.describe(p, env.projets) : { tag: '', kind: '', title: '' });
    const projects = (env.projets || []).filter(p => text(p.Acronyme).trim()).map(p => { const type = typeOf(p); return ({ id: p.id, acro: text(p.Acronyme).trim(), label: type.tag ? text(p.Acronyme).trim() + ' · ' + type.tag : text(p.Acronyme).trim(), typeTag: type.tag, typeKind: type.kind, typeTitle: type.title, typeText: PT ? PT.searchText(p, env.projets) : '', typeRank: PT ? PT.sortRank(p) : 0, titre: text(p.Projet).trim(), notif: notifByProject[p.id] || text(p.Statut_Macro), signees: refList(p.Notifications_Signees), porteurId: refId(p.Porteur_1), programme: programmeOf(p) }); })
      .sort((a, b) => a.acro.localeCompare(b.acro, 'fr') || a.typeRank - b.typeRank);
    const projectsById = {}; projects.forEach(p => { projectsById[p.id] = p; });
    const lieux = (raw.Lieux || []).map(r => ({ id: r.id, nom: lieuLabel(r), sub: lieuSub(r) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const lieuxById = {}; lieux.forEach(l => { lieuxById[l.id] = l; });
    const gfs = (raw.GFS_Fichiers || []).filter(f => !f.SupprimeLe && text(f.Nom).trim())
      .map(f => ({ id: f.id, ident: text(f.Identifiant) || String(f.id), nom: text(f.Nom).trim(), attachmentIds: refList(f.Contenu) }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const gfsByIdent = {}; gfs.forEach(f => { gfsByIdent[f.ident] = f; });

    // Grands programmes (table Grands_Programmes) : { id, nom, court, tone } dans l'ordre de la table. `court` = l'abréviation de la pastille, tirée du seul nom (voir L.programmeShort ;
    // la colonne d'acronymes n'est pas lue), `tone` = la teinte (0 à 5). Vide quand la table n'existe pas dans le document : la page n'affiche alors aucune pastille.
    const grands = (raw[PROG_TABLE] || []).map(r => ({ id: r.id, nom: text(r.Nom).trim() || text(r.Grands_Programmes).trim() || text(r.Acronymes).trim() || text(r.Acronyme).trim() }))
      .filter(g => g.nom).sort((a, b) => a.id - b.id)
      .map((g, i) => ({ id: g.id, nom: g.nom, court: L.programmeShort(g.nom), tone: i % L.PROGRAMME_TONES }));
    const grandsById = {}; grands.forEach(g => { grandsById[g.id] = g; });
    const bySeance = name => { const out = {}; (raw[name] || []).forEach(r => { (out[refId(r.Seance)] = out[refId(r.Seance)] || []).push(r); }); return out; };
    const pointsBy = bySeance('Instance_Points'), guestsBy = bySeance('Instance_Invites'), relBy = bySeance('Instance_Relectures'),
      valBy = bySeance('Instance_Validations'), expBy = bySeance('Export_VP');

    // Composition des instances : colonnes retrouvées par leurs valeurs (voir L.detectComposition).
    const composition = L.detectComposition(raw.Composition || [], { instances: (raw.Instances || []).map(row => ({ id: row.id, nom: instanceName(row) })), people, types: raw.Composition__types || {}, refNames: raw.Composition__refNames || {} });
    composition.tableId = raw.Composition__id || '';
    // Colonnes de modèle en référence : un identifiant (nombre) dont le nom se lit dans la table des modèles ; en texte : le nom lui-même. Un modèle supprimé se lit « vide ».
    const modelNames = {};
    MODELS_TABLES.forEach(table => (raw[table] || []).forEach(row => { const name = modelNameOf(row); if (name && modelNames[row.id] == null) modelNames[row.id] = name; }));
    const modelCell = value => (typeof value === 'number' ? (modelNames[value] || '') : text(value));
    const everyInstance = (raw.Instances || []).map(row => {
      const steps = choiceList(row.Etapes_actives).map(label => keyOfStep[label]).filter(Boolean);
      const nom = instanceName(row), rule = L.instanceRule(nom);
      const cfg = {
        heureDebut: /^\d{1,2}:\d{2}$/.test(text(row.Heure_debut).trim()) ? text(row.Heure_debut).trim() : '09:30',
        duree: Number(row.Duree_min) > 0 ? Number(row.Duree_min) : ((rule && rule.duree) || 180), // CTO : 1 h 45 par défaut
        // Paramétrage enregistré d'abord ; sinon les étapes propres au type d'instance (Comité innovation : sans envoi du CR ni notifications).
        steps: steps.length ? L.ALL_STEP_KEYS.filter(k => k === 'odj' || steps.indexOf(k) >= 0) : (rule ? rule.steps.slice() : L.ALL_STEP_KEYS.slice()),
        relecteurs: refList(row.Relecteurs_CR), permanents: refList(row.Invites_permanents),
        composition: (composition.byInstance[row.id] || []).slice(),
        modInvitation: modelCell(row.Modele_invitation), modInvitationSpec: modelCell(row.Modele_invitation_specifique), modCr: modelCell(row.Modele_CR), modNotif: modelCell(row.Modele_notification), modCourrier: modelCell(row.Modele_courrier_notification),
        heuresChoix: rule && rule.heures ? rule.heures.slice() : [] // heures de début proposées d'un clic (CTO : 9h00 ou 10h45)
      };
      return { id: row.id, nom, cfg, seances: [], known: !!rule, principal: !!(rule && rule.principal) };
    });
    // Seules les instances CTO Innovation et Comité innovation sont présentées (10/11/2026). Si aucune ne porte l'un de ces
    // noms (nom différent dans Grist), on garde tout plutôt que d'afficher une page vide : `filtered` le dit.
    const known = everyInstance.filter(i => i.known);
    const filtered = known.length > 0;
    // Les plus complètes d'abord (le CTO a toutes les étapes), puis par nom : même ordre que dans la maquette.
    const instances = (filtered ? known : everyInstance).slice().sort((a, b) => (b.cfg.steps.length - a.cfg.steps.length) || a.nom.localeCompare(b.nom, 'fr'));
    const instById = {}; instances.forEach(i => { instById[i.id] = i; });
    // Boutons d'instance du bandeau : les instances principales (CTO Innovation, Comité innovation) ; les autres sont derrière l'icône
    // « Autres instances ». Sans instance principale (noms différents dans Grist : on garde tout), les deux premières font les boutons.
    const instancesMain = instances.some(i => i.principal) ? instances.filter(i => i.principal) : instances.slice(0, 2);
    const instancesOthers = instances.filter(i => instancesMain.indexOf(i) < 0);

    const seanceById = {};
    (raw.Suivi_Instance || []).forEach(row => {
      const inst = instById[refId(row.Instance)];
      if (!inst) return;
      const hp = L.parisParts(row.Heure);
      const date = L.gristDateToIso(row.date) || (hp ? hp.date : '');
      const rows = (pointsBy[row.id] || []).slice().sort((a, b) => (Number(a.Ordre) || 0) - (Number(b.Ordre) || 0) || a.id - b.id).map(p => ({
        id: p.id, ordre: Number(p.Ordre) || 0, titre: text(p.Titre), nature: L.choiceKey(C.nature, p.Nature, 'discussion'),
        duree: Number(p.Duree_min) || 0, projets: refList(p.Projets), invites: refList(p.Invites), presentateurs: refList(p.Presentateurs),
        lienType: L.choiceKey(C.lien, p.Lien_type, ''), lien: text(p.Lien), parent: refId(p.Parent), lieA: refId(p.Lie_a), notes: text(p.Notes), celluleOp: text(p.Notes_cellule_op), grands: refList(p[PROG_COL]), subs: [],
        option: p.En_option === true || p.En_option === 1 || p.En_option === 'true'
      }));
      // Les sous-points (Parent renseigné) se rangent sous leur point ; un parent absent, ou qui est lui-même un sous-point, laisse la ligne au premier niveau.
      const rowById = {}; rows.forEach(r => { rowById[r.id] = r; });
      const isSub = r => !!r.parent && !!rowById[r.parent] && !rowById[r.parent].parent && r.parent !== r.id;
      rows.filter(isSub).forEach(r => rowById[r.parent].subs.push(r));
      // Un sous-point n'a pas d'état « option » propre (il suit son point) ; au premier niveau, les points en option passent APRÈS les autres (leur ordre relatif est gardé).
      rows.filter(isSub).forEach(r => { r.option = false; });
      const topRows = rows.filter(r => !isSub(r));
      const points = topRows.filter(r => !r.option).concat(topRows.filter(r => r.option));
      const guests = (guestsBy[row.id] || []).map(g => ({
        id: g.id, personneId: refId(g.Personne), origine: L.choiceKey(C.origine, g.Origine, 'permanent'),
        ecritLe: L.gristDateToIso(g.Ecrit_le), passageLe: L.gristDateToIso(g.Passage_envoye_le), passageHeure: text(g.Passage_envoye_heure).trim(),
        reponse: L.choiceKey(C.reponse, g.Reponse, 'attente'), dispoDe: text(g.Dispo_de).trim(), dispoA: text(g.Dispo_a).trim(),
        commentaire: text(g.Commentaire), appel: L.choiceKey(C.appel, g.Appel, '')
      }));
      const relectures = {};
      (relBy[row.id] || []).forEach(r => {
        const statut = L.choiceKey(C.relecture, r.Statut, '');
        if (statut) relectures[refId(r.Personne)] = { id: r.id, statut, le: L.gristDateToIso(r.Relu_le) };
      });
      const validations = {};
      (valBy[row.id] || []).forEach(v => { const key = keyOfStep[text(v.Etape)]; if (key) validations[key] = { id: v.id, le: L.gristDateToIso(v.Date), par: refId(v.Par) }; });
      const exports = {};
      (expBy[row.id] || []).forEach(e => {
        const signeeLe = e.Signee_le ? (L.parisParts(e.Signee_le) || {}).date || '' : '';
        exports[refId(e.Projet)] = { id: e.id, aEnvoyer: !!e.A_envoyer, le: L.gristDateToIso(e.Mis_a_dispo_le), par: refId(e.Mis_a_dispo_par), signee: !!e.Signee, signeeLe };
      });
      const seance = {
        id: row.id, instId: inst.id, num: text(row.Numero).trim(), date, heure: hp ? hp.time : inst.cfg.heureDebut, heureSet: !!hp,
        dureeSeance: Number(row.Duree_min) > 0 ? Math.round(Number(row.Duree_min)) : 0, // durée propre à la séance (0 : la durée habituelle de l'instance, voir L.seanceDuree)
        commentaireCellule: text(row.Commentaire_cellule_op), // commentaire général de la cellule op sur la séance, hors de tout point (étape « Cellule op »)
        salleId: refId(row.Salle), mailInvitationLe: L.gristDateToIso(row.Mail_invitation_le), mailCrLe: L.gristDateToIso(row.Mail_CR_le),
        v0: row.CR_V0_le ? { le: L.gristDateToIso(row.CR_V0_le), par: refId(row.CR_V0_par) } : null,
        crPdf: refList(row.CR_PDF),
        points, guests, relectures, validations, exports
      };
      inst.seances.push(seance);
      seanceById[seance.id] = seance;
    });
    instances.forEach(inst => inst.seances.sort((a, b) => (a.date < b.date ? 1 : (a.date > b.date ? -1 : b.id - a.id))));
    return { people, peopleById, projects, projectsById, lieux, lieuxById, gfs, gfsByIdent, grands, grandsById, instances, instById, seanceById, instancesFiltered: filtered, instancesMain, instancesOthers, composition };
  }

  global.InstancesData = {
    PROG_TABLE, PROG_COL,
    INSTANCES_COLUMNS, instancesColumns, MODEL_COLUMN_IDS, MODELS_TABLES, SEANCE_COLUMNS, GENERAL_COMMENT_HELP, PREFS_COLUMNS, prefsColumns, convertPrefs, NEW_TABLES, READ_TABLES, modelWriteValue, matchModel, findModelsTable, convertModelColumns,
    ensureSchema, config, DEFAULT_AUTO_SCHEMA, fetchAll, unreadableTables, PAGE_TABLES, createStore, buildModel, refId, refList, toList, text
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.InstancesData;
})(typeof window !== 'undefined' ? window : globalThis);
