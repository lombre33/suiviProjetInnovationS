/** Page Administratif — deux colonnes Notifications / Conventions, volets par
 * étape de statut (repliables et masquables, même patron que le Kanban Projets,
 * cf. js/pages/page-projets.js). Maquette validée par Antoine le 18/09/2026
 * (https://claude.ai/artifact/MELwepYao8LfGeVgNKY18W).
 *
 * Libellés exacts de statut (Choice Grist, chaîne complète avec le préfixe
 * "N) " — confirmé par docs/grist_structure : Statut_Macro compare littéralement
 * à "5) Convention signée de toutes les parties" et "8) Archivee").
 */
(function () {
  'use strict';
  const NOTIF_STAGES = [
    '1) Information projet saisies',
    '2) Notification_relecture',
    '3) Prette pour CTO',
    '4) complète',
    '5) envoyée pour signature VP',
    '6) Signée',
    '7) Transmise au porteur',
    '8) Archivee'
  ];
  // Étapes Conventions_statut redéfinies par Antoine le 29/09/2026 (5 → 4 étapes).
  const CONV_STAGES = [
    '1) Convention en redaction',
    '2) Convention en relecture',
    '3) Convention en signature',
    '4) Convention signée de toutes les parties'
  ];
  // Volet « Convention en cours » (demande du 30/11/2026) : une convention signée de toutes les parties
  // reste dans « Convention signée de toutes les parties » tant qu'elle n'a pas été transmise au porteur
  // par e-mail ET sur papier ; dès que les deux dates sont saisies, la carte passe dans « Convention en
  // cours ». Ce volet est CALCULÉ à partir des deux dates de transmission : ce n'est pas une valeur de
  // Conventions_statut (rien de nouveau écrit dans Grist, les formules qui lisent ce statut ne changent
  // pas). Effacer une des deux dates ramène la carte dans « signée de toutes les parties ».
  const CONV_ACTIVE_LABEL = 'Convention en cours';
  const CONV_PANELS = [...CONV_STAGES, CONV_ACTIVE_LABEL];
  const CONV_SIGNED_INDEX = CONV_STAGES.length - 1;
  const CONV_ACTIVE_INDEX = CONV_STAGES.length;
  // Anciennes valeurs Choice, tant que des lignes Grist n'ont pas été migrées :
  // sans ça, un projet portant encore l'ancien libellé disparaîtrait de tous les
  // volets. Lecture seule — toute écriture utilise les libellés ci-dessus.
  const CONV_LEGACY_STAGE_INDEX = {
    '2) Convention Relecture Partenaire(s)': 1,
    '3) Convention en signature UB': 2,
    '4) Convention en signature partenaire': 2,
    '5) Convention signée de toutes les parties': 3
  };
  // Colonnes ajoutées le 29/09/2026 (absentes de docs/grist_structure) ; la table
  // qui les porte (Projets ou Notifications) est déduite des colonnes chargées.
  const NEXT_STEP_FIELD = 'next_step';
  const LINK_FIELD = 'Lien_convention';
  // Convention en PDF (demande du 17/11/2026) : colonne Attachments de Projets, déjà documentée
  // (docs/grist_structure) et déjà listée, en lecture seule, dans la fiche projet. À partir de
  // l'étape « en signature », la cellule du lien devient la pièce jointe : le document envoyé à
  // la signature se téléverse, s'affiche et se télécharge ici. Avant (rédaction, relecture), le
  // lien reste : c'est le Word qu'on partage pour la relecture.
  const FILE_FIELD = 'Convention_de_reversement_le_cas_echeant';
  const FILE_FROM_STAGE = 2; // index de « 3) Convention en signature » dans CONV_STAGES
  // Transmission de la convention signée au porteur (demande du 03/11/2026) : deux dates,
  // une par canal, sous une seule phrase « Transmise au porteur le » + deux icônes.
  // La colonne historique (date unique du 29/09/2026) devient la date d'e-mail ; la
  // date papier est une colonne neuve, créée par le widget (CONV_NEW_COLUMNS).
  const TRANSMISE_MAIL_FIELD = 'Transmise_signee_au_porteur_le';
  const TRANSMISE_PAPER_FIELD = 'Transmise_signee_au_porteur_papier_le';
  // Qui doit faire la prochaine étape : ReferenceList vers Annuaire, format Grist
  // ['L', id, …]. Nom convenu avec le fil « To Do », qui lit cette colonne.
  const NEXT_STEP_RESP_FIELD = 'next_step_responsable';
  // « Dernière action » : colonne Date qui existait déjà dans Projets
  // (docs/grist_structure). Posée automatiquement à chaque modification faite depuis une carte
  // Conventions ou Notifications (lastActionStamp), modifiable à la main au clic.
  const LAST_ACTION_FIELD = 'convention_Date_derniere_modification';
  // Sous-étapes du statut de l'UB uniquement (demande du 10/11/2026, variante « pastilles
  // sous le statut » de la maquette) : selon le statut de signature de l'UB, une ou deux
  // dates à renseigner sous sa pastille. Relu → relecture ; en cours de signature →
  // signature. Les autres établissements n'ont pas de sous-étape. Une colonne Date par
  // sous-étape, créée par le widget (CONV_NEW_COLUMNS).
  const UB_STATUS_FIELD = 'convention_statut_UB';
  const UB_STEPS = {
    1: { phase: 'Relecture', steps: [
      { key: 'v1', column: 'convention_UB_v1_le', short: 'V1', label: 'V1 disponible',
        description: 'Date à laquelle la V1 de la convention est disponible pour la relecture de l\'UB. Sous-étape du statut UB (page Administratif, onglet Conventions).' },
      { key: 'relu', column: 'convention_UB_relu_le', short: 'Relu H. & A.', label: 'Relu par Hélène & Antoine',
        description: 'Date à laquelle la convention a été relue par Hélène et Antoine. Sous-étape du statut UB (page Administratif, onglet Conventions).' }
    ] },
    2: { phase: 'Signature', steps: [
      { key: 'visa', column: 'convention_UB_visa_le', short: 'Visa', label: 'Demande de visa',
        description: 'Date de la demande de visa pour la signature de la convention par l\'UB. Sous-étape du statut UB (page Administratif, onglet Conventions).' },
      { key: 'parapheur', column: 'convention_UB_parapheur_le', short: 'Parapheur', label: 'Parapheur envoyé',
        description: 'Date d\'envoi de la convention dans le parapheur pour signature de l\'UB. Sous-étape du statut UB (page Administratif, onglet Conventions).' }
    ] }
  };
  const UB_STEP_LIST = Object.values(UB_STEPS).flatMap(phase => phase.steps);
  // Colonnes que le widget crée lui-même au premier lancement si elles manquent
  // (ensureAdministratifColumns). Seules les colonnes réellement neuves : créer une
  // colonne déjà présente côté Notifications masquerait les valeurs existantes.
  const CONV_NEW_COLUMNS = [
    { id: NEXT_STEP_RESP_FIELD, type: 'RefList:Annuaire', isFormula: false,
      description: 'Personnes (Annuaire) qui doivent réaliser la prochaine étape de la convention. Renseignée depuis la page Administratif du widget ; sert aussi à la page To Do.' },
    { id: TRANSMISE_PAPER_FIELD, type: 'Date', isFormula: false,
      description: 'Date à laquelle la convention signée a été transmise au porteur par courrier papier. Son équivalent par e-mail est Transmise_signee_au_porteur_le.' },
    ...UB_STEP_LIST.map(step => ({ id: step.column, type: 'Date', isFormula: false, description: step.description }))
  ];
  // Date de début du projet (Projets.Date_debut_Projet, Date Grist = secondes
  // epoch à minuit UTC) affichée en lecture seule sur chaque carte, colorée selon
  // l'urgence (demande d'Antoine du 01/10/2026). Seuils en jours AVANT le début,
  // par onglet : en dessous de `red` rouge, jusqu'à `orange` orange, au-delà de
  // 60 jours vert, entre les deux neutre. Date passée = rouge. Inclusif côté
  // orange pour Notifications ("entre une et trois semaines"), strict pour
  // Conventions ("moins de 2 semaines", "moins d'un mois", mois = 30 jours).
  const START_DATE_FIELD = 'Date_debut_Projet';
  const URGENCY_GREEN_ABOVE_DAYS = 60;
  const URGENCY_RULES = {
    notif: { redBelow: 7, orangeUpTo: 21, orangeInclusive: true },
    conv: { redBelow: 14, orangeUpTo: 30, orangeInclusive: false }
  };
  const URGENCY_LABELS = { red: 'urgent', orange: 'à surveiller', green: 'pas d\'urgence', neutral: '' };
  const ICON_CALENDAR = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
  // 4 états (ajout de "Non relu" le 18/09/2026 — rien de rempli, état par défaut avant toute
  // relecture) : PARTNER_STATUSES[0] est la barre vide, les trois suivants sont ses segments.
  // Valeurs Choice de Grist, écrites telles quelles (jamais reformulées).
  const PARTNER_STATUSES = ['Non relu', 'Relu', 'en cours de signature', 'Signé'];
  // Barre de signature d'un signataire (retour d'Antoine du 30/11/2026 : trois clics sur une même
  // pastille pour passer de Relu à En signature puis Signé, pas clair pour les collègues) : une barre
  // découpée en 3 segments étiquetés, cliquables au fur et à mesure. Un clic remplit le segment (et
  // ceux d'avant) ; recliquer un segment rempli le retire avec tous ceux à sa droite. Le segment i
  // correspond à PARTNER_STATUSES[i + 1] ; le libellé est court (la colonne ne fait que 118 à 136 px),
  // le nom complet est dans l'infobulle.
  const PARTNER_SEGMENTS = [
    { label: 'Relu', title: 'Relu' },
    { label: 'Signature', title: 'En cours de signature' },
    { label: 'Signé', title: 'Signé' }
  ];
  const ICON_CHEVRON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  const ICON_EYE_OFF = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a20.3 20.3 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a20.3 20.3 0 0 1-3.22 4.44M14.12 14.12a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
  // Icône "œil ouvert" — symétrique de ICON_EYE_OFF (même eye-off sans la barre),
  // utilisée pour restaurer un volet masqué (demande du 01/10/2026 : le "+"
  // précédent n'était pas assez clair).
  const ICON_EYE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const ICON_VIEW_CARDS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.3"></rect><rect x="14" y="3" width="7" height="7" rx="1.3"></rect><rect x="3" y="14" width="7" height="7" rx="1.3"></rect><rect x="14" y="14" width="7" height="7" rx="1.3"></rect></svg>';
  const ICON_GRIP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7"></circle><circle cx="15" cy="6" r="1.7"></circle><circle cx="9" cy="12" r="1.7"></circle><circle cx="15" cy="12" r="1.7"></circle><circle cx="9" cy="18" r="1.7"></circle><circle cx="15" cy="18" r="1.7"></circle></svg>';
  const ICON_EXTERNAL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>';
  const ICON_LINK_EDIT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.83 2.83 0 1 1 4 4L7 21l-4 1 1-4z"></path></svg>';
  const ICON_LINK_ADD = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
  const ICON_ATTACH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>';
  const ICON_PDF = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><polyline points="14 2.5 14 8 19 8"></polyline></svg>';
  const ICON_DOWNLOAD = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
  const ICON_MAIL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2"></rect><polyline points="3 7 12 13.5 21 7"></polyline></svg>';
  const ICON_PAPER = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><polyline points="14 2.5 14 8 19 8"></polyline><line x1="9" y1="13" x2="15" y2="13"></line><line x1="9" y1="17" x2="15" y2="17"></line></svg>';
  // Une icône par sous-étape de l'UB (fichier, œil, coche cerclée, avion en papier), 11 px.
  const stepSvg = body => `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const STEP_ICONS = {
    v1: stepSvg('<path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><polyline points="14 2.5 14 8 19 8"></polyline>'),
    relu: stepSvg('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path><circle cx="12" cy="12" r="3"></circle>'),
    visa: stepSvg('<circle cx="12" cy="12" r="9"></circle><path d="M8 12.5l2.7 2.7L16 9.8"></path>'),
    parapheur: stepSvg('<path d="M22 2L11 13"></path><path d="M22 2l-7 20-4-9-9-4z"></path>')
  };
  const STEP_MAIL_ICON = stepSvg('<rect x="2.5" y="4.5" width="19" height="15" rx="2"></rect><polyline points="3 7 12 13.5 21 7"></polyline>');
  const ICON_USER_PLUS ='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20a6.5 6.5 0 0 1 13 0"></path><line x1="19" y1="7" x2="19" y2="13"></line><line x1="16" y1="10" x2="22" y2="10"></line></svg>';
  const ICON_VIEW_ROWS ='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="18" x2="20" y2="18"></line></svg>';

  const text = value => value == null ? '' : String(value);
  const escape = CoreUtils.escapeHtml;
  const tableRows = name => (window.CoreState && CoreState.getTable(name)) || [];
  const rowById = (tableName, id) => CoreUtils.findById(tableRows(tableName), id);
  const refId = value => (value && typeof value === 'object') ? (value.id ?? value) : value;
  // Référence dont la ligne n'est pas lisible (règle d'accès Grist, table refusée, ligne supprimée) : « Personne (id 12) non lisible » plutôt
  // que le numéro brut ; refTips donne la raison probable pour l'infobulle (js/core/access-diagnostic.js). Une valeur texte reste telle quelle.
  const unresolved = (tableName, value, kind) => tableName && window.CoreAccess && !rowById(tableName, refId(value)) ? CoreAccess.unresolvedRef(tableName, refId(value), kind) : null;
  const refTips = (value, tableName, kind) => {
    if (Array.isArray(value)) return value.filter(item => item !== 'L').flatMap(item => refTips(item, tableName, kind));
    if (!value || (typeof value === 'object' && value.id == null)) return [];
    const missing = unresolved(tableName, value, kind);
    return missing ? [`${missing.label} — ${missing.title}`] : [];
  };
  const refLabel = (value, tableName, fields = []) => {
    if (Array.isArray(value)) return value.filter(item => item !== 'L').map(item => refLabel(item, tableName, fields)).filter(Boolean).join(', ');
    if (!value) return ''; // référence vide (0 côté Grist) — jamais afficher "0"
    const row = tableName ? rowById(tableName, refId(value)) : null;
    const candidate = row || (value && typeof value === 'object' ? value : null);
    if (candidate) {
      for (const name of fields) if (candidate[name] != null && candidate[name] !== '') return text(candidate[name]);
      return text(candidate.NOM || candidate.nom_et_Prenom || candidate.name || candidate.label || candidate.Acronyme || candidate.id);
    }
    const missing = unresolved(tableName, value);
    return missing ? missing.label : text(value);
  };
  const valueLabel = (value, tableName, fields) => Array.isArray(value) ? value.map(item => refLabel(item, tableName, fields)).filter(Boolean).join(', ') : refLabel(value, tableName, fields);
  const programmeLabel = value => valueLabel(value, 'Programmes', ['Programme']);
  const personLabel = value => {
    if (Array.isArray(value)) return value.map(personLabel).filter(Boolean).join(', ');
    if (!value) return ''; // référence vide (0 côté Grist) — jamais afficher "0"
    const row = rowById('Annuaire', refId(value));
    if (row) return text(row.nom_et_Prenom || [row.NOM, row.Prenom].filter(Boolean).join(' '));
    if (value && typeof value === 'object') return text(value.nom_et_Prenom || [value.NOM, value.Prenom].filter(Boolean).join(' ') || value.name || value.id);
    const missing = unresolved('Annuaire', value, 'Personne');
    return missing ? missing.label : text(value);
  };
  const instanceLabel = value => {
    if (Array.isArray(value)) return value.map(instanceLabel).filter(Boolean).join(', ');
    const suivi = rowById('Suivi_Instance', refId(value));
    if (suivi) return refLabel(suivi, null, ['Nom', 'name']) || valueLabel(suivi.Instance, 'Instances', ['Instances']);
    if (!value || rowById('Instances', refId(value)) || typeof value === 'object') return valueLabel(value, 'Instances', ['Instances']);
    const missing = unresolved('Suivi_Instance', value, 'Instance');
    return missing ? missing.label : text(value);
  };
  const normalized = value => text(value).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const field = (project, names) => { for (const name of names) if (project[name] != null && project[name] !== '') return project[name]; return ''; };
  const stripOrdinal = label => text(label).replace(/^\d+\)\s*/, '');
  const referencedIds = value => Array.isArray(value) ? value.filter(item => item !== 'L' && item != null && item !== 0) : [];

  // CTO#xx : extrait du libellé complet de l'instance rattachée (même résolution
  // que page-projets.js/project-modal.js) — champ source exact encore à confirmer
  // par Antoine côté Grist (Instances.Instances), cf. mémoire d'équipe.
  function ctoRef(project) {
    const label = instanceLabel(field(project, ['Instance_ratachee', 'Instance', 'Instances']));
    const match = text(label).match(/CTO\s*#?\s*(\d+)/i);
    return match ? `CTO#${match[1]}` : '';
  }

  function getProjects() { return (window.CoreState && CoreState.getTable('Projets')) || []; }
  function projectById(id) { return CoreUtils.findById(getProjects(), id); }
  // Un projet peut avoir plusieurs lignes de même nom (prolongation, réattribution : colonne Type_projet, demande d'Antoine du 30/11/2026). Nom dans les messages :
  // « INNOVX · Prolongation » ; étiquette du type à côté du nom des cartes ; la recherche trouve aussi par le type (js/core/project-type.js).
  function projectName(project) { const name = CoreUtils.projectName(project, project.id); return window.CoreProjectType ? CoreProjectType.withType(name, project) : text(name); }
  function typeTag(project) { return window.CoreProjectType ? CoreProjectType.tagHtml(project) : ''; }
  function matchesSearch(project, search) { return normalized(text(project.Acronyme)).includes(search) || (!!window.CoreProjectType && CoreProjectType.matches(project, search, undefined, { title: false })); } // recherche sur l'acronyme (et le type), pas sur le titre du projet
  function getNotifications() { return (window.CoreState && CoreState.getTable('Notifications')) || []; }
  function notifRowFor(projectId) { return CoreUtils.indexBy(getNotifications(), 'projet', row => refId(row.Projet)).get(String(projectId)); }
  function notifStageIndex(projectId) {
    const row = notifRowFor(projectId);
    return row ? NOTIF_STAGES.indexOf(text(row.notifications_Statut)) : -1;
  }
  // Un projet n'entre dans l'onglet Conventions que si sa case « Convention de
  // reversement » est cochée : même règle que le Kanban Projets (classifyStatus) et
  // que la formule Statut_Macro de Grist. Sans ce filtre, TOUS les projets s'y
  // retrouvaient, car Conventions_statut vaut « Convention en redaction » par défaut
  // pour n'importe quelle ligne (signalé par Antoine le 01/10/2026).
  function needsConvention(project) {
    const value = project.Convention_de_reversement;
    return value === true || value === 1 || ['true', 'oui', 'cochee'].includes(normalized(value));
  }
  function convStageIndex(project) {
    const value = text(project.Conventions_statut);
    const idx = CONV_STAGES.indexOf(value);
    if (idx !== -1) return idx;
    if (Object.prototype.hasOwnProperty.call(CONV_LEGACY_STAGE_INDEX, value)) return CONV_LEGACY_STAGE_INDEX[value];
    // Libellé sans numéro d'étape (ex. valeur par défaut de la colonne dans Grist).
    const bare = normalized(stripOrdinal(value));
    return bare ? CONV_STAGES.findIndex(stage => normalized(stripOrdinal(stage)) === bare) : -1;
  }

  // Volet affiché : l'étape enregistrée, sauf « signée de toutes les parties » dont les deux transmissions
  // au porteur (e-mail et papier) sont datées, qui passe dans « Convention en cours ».
  const isTransmitted = (project, column) => !!CoreUtils.gristDateToInput(readField(project, column));
  function convPanelIndex(project) {
    const stored = convStageIndex(project);
    return stored === CONV_SIGNED_INDEX && isTransmitted(project, TRANSMISE_MAIL_FIELD) && isTransmitted(project, TRANSMISE_PAPER_FIELD)
      ? CONV_ACTIVE_INDEX : stored;
  }

  // next_step / date de transmission / lien : la table d'origine n'est pas
  // documentée, on l'infère des colonnes réellement chargées (Projets par
  // défaut, puis la fiche Notifications du projet).
  function homeRowFor(project, column) {
    if (!(column in project)) {
      const notifRow = notifRowFor(project.id);
      if (notifRow && column in notifRow) return { table: 'Notifications', row: notifRow };
    }
    return { table: 'Projets', row: project };
  }
  function readField(project, column) { return homeRowFor(project, column).row[column]; }
  // Valeur locale mise à jour AVANT l'écriture : un rendu déclenché pendant
  // l'aller-retour Grist (clic ailleurs) ne doit pas réafficher l'ancienne valeur
  // — un blur ultérieur l'écraserait alors dans Grist — et deux actions d'affilée
  // (deux personnes cochées, deux pastilles cliquées) partent de l'état à jour.
  // Si l'écriture échoue, la cellule revient à la dernière valeur qui a RÉELLEMENT
  // atteint Grist (`base`, jamais la valeur optimiste d'une écriture voisine encore en
  // vol ou refusée) ; une écriture plus récente de la même cellule fait foi : seule la
  // dernière peut annuler.
  const cellWrites = new Map();
  async function optimisticWrite(table, row, fields) {
    const entries = Object.keys(fields).map(name => {
      const key = `${table}:${row.id}:${name}`;
      let cell = cellWrites.get(key);
      if (!cell) { cell = { pending: 0, token: 0, existed: false, base: undefined }; cellWrites.set(key, cell); }
      if (cell.pending === 0) { cell.existed = name in row; cell.base = row[name]; }
      cell.pending += 1;
      cell.token += 1;
      return { name, key, cell, token: cell.token };
    });
    Object.entries(fields).forEach(([name, value]) => { row[name] = value; });
    let failure = null;
    try { await writeFields(table, row.id, fields); } catch (err) { failure = err; }
    entries.forEach(({ name, key, cell, token }) => {
      cell.pending -= 1;
      if (!failure) { cell.existed = true; cell.base = fields[name]; }
      else if (cell.token === token) { if (cell.existed) row[name] = cell.base; else delete row[name]; }
      if (cell.pending === 0) cellWrites.delete(key);
    });
    if (failure) throw failure;
  }
  // « Dernière action » automatique (demande du 17/11/2026) : toute écriture faite depuis une carte
  // Conventions (étape, statuts de signature, dates, commentaire, next step, responsables, lien, PDF)
  // ou Notifications (étape « Suivant → », commentaire) pose aussi la date du jour dans
  // `convention_Date_derniere_modification` (Projets : une seule date par projet, affichée sur les deux
  // types de cartes), dans la MÊME écriture (un seul aller-retour : jamais une date sans sa
  // modification, ni l'inverse). Le champ reste modifiable à la main : une saisie manuelle n'est jamais
  // écrasée par sa propre écriture (`fields` la contient déjà, ou c'est elle qu'on écrit), et la
  // modification suivante la remet à la date du jour. Rien n'est ajouté quand la colonne manque dans
  // Projets, est une colonne formule (le widget n'en écrit jamais) ou vaut déjà aujourd'hui (pas
  // d'écriture inutile). La modale projet et les autres pages n'y touchent pas.
  function lastActionStamp(project, fields = {}) {
    if (LAST_ACTION_FIELD in fields || !(LAST_ACTION_FIELD in project)) return {};
    if (window.CoreGrist?.isFormulaColumn?.('Projets', LAST_ACTION_FIELD)) return {};
    const today = todayIso();
    if (CoreUtils.gristDateToInput(project[LAST_ACTION_FIELD]) === today) return {};
    return { [LAST_ACTION_FIELD]: Math.floor(Date.parse(`${today}T00:00:00Z`) / 1000) };
  }
  // Le champ de la carte suit la valeur locale, en place (jamais outerHTML : la cible d'un clic en
  // cours serait détachée). Un champ que l'on est en train de saisir n'est pas touché.
  function syncLastActionInput(project) {
    const iso = CoreUtils.gristDateToInput(project[LAST_ACTION_FIELD]);
    document.querySelectorAll('#admin-col-notif [data-lastaction-project], #admin-col-conv [data-lastaction-project]').forEach(input => {
      if (input.dataset.lastactionProject === String(project.id) && input !== document.activeElement && DateInput.iso(input) !== iso) DateInput.setIso(input, iso);
    });
  }
  async function writeProjectColumn(project, column, value) {
    const { table, row } = homeRowFor(project, column);
    const stamp = lastActionStamp(project, { [column]: value });
    if (table === 'Projets') {
      const writing = optimisticWrite(table, row, { [column]: value, ...stamp });
      syncLastActionInput(project); // valeur locale déjà posée : le champ suit tout de suite
      try { await writing; } catch (err) { syncLastActionInput(project); throw err; } // refus : retour à l'état précédent
      return;
    }
    // Colonne d'origine dans Notifications : la date reste dans Projets, deux écritures.
    await optimisticWrite(table, row, { [column]: value });
    if (!(LAST_ACTION_FIELD in stamp)) return;
    try { await optimisticWrite('Projets', project, stamp); } finally { syncLastActionInput(project); }
  }
  // Seuls http(s) sont ouvrables : une valeur saisie directement dans Grist (ex. "javascript:...") ne doit jamais devenir un href cliquable.
  // La règle est celle de toutes les pages (CoreUtils.normalizeLink / safeLink, js/core/utils.js).
  const normalizeLink = raw => CoreUtils.normalizeLink(raw);
  const safeLink = raw => CoreUtils.safeLink(raw);
  function partnerStatusIndex(project, fieldName) {
    const idx = PARTNER_STATUSES.indexOf(text(project[fieldName]));
    return idx === -1 ? 0 : idx;
  }

  // Statut qui résulte d'un clic sur le segment `segment` (1 = Relu, 2 = Signature, 3 = Signé) d'une barre
  // dont `current` segments sont remplis (0 = Non relu) : un segment vide se remplit avec ceux d'avant ;
  // un segment déjà rempli se retire avec tous ceux à sa droite.
  function statusAfterSegmentClick(current, segment) {
    return segment <= current ? segment - 1 : segment;
  }

  function partnersFor(project) {
    const etabs = referencedIds(project.Partenaire_s_convention_reversement).map(id => rowById('Etablissements', id)).filter(Boolean);
    const defs = [{ label: 'UB', field: UB_STATUS_FIELD }];
    if (etabs[0]) defs.push({ label: text(etabs[0].Acronyme || etabs[0].Nom_complet), field: 'convention_statut_partenaire_1' });
    if (etabs[1]) defs.push({ label: text(etabs[1].Acronyme || etabs[1].Nom_complet), field: 'convention_statut_partenaire_2' });
    return defs.map(def => ({ ...def, statusIndex: partnerStatusIndex(project, def.field) }));
  }

  // Étape qu'impliquent les statuts de signature (UB + partenaires de la convention) :
  // « signée de toutes les parties » quand tous ont signé ; sinon la convention est
  // là où en est le signataire le plus avancé — un « Relu » la place en relecture, un
  // « en cours de signature » (ou un signataire qui a déjà signé) en signature, tant
  // que tout le monde n'a pas signé. Demande d'Antoine du 03/11/2026.
  function stageFromStatuses(indexes) {
    const signed = PARTNER_STATUSES.length - 1;
    if (indexes.every(i => i === signed)) return CONV_STAGES.length - 1;
    return Math.min(Math.max(...indexes), CONV_STAGES.length - 2);
  }

  // Horloge remplaçable (tests). "Aujourd'hui" est une date CALENDAIRE locale, pas un
  // instant : la date de début est un jour (minuit UTC), l'écart en jours ne dépend
  // donc ni de l'heure de la journée ni des changements d'heure.
  let nowFn = () => new Date();
  function daysUntilStart(epochSeconds) {
    const now = nowFn();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor((epochSeconds * 1000 - todayUtc) / 86400000);
  }
  function urgencyTone(side, days) {
    const rule = URGENCY_RULES[side];
    if (days < rule.redBelow) return 'red'; // inclut les dates passées
    if (rule.orangeInclusive ? days <= rule.orangeUpTo : days < rule.orangeUpTo) return 'orange';
    return days > URGENCY_GREEN_ABOVE_DAYS ? 'green' : 'neutral';
  }
  function relativeDays(days) {
    if (days === 0) return 'aujourd\'hui';
    if (days === 1) return 'demain';
    if (days === -1) return 'hier';
    return days > 0 ? `dans ${days} jours` : `il y a ${-days} jours`;
  }
  // null quand la colonne est vide ou illisible : alors rien ne s'affiche.
  // Étape terminée (isDone) : la date reste visible mais sans couleur d'alerte,
  // l'urgence ne s'applique plus.
  function startDateInfo(project, side, isDone) {
    const raw = project[START_DATE_FIELD];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    const iso = CoreUtils.gristDateToInput(raw); // '' pour 0 / hors plage
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null; // années à 4 chiffres seulement
    const days = daysUntilStart(raw);
    const tone = isDone ? 'neutral' : urgencyTone(side, days);
    const [year, month, day] = iso.split('-');
    const sentence = [relativeDays(days), URGENCY_LABELS[tone]].filter(Boolean).join(', ');
    return { iso, tone, display: `${day}/${month}/${year}`, sentence };
  }
  // Pastille en lecture seule ; chaîne vide quand il n'y a pas de date : rien n'est affiché.
  function startDateChip(project, side, isDone) {
    const info = startDateInfo(project, side, isDone);
    if (!info) return '';
    return `<span class="admin-start is-${info.tone}" data-start-date="${escape(project.id)}" data-urgency="${info.tone}" title="${escape(`Début du projet le ${info.display} (${info.sentence})`)}">` +
      `${ICON_CALENDAR}<time datetime="${escape(info.iso)}">${escape(info.display)}</time>` +
      `<span class="visually-hidden"> — début du projet, ${escape(info.sentence)}</span></span>`;
  }

  // État d'affichage des volets (repliés / masqués) et du mode cartes/lignes —
  // purement local à la session, pas de persistance Grist (même choix que le
  // Kanban Projets).
  const panelState = {};
  function panelKey(side, idx) { return `${side}:${idx}`; }
  // Préférences chargées depuis Grist (voir loadAdministratifUserPreferences),
  // appliquées volet par volet au moment de sa toute première création dans
  // panelState — contrairement au Kanban Projets, panelState est peuplé
  // paresseusement (un volet n'existe qu'une fois rendu au moins une fois),
  // donc on ne peut pas écraser panelState directement au chargement.
  let pendingAdminPrefs = null;
  function ensurePanelState(side, idx, isInitiallyEmpty) {
    const key = panelKey(side, idx);
    if (!panelState[key]) {
      // Un volet sans aucun projet démarre replié — repli INITIAL uniquement,
      // un dépli/repli manuel de l'utilisateur n'est jamais écrasé ensuite —
      // sauf préférence sauvegardée, qui prime sur cette heuristique.
      const collapsed = pendingAdminPrefs
        ? (side === 'notif' ? pendingAdminPrefs.notifCollapsed : pendingAdminPrefs.convCollapsed).has(idx)
        : !!isInitiallyEmpty;
      const hidden = pendingAdminPrefs
        ? (side === 'notif' ? pendingAdminPrefs.notifHidden : pendingAdminPrefs.convHidden).has(idx)
        : false;
      panelState[key] = { collapsed, hidden };
    }
    return panelState[key];
  }
  let viewMode = 'rows';
  // Sous-onglet actif (le choix "2 colonnes côte à côte" a été abandonné le
  // 19/09/2026 : Antoine veut toute la largeur pour la vue lignes, et le
  // sélecteur logé dans le bandeau de filtre pour ne pas prendre de hauteur
  // en plus).
  let activeTab = 'notif';
  // Édition du lien de convention (un seul champ ouvert à la fois), carte glissée.
  let editingLinkId = null;
  let draggingCard = null;

  // Persistance des volets repliés/masqués (table Grist partagée avec le
  // Kanban Projets, cf. js/pages/page-projets.js — même id de ligne mis en
  // cache dans localStorage, une seule ligne de préférences par navigateur
  // pour toutes les pages). Signalé par Antoine le 19/09/2026 : ce choix
  // n'était pas du tout persisté sur cette page.
  const PREFS_TABLE = 'Preferences_Widget';
  // Colonne minimale si CETTE page doit créer la table elle-même — cas qui ne
  // devrait jamais se produire en pratique (js/app.js charge toujours les
  // préférences Kanban en premier, qui créent la table complète), gardé pour
  // ne pas dépendre de cet ordre.
  const EMAIL_TRIGGER_COLUMN = { id: 'Email_utilisateur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 };
  const ADMIN_PREFS_COLUMNS = [
    { id: 'Admin_notif_repliees', type: 'Text' },
    { id: 'Admin_notif_masquees', type: 'Text' },
    { id: 'Admin_conv_repliees', type: 'Text' },
    { id: 'Admin_conv_masquees', type: 'Text' },
    // Filtres de cette page : pas du tout persistés avant le 02/11/2026
    // (signalé par Antoine), contrairement à ceux du Kanban Projets (même
    // table partagée, colonnes propres pour ne pas mélanger les deux pages).
    // Filtre_programme (multi-sélection) encodé comme les volets
    // repliés/masqués : liste séparée par des virgules.
    { id: 'Admin_filtre_programme', type: 'Text' },
    { id: 'Admin_filtre_instance', type: 'Text' },
    { id: 'Admin_filtre_recherche', type: 'Text' },
    // Onglet affiché (notif / conv) : retenu depuis le 12/11/2026, pour retrouver « Conventions » après un rechargement.
    { id: 'Admin_onglet_actif', type: 'Text' },
    // Mail « Demande de visa » (sous-étape Visa de l'UB) : nom du modèle e-mail de Publipostage+ retenu, et messagerie
    // de la personne (« zimbra », sinon standard). Écrits à part (saveVisaMailPrefs), jamais avec les volets et les filtres.
    { id: 'Mail_visa_modele', type: 'Text' },
    { id: 'Mail_visa_client', type: 'Text' }
  ];
  let visaMailPrefs = { model: '', client: '' };
  let prefsRowId = null;
  const encodeIdxList = indices => indices.join(',');
  const decodeIdxList = value => text(value).split(',').map(s => s.trim()).filter(Boolean).map(Number);
  const encodeColumnList = CoreUtils.encodeList; // libellés des filtres : une virgule dans un nom ne les coupe pas en deux
  const decodeColumnList = CoreUtils.decodeList;

  // Filtres Programme ET Instance : multi-sélection (demande du 02/11/2026,
  // étendue aux instances le 03/11/2026 pour harmoniser les deux champs),
  // même pattern que js/pages/page-projets.js — valeurs cochées sur l'input
  // (dataset.selectedValues), encodées en liste séparée par des virgules.
  function multiComboValues(id) {
    return decodeColumnList(document.getElementById(id)?.dataset.selectedValues);
  }
  function currentFilters() {
    return {
      programmes: multiComboValues('admin-filter-programme'),
      instances: multiComboValues('admin-filter-instance'),
      search: normalized(document.getElementById('admin-filter-search')?.value)
    };
  }
  function hasActiveFilter() {
    const filters = currentFilters();
    return !!(filters.programmes.length || filters.instances.length || filters.search);
  }
  // Projet « invité » (js/core/project-focus.js) : on arrive ici pour voir sa ligne, elle se montre malgré les filtres et les volets repliés ou masqués.
  let guest = null;
  function filteredProjects() {
    const filters = currentFilters();
    guest = window.ProjectFocus ? ProjectFocus.guest('view-administratif', JSON.stringify(filters)) : null;
    // Les étiquettes Programme/Instance ne sont résolues que si le filtre correspondant est actif.
    const passes = project => {
      if (filters.programmes.length && !filters.programmes.includes(programmeLabel(field(project, ['Programme', 'Programme_Axe_InnovationS'])))) return false;
      if (filters.instances.length && !filters.instances.includes(instanceLabel(field(project, ['Instance_ratachee', 'Instance', 'Instances'])))) return false;
      return !filters.search || matchesSearch(project, filters.search);
    };
    return getProjects().filter(project => passes(project) || (guest && String(project.id) === guest.id && ProjectFocus.admit()));
  }
  function options(fieldNames) {
    const isInstance = fieldNames.some(name => ['Instance_ratachee', 'Instance', 'Instances'].includes(name));
    return [...new Set(getProjects()
      .map(project => isInstance ? instanceLabel(field(project, fieldNames)) : programmeLabel(field(project, fieldNames)))
      .map(value => text(value).trim())
      .filter(value => value && normalized(value) !== '0')
    )].sort((a, b) => a.localeCompare(b, 'fr'));
  }
  // Les deux filtres à liste à cases (js/components/filter-combo.js : recherche dans la liste, clavier) ; seule la sélection
  // cochée est retenue (dataset.selectedValues, enregistrée par utilisateur), jamais le texte tapé.
  const COMBOS = {
    'admin-filter-programme': { fields: ['Programme', 'Programme_Axe_InnovationS'], placeholder: 'Tous les programmes', summaryLabel: 'programmes sélectionnés' },
    'admin-filter-instance': { fields: ['Instance_ratachee', 'Instance', 'Instances'], placeholder: 'Toutes les instances', summaryLabel: 'instances sélectionnées' }
  };
  const combos = {};
  function setupMultiCombo(id) {
    const config = COMBOS[id];
    if (!config || combos[id]) return;
    combos[id] = FilterCombo.attach({
      id, placeholder: config.placeholder, summaryLabel: config.summaryLabel, eager: true,
      options: () => options(config.fields),
      getSelected: () => multiComboValues(id),
      setSelected: next => {
        document.getElementById(id).dataset.selectedValues = encodeColumnList(next);
        render();
        saveAdministratifUserPreferences();
      }
    });
  }
  function renderFilters() {
    Object.keys(COMBOS).forEach(setupMultiCombo); // idempotent : branche les champs au premier appel
    Object.values(combos).forEach(combo => combo.sync());
  }

  async function writeActions(actions) {
    const api = window.CoreGrist?.gristInstance;
    if (!api) throw new Error('API Grist indisponible');
    await api.docApi.applyUserActions(actions);
  }
  const writeFields = (table, id, fields) => writeActions([['UpdateRecord', table, Number(id), fields]]);

  function setProjectField(projectId, fieldName, value) {
    const project = projectById(projectId);
    if (project) project[fieldName] = value;
  }

  async function advanceNotif(projectId, acronym) {
    const row = notifRowFor(projectId);
    if (!row) { CoreUtils.showToast(`Aucune fiche Notifications pour ${acronym}${window.CoreAccess ? ' : ' + window.CoreAccess.missingRowNote('Notifications') : ''}`, true); return; }
    const idx = NOTIF_STAGES.indexOf(text(row.notifications_Statut));
    if (idx === -1 || idx >= NOTIF_STAGES.length - 1) return;
    const nextValue = NOTIF_STAGES[idx + 1];
    // « Dernière action » du projet : dans le même appel Grist que le changement d'étape (atomique).
    const project = projectById(projectId);
    const stamp = project ? lastActionStamp(project) : {};
    try {
      await writeActions([['UpdateRecord', 'Notifications', Number(row.id), { notifications_Statut: nextValue }],
        ...(LAST_ACTION_FIELD in stamp ? [['UpdateRecord', 'Projets', Number(project.id), stamp]] : [])]);
      row.notifications_Statut = nextValue;
      if (LAST_ACTION_FIELD in stamp) Object.assign(project, stamp);
      CoreUtils.showToast(`${acronym} → ${stripOrdinal(nextValue)}`);
      render();
    } catch (err) { CoreUtils.toastFailure(err, 'Échec de l\'écriture', { what: `passage à l'étape suivante de la notification de ${acronym}` }); }
  }

  // Glisser-déposer d'une carte vers un autre volet Conventions (remplace le
  // bouton "Suivant →", demande d'Antoine du 29/09/2026) : permet aussi de
  // revenir en arrière ou de sauter des étapes.
  async function moveConv(projectId, targetIdx) {
    const project = projectById(projectId);
    if (!project || !(targetIdx >= 0 && targetIdx < CONV_PANELS.length)) return;
    const panelIdx = convPanelIndex(project);
    if (panelIdx === targetIdx) return;
    // « Convention en cours » se déduit des deux dates de transmission : on ne l'écrit pas, on l'explique.
    if (targetIdx === CONV_ACTIVE_INDEX || (targetIdx === CONV_SIGNED_INDEX && panelIdx === CONV_ACTIVE_INDEX)) {
      CoreUtils.showToast(targetIdx === CONV_ACTIVE_INDEX
        ? `« ${CONV_ACTIVE_LABEL} » se remplit toute seule : datez la transmission par e-mail et sur papier sur la carte de ${projectName(project)}.`
        : `Pour remettre ${projectName(project)} dans « ${stripOrdinal(CONV_STAGES[CONV_SIGNED_INDEX])} », effacez la date de transmission par e-mail ou sur papier.`);
      return;
    }
    if (convStageIndex(project) === targetIdx) return;
    const nextValue = CONV_STAGES[targetIdx];
    const fields = { Conventions_statut: nextValue, ...lastActionStamp(project, { Conventions_statut: nextValue }) };
    try {
      await writeFields('Projets', project.id, fields);
      Object.entries(fields).forEach(([name, value]) => setProjectField(project.id, name, value));
      CoreUtils.showToast(`${projectName(project)} → ${stripOrdinal(nextValue)}`);
      render();
    } catch (err) { CoreUtils.toastFailure(err, 'Échec de l\'écriture', { what: `changement d'étape de convention du projet ${projectName(project)}` }); }
  }

  async function saveProjectColumn(project, column, value, errorLabel) {
    if (text(readField(project, column)) === text(value)) return true;
    try {
      await writeProjectColumn(project, column, value);
      return true;
    } catch (err) {
      CoreUtils.toastFailure(err, `Échec de l'enregistrement ${errorLabel}`, { what: `${errorLabel} du projet ${projectName(project)}`, columns: [column] });
      return false;
    }
  }
  const saveNextStep = (project, value) => saveProjectColumn(project, NEXT_STEP_FIELD, value, 'du next step');
  // Enregistre une colonne Date (secondes epoch à minuit UTC). Renvoie null quand la
  // saisie est partielle et ignorée, true quand la valeur est enregistrée (ou déjà
  // là), false quand l'écriture a échoué. Le champ date déclenche "change" à chaque
  // frappe complète (0002, 0020, 0202… avant 2026) : seules les années plausibles
  // sont enregistrées.
  async function saveDateColumn(project, column, inputValue, errorLabel) {
    if (inputValue) {
      const year = Number(inputValue.split('-')[0]);
      if (!(year >= 1900 && year <= 2100)) return null;
    }
    const epoch = inputValue ? Math.floor(Date.parse(`${inputValue}T00:00:00Z`) / 1000) : null;
    if (inputValue && Number.isNaN(epoch)) return null;
    if ((CoreUtils.gristDateToInput(readField(project, column)) || '') === (inputValue || '')) return true;
    try {
      await writeProjectColumn(project, column, epoch);
      return true;
    } catch (err) {
      CoreUtils.toastFailure(err, `Échec de l'enregistrement ${errorLabel}`, { what: `${errorLabel} du projet ${projectName(project)}`, columns: [column] });
      return false;
    }
  }
  const frDate = iso => iso.split('-').reverse().join('/');
  const todayIso = () => {
    const now = nowFn();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  // Seule la cellule du lien est réécrite (jamais tout l'arbre) : un rendu complet
  // déclenché par le blur détacherait la cible du clic suivant, qui serait perdu.
  const findLinkCell = projectId => Array.from(document.querySelectorAll('#admin-col-conv [data-link-cell]')).find(cell => cell.dataset.linkCell === String(projectId));
  function refreshLinkCell(project, focus) {
    const cell = findLinkCell(project.id);
    if (!cell) return;
    cell.outerHTML = linkCell(project);
    const fresh = findLinkCell(project.id);
    if (!fresh || !focus) return;
    const target = fresh.querySelector(focus === 'input' ? '[data-link-input]' : '[data-edit-link]');
    if (target) { target.focus(); if (focus === 'input') target.select(); }
  }
  function openLinkEditor(project) {
    editingLinkId = String(project.id);
    refreshLinkCell(project, 'input');
  }
  function cancelLinkEditor(project, focus) {
    if (editingLinkId !== String(project.id)) return;
    editingLinkId = null;
    refreshLinkCell(project, focus);
  }
  // keyboard : validation par Entrée (on garde la saisie si le lien est invalide et on
  // rend le focus au bouton après validation) ; sinon sortie du champ à la souris.
  async function commitLink(project, raw, keyboard) {
    if (editingLinkId !== String(project.id)) return; // déjà validé ou annulé (Entrée/Échap puis blur)
    const parsed = normalizeLink(raw);
    if (parsed.error) {
      CoreUtils.showToast(parsed.error, true);
      if (keyboard) return;
      cancelLinkEditor(project);
      return;
    }
    editingLinkId = null;
    const saving = saveProjectColumn(project, LINK_FIELD, parsed.value, 'du lien');
    refreshLinkCell(project, keyboard ? 'edit' : null);
    if (!(await saving)) refreshLinkCell(project);
  }

  // ── Popover flottant : dates de transmission, choix des responsables du next step ──
  // Un seul à la fois, posé sur <body> en position fixe (les volets ont overflow:hidden
  // et rogneraient tout ce qui dépasse). render() reconstruit le DOM : le popover est
  // ré-ancré par sa clé (syncPopover) et fermé si son ancre a disparu.
  // `flush` : saisie au clavier en attente (date tapée mais pas encore validée), enregistrée
  // quand le popover se ferme autrement que par Échap.
  const popover = { el: null, key: null, anchor: null, flush: null };
  const closestFrom = (target, selector) => (target && target.closest) ? target.closest(selector) : null;
  const anchorFor = key => Array.from(document.querySelectorAll('[data-pop-anchor]')).find(el => el.dataset.popAnchor === key) || null;
  const POPOVER_MARGIN = 8, POPOVER_GAP = 6;
  // Placement pur (testable) : sous l'ancre, sinon au-dessus, sinon calé contre le bord bas
  // de la fenêtre — jamais rogné en bas (l'iframe Grist est basse) ; la liste défile.
  function placePopover(anchorRect, size, viewport) {
    const left = Math.max(POPOVER_MARGIN, Math.min(anchorRect.left, viewport.width - size.width - POPOVER_MARGIN));
    let top = anchorRect.bottom + POPOVER_GAP;
    if (top + size.height > viewport.height - POPOVER_MARGIN) {
      const above = anchorRect.top - size.height - POPOVER_GAP;
      top = above >= POPOVER_MARGIN ? above : viewport.height - size.height - POPOVER_MARGIN;
    }
    return { left, top: Math.max(POPOVER_MARGIN, top) };
  }
  function positionPopover() {
    if (!popover.el) return;
    // Une cellule réécrite (cocher une personne, enregistrer une date) remplace l'ancre :
    // on la retrouve par sa clé, sinon un défilement la lirait détachée (rectangle nul →
    // popover envoyé en haut à gauche).
    if (!popover.anchor || !popover.anchor.isConnected) {
      popover.anchor = anchorFor(popover.key);
      if (!popover.anchor) { closePopover(); return; }
    }
    popover.el.style.maxHeight = `${Math.max(120, window.innerHeight - 2 * POPOVER_MARGIN)}px`;
    const spot = placePopover(popover.anchor.getBoundingClientRect(), { width: popover.el.offsetWidth, height: popover.el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    popover.el.style.left = `${spot.left}px`;
    popover.el.style.top = `${spot.top}px`;
  }
  // `discard` : Échap abandonne la saisie en attente ; toute autre fermeture l'enregistre.
  function closePopover(restoreFocus, discard) {
    if (!popover.el) return;
    const { key, flush } = popover;
    popover.el.remove();
    popover.el = popover.key = popover.anchor = popover.flush = null;
    if (flush && !discard) flush();
    const anchor = restoreFocus ? anchorFor(key) : null;
    if (anchor) anchor.focus();
  }
  function syncPopover() {
    if (!popover.el) return;
    const anchor = anchorFor(popover.key);
    if (!anchor) { closePopover(); return; }
    popover.anchor = anchor;
    positionPopover();
  }
  // Rouvrir l'ancre du popover déjà ouvert le referme (même bouton = interrupteur).
  function openPopover(anchor, key, label, html, setup) {
    const wasOpen = popover.el && popover.key === key;
    closePopover();
    if (wasOpen) return;
    const el = document.createElement('div');
    el.className = 'admin-popover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', label);
    el.innerHTML = html;
    document.body.appendChild(el);
    Object.assign(popover, { el, key, anchor, flush: null });
    positionPopover(); // d'abord posé près de l'ancre : le focus() de setup ne fait pas défiler la page
    setup(el);
    positionPopover(); // puis recalé : la liste est remplie, la hauteur réelle est connue
  }

  // Les cellules sont réécrites une à une (jamais tout l'arbre) : un rendu complet
  // détacherait la cible du clic suivant, qui serait perdu (cf. refreshLinkCell).
  function replaceCell(attribute, project, html) {
    const cell = Array.from(document.querySelectorAll(`#admin-col-conv [${attribute}]`)).find(el => el.getAttribute(attribute) === String(project.id));
    if (cell) cell.outerHTML = html;
  }
  const refreshTransmitCell = project => replaceCell('data-transmit-cell', project, signedCell(project));
  const refreshTagsCell = project => replaceCell('data-tags-cell', project, tagsCell(project));
  const refreshStepsCell = project => replaceCell('data-steps-cell', project, stepsCell(project));

  const TRANSMIT_KINDS = {
    mail: { column: TRANSMISE_MAIL_FIELD, channel: 'par e-mail', icon: ICON_MAIL },
    paper: { column: TRANSMISE_PAPER_FIELD, channel: 'sur papier', icon: ICON_PAPER }
  };
  // Popover de date partagé : transmission au porteur (e-mail, papier) et sous-étapes de l'UB.
  // `spec` : { column, label (libellé du champ), aria, errorLabel, refresh(project), help? }.
  // Après une date de transmission : si la carte doit changer de volet (les deux dates posées → « Convention en
  // cours », une des deux effacée → retour), la page est reconstruite ; sinon seule la cellule de transmission l'est.
  function refreshAfterTransmit(project) {
    const card = Array.from(document.querySelectorAll('#admin-col-conv .admin-card')).find(el => el.dataset.projectId === String(project.id));
    const shownIn = card && card.closest('[data-drop-panel]');
    const from = shownIn ? Number(shownIn.dataset.dropPanel.split(':')[1]) : -1;
    const to = convPanelIndex(project);
    if (from === -1 || from === to) { refreshTransmitCell(project); return; }
    render();
    CoreUtils.showToast(`${projectName(project)} → ${stripOrdinal(CONV_PANELS[to])}`);
  }
  const transmitSpec = kind => {
    const { column, channel } = TRANSMIT_KINDS[kind];
    return { column, label: `Transmise ${channel} le`, aria: `Date de transmission ${channel}`, errorLabel: 'de la date de transmission', refresh: refreshAfterTransmit };
  };
  const stepSpec = step => ({
    column: step.column, label: step.label, aria: `Date : ${step.label}`, errorLabel: `de la date « ${step.label} »`, refresh: refreshStepsCell,
    help: true, visaMail: step.key === 'visa'
  });
  const STEP_BY_KIND = Object.fromEntries(UB_STEP_LIST.map(step => [`step-${step.key}`, step]));
  function openDatePopover(anchor, project, kind, spec) {
    const { column } = spec;
    const iso = CoreUtils.gristDateToInput(readField(project, column));
    const help = spec.help ? (window.HelpTooltip?.markup(homeRowFor(project, column).table, column) || '') : '';
    const html = `<div class="admin-pop-date"><span class="admin-field-label">${escape(spec.label)}${help}</span>` +
      DateInput.markup({ cls: 'admin-pop-date-input', iso, aria: spec.aria }) +
      `<div class="admin-pop-actions"><button type="button" class="admin-pop-btn" data-pop-today>Aujourd'hui</button>` +
      `${iso ? '<button type="button" class="admin-pop-btn is-danger" data-pop-clear>Effacer</button>' : ''}</div>` +
      `${spec.visaMail && window.VisaMail ? '<button type="button" class="admin-pop-link" data-pop-visa-settings>Mail de demande de visa : choisir le modèle…</button>' : ''}</div>`;
    openPopover(anchor, `${kind}:${project.id}`, spec.aria, html, el => {
      const input = el.querySelector('input');
      let pending = null;
      const save = async value => {
        pending = null;
        if (popover.el === el) popover.flush = null;
        const saved = await saveDateColumn(project, column, value, spec.errorLabel);
        if (saved === null) return false; // saisie partielle : on laisse finir de taper
        spec.refresh(project);
        return true;
      };
      // Ne referme que CE popover : une réponse tardive de Grist ne doit pas fermer celui
      // qu'on a ouvert entre-temps.
      const commit = async value => {
        if (await save(value) && popover.el === el) closePopover(true);
      };
      // Champ texte jj/mm/aaaa (DateInput) : « change » n'arrive qu'à la sortie du champ, à Entrée ou au choix dans le calendrier.
      // Une date complète tapée est mise de côté tout de suite (enregistrée à la fermeture du popover, même si le clic qui
      // le ferme part avant la sortie du champ) ; Entrée et un choix dans le calendrier l'enregistrent aussitôt.
      // Vider le champ à la main n'efface rien : seul « Effacer » supprime la date.
      input.addEventListener('input', () => {
        const value = DateInput.iso(input);
        pending = value || null;
        popover.flush = pending ? () => { if (pending) save(pending); } : null;
      });
      input.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const value = DateInput.iso(input);
        if (value) commit(value);
      });
      input.addEventListener('change', event => {
        const value = DateInput.iso(input);
        if (!value) return;
        if (event.detail && event.detail.picked) { commit(value); return; }
        pending = value;
        popover.flush = () => { if (pending) save(pending); };
      });
      el.querySelector('[data-pop-today]').addEventListener('click', () => commit(todayIso()));
      const clear = el.querySelector('[data-pop-clear]');
      if (clear) clear.addEventListener('click', () => commit(''));
      const visaSettings = el.querySelector('[data-pop-visa-settings]');
      if (visaSettings) visaSettings.addEventListener('click', () => {
        closePopover();
        const mailAnchor = anchorFor(`visa-mail:${project.id}`);
        if (mailAnchor) openVisaMailPopover(mailAnchor, project);
      });
      input.focus({ preventScroll: true });
    });
  }

  // ── Mail « Demande de visa » (js/pages/visa-mail.js) ──
  // Une enveloppe sur la ligne de la sous-étape « Visa » de l'UB ouvre un brouillon rempli (destinataires, objet, corps) dans
  // la messagerie, d'après un modèle e-mail de Publipostage+ (GFS n'est pas ouvert). Le modèle et la messagerie (Standard /
  // Zimbra) sont retenus par utilisateur (Preferences_Widget.Mail_visa_modele / Mail_visa_client). Sans modèle retenu, ou si le
  // brouillon appelle une vérification (variable sans valeur, lien trop long…), un popover le dit avant d'ouvrir quoi que ce soit.
  async function saveVisaMailPrefs(patch) {
    visaMailPrefs = { ...visaMailPrefs, ...patch };
    if (!prefsRowId || !window.CoreGrist?.gristInstance) return; // pas de ligne de préférences : valable pour la session seulement
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId,
        { Mail_visa_modele: visaMailPrefs.model, Mail_visa_client: visaMailPrefs.client }]]);
    } catch (err) {
      CoreUtils.toastFailure(err, 'Échec de l\'enregistrement du réglage du mail', { what: 'réglage du modèle de mail de demande de visa (vos préférences)' });
    }
  }
  const visaMailErrorText = err => err.code === 'models-table-missing'
    ? `Aucun modèle de mail : la table des modèles de Publipostage+ n'a pas pu être lue (${err.detail || err.message}).${window.CoreAccess ? ' ' + window.CoreAccess.explain(err.detail || err.message, { op: 'read', table: 'Publipostage_Templates' }).headline + '.' : ''}`
    : `Mail de demande de visa impossible (${err.message})`;
  let visaMailBusy = false;
  async function startVisaMail(anchor, project) {
    if (!window.VisaMail) return;
    // Même bouton = interrupteur, comme les autres ancres du popover.
    if (popover.el && popover.key === `visa-mail:${project.id}`) { closePopover(true); return; }
    closePopover();
    if (!visaMailPrefs.model) { openVisaMailPopover(anchor, project); return; }
    await runVisaMail(anchor, project, { stopOnIssues: true });
  }
  async function runVisaMail(anchor, project, { stopOnIssues }) {
    if (visaMailBusy) return;
    if (popover.el && popover.key === `visa-mail:${project.id}`) closePopover();
    visaMailBusy = true;
    const busyButton = anchorFor(`visa-mail:${project.id}`);
    if (busyButton) busyButton.classList.add('is-busy');
    try {
      const draft = await VisaMail.prepare({ project, modelName: visaMailPrefs.model, client: visaMailPrefs.client, now: nowFn });
      if (stopOnIssues && draft.issues.length) { openVisaMailPopover(anchorFor(`visa-mail:${project.id}`) || anchor, project, { draft }); return; }
      VisaMail.openLink(draft.url);
      CoreUtils.showToast(`Brouillon de demande de visa ouvert pour ${projectName(project)}`);
    } catch (err) {
      if (err.code === 'model-missing') openVisaMailPopover(anchorFor(`visa-mail:${project.id}`) || anchor, project, { missing: visaMailPrefs.model });
      else CoreUtils.showToast(visaMailErrorText(err), true);
    } finally {
      visaMailBusy = false;
      document.querySelectorAll('.admin-step-mail.is-busy').forEach(el => el.classList.remove('is-busy'));
    }
  }
  function openVisaMailPopover(anchor, project, { draft = null, missing = '' } = {}) {
    const notice = draft
      ? `<div class="admin-pop-notice" role="alert"><ul>${draft.issues.map(issue => `<li>${escape(VisaMail.issueText(issue))}</li>`).join('')}</ul><button type="button" class="admin-pop-btn" data-visa-project>Ouvrir le projet</button></div>`
      : (missing ? `<p class="admin-pop-notice" role="alert">Le modèle « ${escape(missing)} » n'existe plus parmi les modèles e-mail : choisissez-en un autre. <button type="button" class="admin-pop-btn" data-visa-pick>Choisir un modèle</button></p>` : '');
    const html = `<div class="admin-pop-visa"><span class="admin-field-label">Mail de demande de visa</span>${notice}` +
      `<label class="admin-pop-field"><span>Modèle e-mail (Publipostage+)</span>` +
      `<select class="admin-pop-select" data-visa-model aria-label="Modèle du mail de demande de visa" disabled title="Chargement des modèles"><option>Chargement des modèles…</option></select></label>` +
      `<label class="admin-pop-inline"><input type="checkbox" data-visa-zimbra${visaMailPrefs.client === 'zimbra' ? ' checked' : ''}> Ma messagerie est Zimbra</label>` +
      `<div class="admin-pop-actions"><button type="button" class="admin-pop-btn is-primary" data-visa-open disabled title="Choisir d'abord un modèle">${draft ? 'Ouvrir quand même' : 'Ouvrir le mail'}</button></div></div>`;
    openPopover(anchor, `visa-mail:${project.id}`, 'Mail de demande de visa', html, el => {
      const select = el.querySelector('[data-visa-model]');
      const open = el.querySelector('[data-visa-open]');
      const zimbra = el.querySelector('[data-visa-zimbra]');
      const sync = () => CoreUtils.greyOut(open, visaMailPrefs.model ? '' : 'Choisir d\'abord un modèle');
      const loadModels = () => VisaMail.listEmailModels().then(models => {
        if (popover.el !== el) return;
        const failed = el.querySelector('[data-visa-error]'); if (failed) failed.remove();
        const chosen = visaMailPrefs.model;
        select.innerHTML = `<option value="">— Choisir un modèle —</option>` +
          models.map(model => `<option value="${escape(model.name)}"${model.name === chosen ? ' selected' : ''}>${escape(model.name)}</option>`).join('');
        CoreUtils.greyOut(select, '');
        if (!models.length) select.options[0].textContent = 'Aucun modèle de type e-mail dans Publipostage+';
        // Beaucoup de modèles : champ de recherche (SearchSelect, variante champ ; 15/12/2026), le <select> reste la source de vérité ; le focus passe au champ.
        const searchField = window.SearchSelect ? window.SearchSelect.field(select, { placeholder: 'Choisir un modèle…' }) : null;
        if (searchField) searchField.input.focus({ preventScroll: true });
        sync();
      }, err => {
        if (popover.el !== el) return;
        if (window.SearchSelect) window.SearchSelect.destroy(select);
        select.innerHTML = '<option value="">Modèles illisibles</option>';
        const old = el.querySelector('[data-visa-error]'); if (old) old.remove();
        // Zéro impasse : l'erreur propose de relire la table des modèles (le bouton est DANS le message).
        el.querySelector('.admin-field-label').insertAdjacentHTML('afterend', `<p class="admin-pop-notice" role="alert" data-visa-error>${escape(visaMailErrorText(err))} <button type="button" class="admin-pop-btn" data-visa-retry>Réessayer</button></p>`);
      });
      loadModels();
      el.addEventListener('click', event => {
        // Zéro impasse : « points à compléter » → le projet s'ouvre pour les compléter (le mail s'ouvrira quand même par « Ouvrir quand même »).
        if (event.target.closest('[data-visa-project]')) { closePopover(false); if (window.ProjectModal && window.ProjectModal.open) window.ProjectModal.open(project); return; }
        if (event.target.closest('[data-visa-retry]')) { if (window.SearchSelect) window.SearchSelect.destroy(select); select.innerHTML = '<option>Chargement des modèles…</option>'; CoreUtils.greyOut(select, 'Chargement des modèles'); loadModels(); }
        else if (event.target.closest('[data-visa-pick]')) { if (!(window.SearchSelect && window.SearchSelect.focusIn(el))) select.focus({ preventScroll: true }); }
      });
      select.addEventListener('change', () => { saveVisaMailPrefs({ model: select.value }); sync(); });
      zimbra.addEventListener('change', () => saveVisaMailPrefs({ client: zimbra.checked ? 'zimbra' : '' }));
      open.addEventListener('click', () => runVisaMail(anchor, project, { stopOnIssues: false }));
      sync();
      select.focus({ preventScroll: true });
    });
  }

  // Annuaire : identité d'un responsable (initiales, teinte stable, nom complet).
  const hueFor = id => (Number(id) * 47) % 360;
  function initialsFor(id, label) {
    const row = rowById('Annuaire', id);
    if (!row) return '?'; // personne supprimée de l'Annuaire depuis le tag
    const first = text(row.Prenom).trim(), last = text(row.NOM).trim();
    if (first && last) return (first[0] + last[0]).toUpperCase();
    const parts = text(label).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }
  const personName = id => (rowById('Annuaire', id) && personLabel(id)) || (window.CoreAccess ? CoreAccess.unreadableLabel('Annuaire', id, 'Personne') : `Personne n° ${id} (absente de l'Annuaire)`);
  const personTip = id => rowById('Annuaire', id) || !window.CoreAccess ? '' : CoreAccess.unreadableReason('Annuaire', id);
  const taggedIds = project => referencedIds(readField(project, NEXT_STEP_RESP_FIELD));
  async function setResponsables(project, ids) {
    const saving = writeProjectColumn(project, NEXT_STEP_RESP_FIELD, ['L', ...ids]).then(() => true, err => {
      CoreUtils.toastFailure(err, 'Échec de l\'enregistrement des responsables', { what: `responsables de la prochaine étape du projet ${projectName(project)}`, columns: [NEXT_STEP_RESP_FIELD] });
      return false;
    });
    refreshTagsCell(project); // valeur locale déjà posée : affichage immédiat
    if (!(await saving)) refreshTagsCell(project); // écriture refusée : retour à l'état précédent
  }
  const MAX_POP_PEOPLE = 40;
  function peopleChoices(query, selected) {
    const wanted = normalized(query);
    const choices = tableRows('Annuaire')
      .map(row => ({ id: row.id, label: personLabel(row.id), email: text(row.Email) }))
      .filter(person => person.label && (!wanted || normalized(`${person.label} ${person.email}`).includes(wanted)));
    choices.sort((a, b) => {
      const aSel = selected.includes(a.id), bSel = selected.includes(b.id);
      return aSel === bSel ? a.label.localeCompare(b.label, 'fr') : (aSel ? -1 : 1);
    });
    return { shown: choices.slice(0, MAX_POP_PEOPLE), hidden: Math.max(0, choices.length - MAX_POP_PEOPLE) };
  }
  function openPeoplePopover(anchor, project) {
    const html = `<div class="admin-pop-people"><input type="search" class="admin-pop-search" placeholder="Chercher dans l'annuaire…" aria-label="Chercher une personne dans l'annuaire" autocomplete="off">` +
      `<div class="admin-pop-list" role="listbox" aria-multiselectable="true" aria-label="Responsables du next step"></div></div>`;
    openPopover(anchor, `people:${project.id}`, 'Responsables du next step', html, el => {
      const input = el.querySelector('input'), list = el.querySelector('.admin-pop-list');
      const paint = () => {
        const selected = taggedIds(project);
        const { shown, hidden } = peopleChoices(input.value, selected);
        list.innerHTML = (shown.length
          ? shown.map(person => {
            const isSelected = selected.includes(person.id);
            return `<button type="button" role="option" class="admin-pop-item${isSelected ? ' is-selected' : ''}" aria-selected="${isSelected}" data-toggle-person="${escape(person.id)}">` +
              `<span class="admin-avatar sm" style="--hue:${hueFor(person.id)}" aria-hidden="true">${escape(initialsFor(person.id, person.label))}</span>` +
              `<span class="admin-pop-name">${escape(person.label)}${person.email ? `<small>${escape(person.email)}</small>` : ''}</span>` +
              `<span class="admin-pop-check" aria-hidden="true">✓</span></button>`;
          }).join('')
          : '<p class="admin-pop-empty">Personne ne correspond.</p>') +
          (hidden ? `<p class="admin-pop-empty">${hidden} autres personnes : affine la recherche.</p>` : '') +
          // « + Créer une personne » : dernière entrée de la liste (composant commun PersonCreate), avec la recherche comme point de départ du nom.
          (window.PersonCreate ? window.PersonCreate.entryHtml({ query: input.value, cls: 'admin-pop-item pc-create' }) : '');
      };
      // Cocher / décocher ne ré-ordonne pas la liste (elle bougerait sous le curseur) :
      // seul l'état de la ligne change ; l'ordre est recalculé à la prochaine frappe.
      const syncStates = () => {
        const selected = taggedIds(project);
        list.querySelectorAll('[data-toggle-person]').forEach(btn => {
          const on = selected.some(id => String(id) === btn.dataset.togglePerson);
          btn.classList.toggle('is-selected', on);
          btn.setAttribute('aria-selected', String(on));
        });
      };
      list.addEventListener('click', async event => {
        const create = closestFrom(event.target, '[data-create-person]');
        if (create) {
          // La fiche se crée dans la modale de l'Annuaire, puis la personne est tagguée tout de suite (le popover se ferme : la modale prend le focus).
          window.PersonCreate.create({ query: create.dataset.createPerson, onCreated: person => setResponsables(project, [...taggedIds(project), person.id]) });
          return;
        }
        const btn = closestFrom(event.target, '[data-toggle-person]');
        if (!btn) return;
        const id = Number(btn.dataset.togglePerson);
        const current = taggedIds(project);
        const next = current.some(x => String(x) === String(id)) ? current.filter(x => String(x) !== String(id)) : [...current, id];
        const pending = setResponsables(project, next);
        syncStates();
        await pending;
        syncStates();
      });
      input.addEventListener('input', () => { paint(); positionPopover(); });
      CoreUtils.wireRefListKeyNav(input, list);
      paint();
      input.focus({ preventScroll: true });
    });
  }

  // Un clic sur un segment de la barre de signature change ce statut ET déplace la carte dans
  // le volet qu'impliquent les statuts (écriture unique, demande du 03/11/2026). Seul
  // le CHANGEMENT d'étape implicite déplace la carte : avancer vers une étape plus
  // lointaine ne fait jamais reculer une carte rangée plus loin à la main (glisser-
  // déposer), et inversement pour un recul — les statuts jamais renseignés ne ramènent
  // donc pas toute la liste à « rédaction ».
  async function clickPartnerSegment(project, fieldName, segment) {
    const partners = partnersFor(project);
    const current = partners.find(p => p.field === fieldName);
    if (!current || !(segment >= 1 && segment < PARTNER_STATUSES.length)) return;
    const nextIdx = statusAfterSegmentClick(current.statusIndex, segment);
    const before = stageFromStatuses(partners.map(p => p.statusIndex));
    const after = stageFromStatuses(partners.map(p => p.field === fieldName ? nextIdx : p.statusIndex));
    const stored = convStageIndex(project);
    let target = stored;
    if (stored !== -1 && after > before) target = Math.max(stored, after);
    else if (stored !== -1 && after < before) target = Math.min(stored, after);
    const fields = { [fieldName]: PARTNER_STATUSES[nextIdx] };
    if (target !== stored) fields.Conventions_statut = CONV_STAGES[target];
    Object.assign(fields, lastActionStamp(project, fields));
    // Valeurs locales posées tout de suite (écriture optimiste) : un second clic sur une
    // autre pastille avant la réponse de Grist part des statuts à jour — sinon la
    // transition « tous signés » passerait inaperçue et la carte resterait mal rangée.
    const writing = optimisticWrite('Projets', project, fields);
    render();
    try {
      await writing;
      if (target !== stored) CoreUtils.showToast(`${projectName(project)} → ${stripOrdinal(CONV_STAGES[target])}`);
    } catch (err) {
      CoreUtils.toastFailure(err, 'Échec de l\'écriture', { what: `changement du statut de convention du projet ${projectName(project)}` });
      render();
    }
  }

  // Renvoie true quand la valeur est enregistrée : l'appelant s'en sert pour repartir de la valeur
  // enregistrée (voir wireTextareaSave).
  // Le même commentaire s'édite sur les cartes Notifications et Conventions : dans les deux cas la
  // « Dernière action » du projet est datée. Écriture optimiste : la valeur locale de la date est posée avant l'envoi, donc un clic aussitôt
  // après sur le champ voisin (« Dernière action ») part de la date à jour, et sa saisie manuelle,
  // écrite après, l'emporte.
  async function saveComment(projectId, value) {
    const project = projectById(projectId);
    try {
      if (!project) throw new Error('projet introuvable');
      const fields = { comentaire_general_Suivi_projet: value };
      Object.assign(fields, lastActionStamp(project, fields));
      const writing = optimisticWrite('Projets', project, fields);
      syncLastActionInput(project);
      try { await writing; } catch (err) { syncLastActionInput(project); throw err; }
      return true;
    } catch (err) {
      CoreUtils.toastFailure(err, 'Échec de l\'enregistrement du commentaire', { what: `commentaire du projet ${project ? projectName(project) : projectId}`, columns: ['comentaire_general_Suivi_projet'] });
      return false;
    }
  }

  // Enregistre un champ texte libre à la sortie du champ, seulement s'il a changé depuis son dernier
  // état enregistré. Le rendu n'est pas refait après l'écriture (une reconstruction ferait perdre
  // la saisie en cours) : `defaultValue` doit donc suivre la valeur enregistrée. Sinon, revenir à la
  // valeur affichée au rendu (A → B enregistré, puis B → A) passerait pour « inchangé » et le B
  // resterait dans Grist. Non modifié : rien à écrire non plus (évite de réécrire une valeur que le
  // navigateur normalise à l'affichage, ex. CRLF ou saut de ligne initial).
  function wireTextareaSave(textarea, save) {
    textarea.addEventListener('blur', async () => {
      if (textarea.value === textarea.defaultValue) return;
      const value = textarea.value;
      if (await save(value)) textarea.defaultValue = value;
    });
  }

  // Un signataire : son nom, puis la barre de signature en 3 segments étiquetés (Relu / Signature / Signé).
  // Les segments remplis prennent tous la couleur de l'étape atteinte (data-level), comme l'ancienne barre.
  function partnerPill(project, partner) {
    const level = partner.statusIndex;
    const label = PARTNER_STATUSES[level];
    const segments = PARTNER_SEGMENTS.map((segment, i) => {
      const number = i + 1, on = level >= number;
      const action = on ? `retirer « ${segment.title} »${number < PARTNER_SEGMENTS.length ? ' et les étapes suivantes' : ''}` : `passer à « ${segment.title} »`;
      return `<button type="button" class="admin-partner-seg${on ? ' is-on' : ''}" data-partner-seg="${escape(project.id)}:${escape(partner.field)}:${number}" aria-pressed="${on}" title="${escape(`${partner.label} — ${action}`)}" aria-label="${escape(`${partner.label} — ${segment.title}, ${on ? 'fait' : 'pas encore'} : cliquer pour ${action}`)}">${escape(segment.label)}</button>`;
    }).join('');
    return `<div class="admin-partner-pill" role="group" title="${escape(partner.label)} — ${escape(label)}" aria-label="${escape(partner.label)} — statut de signature : ${escape(label)}">` +
      `<span class="admin-partner-top"><span class="admin-partner-name">${escape(partner.label)}</span></span>` +
      `<span class="admin-partner-segs" data-level="${level}">${segments}</span>` +
      `</div>`;
  }

  // Sous-étapes de l'UB : une petite pastille par sous-étape sous son statut (grise et
  // pointillée sans date, bleue avec la date « jj/mm » une fois faite) ; un clic ouvre la date.
  function ubStepsFor(project) {
    const ub = partnersFor(project).find(partner => partner.field === UB_STATUS_FIELD);
    return ub ? UB_STEPS[ub.statusIndex] || null : null;
  }
  const visaMailButton = project => {
    const label = `Préparer le mail de demande de visa pour ${text(project.Acronyme) ? projectName(project) : 'ce projet'}`;
    return `<button type="button" class="admin-step-mail" data-pop-anchor="visa-mail:${escape(project.id)}" aria-haspopup="dialog" title="Préparer le mail de demande de visa" aria-label="${escape(label)}">${STEP_MAIL_ICON}</button>`;
  };
  function stepsCell(project) {
    const phase = ubStepsFor(project);
    if (!phase) return '';
    const id = escape(project.id);
    return `<div class="admin-steps" data-steps-cell="${id}" role="group" aria-label="Sous-étapes de l'UB : ${escape(phase.phase.toLowerCase())}">` +
      phase.steps.map(step => {
        const iso = CoreUtils.gristDateToInput(readField(project, step.column));
        const state = iso ? `${step.label} le ${frDate(iso)}` : `${step.label} : pas encore fait`;
        const pill = `<button type="button" class="admin-step${iso ? ' is-set' : ''}" data-pop-anchor="step-${step.key}:${id}" aria-haspopup="dialog" title="${escape(state)}" aria-label="${escape(`UB — ${state} — cliquer pour modifier`)}">` +
          `${STEP_ICONS[step.key]}<span class="admin-step-label">${escape(step.short)}</span>${iso ? `<span class="admin-step-date">${escape(frDate(iso).slice(0, 5))}</span>` : ''}</button>`;
        // Le mail de demande de visa : une enveloppe sur la même ligne que la pastille « Visa », pas de ligne en plus.
        return step.key === 'visa' && window.VisaMail ? `<div class="admin-step-row">${pill}${visaMailButton(project)}</div>` : pill;
      }).join('') + '</div>';
  }
  const partnerCell = (project, partner) =>
    `<div class="admin-partner-col">${partnerPill(project, partner)}${partner.field === UB_STATUS_FIELD ? stepsCell(project) : ''}</div>`;

  function commentBlock(project) {
    return `<label class="admin-comment"><span class="visually-hidden">Commentaire libre</span>` +
      `<textarea data-comment-project="${escape(project.id)}" rows="${viewMode === 'rows' ? 2 : 3}" placeholder="Commentaire libre…">${escape(project.comentaire_general_Suivi_projet)}</textarea></label>`;
  }

  // Bouton "Rédiger" : ouvre la page Rédaction (publipostage+ imbriqué). Le clic est géré par js/pages/page-redaction.js, par délégation.
  const redactButton = project => `<button type="button" class="admin-advance-btn admin-redact-btn" data-redact-notif="${escape(project.id)}" title="Rédiger la notification" aria-label="Rédiger la notification"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.83 2.83 0 1 1 4 4L7 21l-4 1 1-4z"></path></svg>Rédiger</button>`;

  function notifCard(project) {
    const idx = notifStageIndex(project.id);
    const isLast = idx === NOTIF_STAGES.length - 1;
    const holderValue = field(project, ['Porteur_1', 'Porteur', 'porteur_1']);
    const programmeValue = field(project, ['Programme', 'Programme_Axe_InnovationS']);
    const holder = personLabel(holderValue) || 'Porteur non renseigné';
    const programme = programmeLabel(programmeValue);
    const tip = tips => tips.length ? ` title="${escape(tips.join('\n'))}"` : '';
    const holderTip = tip(refTips(holderValue, 'Annuaire', 'Personne'));
    const programmeTip = tip((programme ? [programme] : []).concat(refTips(programmeValue, 'Programmes', 'Programme'))); // le nom entier au survol : la pastille le coupe quand il est long
    const cto = ctoRef(project);
    return `<div class="admin-card" data-project-id="${escape(project.id)}">` +
      `<button type="button" class="admin-card-identity" data-open-project="${escape(project.id)}">` +
      `<span class="project-acronym">${escape(CoreUtils.trimmed(project.Acronyme) || 'Sans acronyme')}${typeTag(project)}</span>` +
      `<span class="admin-card-caption"${holderTip}>${escape(holder)}</span></button>` +
      `<div class="admin-card-badges">${startDateChip(project, 'notif', isLast)}${programme ? `<span class="programme-badge"${programmeTip}>${escape(programme)}</span>` : ''}` +
      `${cto ? `<span class="admin-cto-badge">${escape(cto)}</span>` : ''}</div>` +
      `<div class="admin-notes-line admin-notif-line">${commentBlock(project)}${lastActionBlock(project)}</div>` + redactButton(project) +
      (isLast
        ? '<span class="admin-done-badge">Archivée</span>'
        : `<button type="button" class="admin-advance-btn" data-advance-notif="${escape(project.id)}" data-acronym="${escape(projectName(project))}" title="Étape suivante" aria-label="Étape suivante">Suivant →</button>`) +
      `</div>`;
  }

  function nextStepBlock(project, headed) {
    const help = headed ? '' : window.HelpTooltip?.markup(homeRowFor(project, NEXT_STEP_FIELD).table, NEXT_STEP_FIELD) || '';
    return `<label class="admin-comment admin-nextstep">${headed ? '<span class="visually-hidden">Next step</span>' : `<span class="admin-field-label">Next step${help}</span>`}` +
      `<textarea data-nextstep-project="${escape(project.id)}" rows="${viewMode === 'rows' ? 1 : 2}" placeholder="Prochaine étape à suivre…">${escape(readField(project, NEXT_STEP_FIELD))}</textarea></label>`;
  }

  function linkCell(project) {
    const id = escape(project.id);
    const stored = text(readField(project, LINK_FIELD));
    if (editingLinkId === String(project.id)) {
      return `<div class="admin-link-cell" data-link-cell="${id}"><input type="url" class="admin-link-input" data-link-input="${id}" value="${escape(stored)}" placeholder="https://…" aria-label="Lien de la convention"></div>`;
    }
    const href = safeLink(stored);
    const editLabel = href ? 'Modifier le lien de la convention' : 'Ajouter le lien de la convention';
    return `<div class="admin-link-cell" data-link-cell="${id}">` +
      (href ? `<a class="admin-icon-btn" href="${escape(href)}" target="_blank" rel="noopener noreferrer" title="Ouvrir la convention" aria-label="Ouvrir la convention">${ICON_EXTERNAL}</a>` : '') +
      `<button type="button" class="admin-icon-btn${href ? '' : ' is-empty'}" data-edit-link="${id}" title="${editLabel}" aria-label="${editLabel}">${href ? ICON_LINK_EDIT : ICON_LINK_ADD}</button></div>`;
  }

  // ── Convention en PDF : pièce jointe (colonne Attachments) ──────────────────────────────
  // À partir de « en signature », la cellule du lien devient la pièce jointe : le nom du PDF
  // (clic = affichage dans un nouvel onglet), une icône de téléchargement, une croix au survol
  // pour le retirer de la cellule, et un trombone pour en téléverser un autre. Même emplacement
  // que le lien, donc aucune hauteur en plus. Un lien saisi avant le passage en signature reste
  // accessible (icône d'ouverture) : rien n'est caché.
  const uploading = new Set(); // projets dont un envoi est en cours (un seul à la fois par projet)
  // Sélecteur de fichier unique pour toute la page, posé sur <body> : les cellules sont réécrites à
  // chaque rendu, un champ posé dans l'une d'elles perdrait son événement « change » si elle l'était
  // pendant que la boîte de dialogue du système est ouverte.
  let fileInputEl = null;
  let pendingUploadId = null;
  const FILES_SHOWN_IN_ROWS = 1;
  let viewerPreloadTimer = null;
  const usesFile = project => convStageIndex(project) >= FILE_FROM_STAGE;
  const filesOf = project => CoreAttachments.ids(readField(project, FILE_FIELD));
  const fileLocation = project => ({ tableId: homeRowFor(project, FILE_FIELD).table, colId: FILE_FIELD, rowId: project.id });
  const fileLabel = fileId => CoreAttachments.nameOf(fileId) || `Pièce jointe #${fileId}`;
  const isPdf = file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');

  function fileCell(project) {
    const id = escape(project.id);
    const files = filesOf(project);
    const busy = uploading.has(String(project.id));
    const legacy = safeLink(readField(project, LINK_FIELD));
    const rows = viewMode === 'rows'; // vue lignes : colonne de largeur fixe → un PDF visible, les autres derrière « +N »
    const help = rows ? '' : window.HelpTooltip?.markup(homeRowFor(project, FILE_FIELD).table, FILE_FIELD) || '';
    const shown = rows ? files.slice(0, FILES_SHOWN_IN_ROWS) : files;
    const items = shown.map(fileId => {
      const key = `${id}:${fileId}`;
      const name = escape(fileLabel(fileId));
      return `<span class="admin-file">` +
        `<button type="button" class="admin-file-name" data-open-file="${key}" title="Afficher la convention (${name})" aria-label="Afficher ${name}">${ICON_PDF}<span>${name}</span></button>` +
        `<button type="button" class="admin-icon-btn" data-download-file="${key}" title="Télécharger la convention" aria-label="Télécharger ${name}">${ICON_DOWNLOAD}</button>` +
        `<button type="button" class="admin-file-x" data-detach-file="${key}" title="Retirer de la cellule" aria-label="Retirer ${name}">×</button></span>`;
    }).join('');
    const addLabel = files.length ? 'Ajouter un autre PDF' : 'Joindre la convention (PDF)';
    const hidden = files.length - shown.length;
    const more = hidden > 0
      ? `<button type="button" class="admin-more" data-pop-anchor="files:${id}" aria-haspopup="dialog" title="${hidden === 1 ? '1 autre pièce jointe' : `${hidden} autres pièces jointes`}" aria-label="${hidden === 1 ? '1 autre pièce jointe' : `${hidden} autres pièces jointes`} : afficher la liste">+${hidden}</button>`
      : '';
    return `<div class="admin-file-cell" data-file-cell="${id}">` +
      (legacy ? `<a class="admin-icon-btn" href="${escape(legacy)}" target="_blank" rel="noopener noreferrer" title="Ouvrir le lien saisi avant la signature" aria-label="Ouvrir le lien de la convention">${ICON_EXTERNAL}</a>` : '') +
      items + more +
      (busy
        ? '<span class="admin-file-busy" role="status">Envoi…</span>'
        : `<button type="button" class="admin-icon-btn${files.length ? '' : ' is-empty'}" data-upload-file="${id}" title="${addLabel}" aria-label="${addLabel}">${ICON_ATTACH}</button>`) +
      help + `</div>`;
  }
  // Étape de la convention → cellule du lien (avant la signature) ou de la pièce jointe (après).
  const conventionDocCell = project => usesFile(project) ? fileCell(project) : linkCell(project);

  const findFileCell = projectId => Array.from(document.querySelectorAll('#admin-col-conv [data-file-cell]')).find(cell => cell.dataset.fileCell === String(projectId));
  // Seule la cellule est réécrite (jamais tout l'arbre), comme pour le lien ; `focus` rend le focus au
  // trombone quand l'action venait du clavier et que le bouton cliqué a disparu avec l'ancien rendu.
  function refreshFileCell(project, focus) {
    const cell = findFileCell(project.id);
    if (!cell) return;
    cell.outerHTML = fileCell(project);
    if (!focus) return;
    const target = findFileCell(project.id)?.querySelector('[data-upload-file]');
    if (target) target.focus();
  }
  // Noms de fichier inconnus (première ouverture, pièce jointe ajoutée dans Grist) : une lecture de
  // _grist_Attachments pour tous, puis seules les cellules concernées sont réécrites. Rien n'est lu
  // quand aucune carte n'a de fichier ou que tous les noms sont déjà connus.
  function hydrateFileNames(projects) {
    const wanted = projects.flatMap(filesOf);
    if (!wanted.length) return;
    // Un PDF peut être ouvert : on prépare la visionneuse au repos (une seule fois), pour que le premier clic soit aussi
    // rapide que les suivants.
    if (!viewerPreloadTimer && window.PdfViewer) viewerPreloadTimer = setTimeout(() => window.PdfViewer.preload(), 1500);
    CoreAttachments.ensureNames(wanted).then(loaded => {
      if (loaded) projects.forEach(project => refreshFileCell(project));
    }).catch(() => { /* noms illisibles : « Pièce jointe #n » reste affiché */ });
  }

  function ensureFileInput() {
    if (fileInputEl && fileInputEl.isConnected) return fileInputEl;
    fileInputEl = document.createElement('input');
    fileInputEl.type = 'file';
    fileInputEl.accept = '.pdf,application/pdf';
    fileInputEl.hidden = true;
    fileInputEl.setAttribute('data-admin-file-input', '');
    fileInputEl.addEventListener('change', () => {
      const file = fileInputEl.files && fileInputEl.files[0];
      const project = pendingUploadId != null ? projectById(pendingUploadId) : null;
      pendingUploadId = null;
      fileInputEl.value = ''; // permet de rechoisir le même fichier ensuite
      if (file && project) uploadConventionFile(project, file);
    });
    document.body.appendChild(fileInputEl);
    return fileInputEl;
  }
  function pickConventionFile(project) {
    if (uploading.has(String(project.id))) return;
    pendingUploadId = String(project.id);
    ensureFileInput().click();
  }

  // Envoie le PDF dans le document, PUIS l'ajoute à la cellule (liste lue après l'envoi : un autre
  // ajout survenu entre-temps n'est pas écrasé). Si l'écriture de la cellule échoue, le fichier
  // envoyé reste dans le document sans être rattaché à rien (Grist le purge à l'occasion).
  async function uploadConventionFile(project, file) {
    if (!isPdf(file)) { CoreUtils.showToast('Seuls les fichiers PDF sont acceptés', true); return; }
    const key = String(project.id);
    if (uploading.has(key)) return;
    uploading.add(key);
    refreshFileCell(project);
    let added = false;
    try {
      const created = await CoreAttachments.upload(file);
      CoreAttachments.rememberName(created[0], file.name);
      await writeProjectColumn(project, FILE_FIELD, CoreAttachments.encode([...filesOf(project), ...created]));
      added = true;
    } catch (err) {
      CoreUtils.toastFailure(err, 'Échec de l\'envoi de la convention', { what: `ajout de la convention PDF au projet ${projectName(project)}`, columns: [FILE_FIELD] });
    }
    uploading.delete(key);
    refreshFileCell(project, 'upload');
    if (added) CoreUtils.showToast(`Convention « ${file.name} » ajoutée`);
  }

  // Retire le fichier de la cellule, pas du document : il reste dans les pièces jointes de Grist
  // (supprimable à la main), donc rien d'irrécupérable.
  async function detachConventionFile(project, fileId) {
    const name = fileLabel(fileId);
    const saving = writeProjectColumn(project, FILE_FIELD, CoreAttachments.encode(filesOf(project).filter(id => id !== fileId))).then(() => true, err => {
      CoreUtils.toastFailure(err, 'Échec du retrait de la convention', { what: `retrait de la convention PDF du projet ${projectName(project)}`, columns: [FILE_FIELD] });
      return false;
    });
    refreshFileCell(project, 'upload'); // valeur locale déjà posée : affichage immédiat
    if (await saving) CoreUtils.showToast(`« ${name} » retiré de la cellule (le fichier reste dans le document)`);
    else refreshFileCell(project); // écriture refusée : retour à l'état précédent
  }

  // Affiche le PDF dans la visionneuse du widget (pas de nouvel onglet : le navigateur, ou une règle du poste,
  // téléchargerait le fichier au lieu de l'afficher). Le fichier est lu avec le jeton ; « Télécharger » reste dans
  // la visionneuse. Sans visionneuse (fichier non chargé), repli sur le téléchargement.
  function viewConventionFile(project, fileId, opener) {
    const cell = fileLocation(project);
    const download = () => CoreAttachments.open(fileId, cell);
    if (!window.PdfViewer) { download(); return; }
    window.PdfViewer.open({ title: fileLabel(fileId), load: () => CoreAttachments.fetchBytes(fileId, cell), onDownload: download, opener });
  }

  // Clic sur une action de la cellule PDF (ouvrir, télécharger, retirer, joindre).
  function onFileAction(button) {
    const data = button.dataset;
    if (data.uploadFile !== undefined) {
      const project = projectById(data.uploadFile);
      if (project) pickConventionFile(project);
      return;
    }
    const [projectId, rawFileId] = String(data.openFile ?? data.downloadFile ?? data.detachFile).split(':');
    const project = projectById(projectId);
    const fileId = Number(rawFileId);
    if (!project || !filesOf(project).includes(fileId)) return;
    if (data.detachFile !== undefined) detachConventionFile(project, fileId);
    else if (data.openFile !== undefined) viewConventionFile(project, fileId, button); // afficher : visionneuse du widget
    else CoreAttachments.open(fileId, fileLocation(project)); // télécharger : fichier enregistré sous son vrai nom
  }

  // « +N » des pièces jointes (vue lignes) : liste de TOUTES les pièces de la cellule, avec afficher / télécharger / retirer.
  function openFilesPopover(anchor, project) {
    const rows = filesOf(project).map(fileId => {
      const key = `${escape(project.id)}:${fileId}`;
      const name = escape(fileLabel(fileId));
      return `<div class="admin-pop-file">` +
        `<button type="button" class="admin-pop-file-name" data-open-file="${key}" title="Afficher la convention (${name})" aria-label="Afficher ${name}">${ICON_PDF}<span>${name}</span></button>` +
        `<button type="button" class="admin-icon-btn" data-download-file="${key}" title="Télécharger la convention" aria-label="Télécharger ${name}">${ICON_DOWNLOAD}</button>` +
        `<button type="button" class="admin-icon-btn admin-pop-file-x" data-detach-file="${key}" title="Retirer de la cellule" aria-label="Retirer ${name}">×</button></div>`;
    }).join('');
    const html = `<div class="admin-pop-files">${rows || '<p class="admin-pop-empty">Aucune pièce jointe.</p>'}</div>`;
    openPopover(anchor, `files:${project.id}`, 'Pièces jointes de la convention', html, el => {
      el.addEventListener('click', event => {
        const btn = closestFrom(event.target, '[data-open-file], [data-download-file], [data-detach-file]');
        if (!btn) return;
        if (btn.dataset.detachFile !== undefined) closePopover(); // la cellule est réécrite : la liste ne serait plus à jour
        onFileAction(btn);
      });
    });
  }

  // Responsables du next step : pastilles d'initiales (nom complet en infobulle), une croix
  // au survol pour retirer, et un bouton pour en ajouter depuis l'Annuaire. Au-delà de 3,
  // les suivants se replient en « +N » (même popover) pour ne pas allonger la ligne. En vue
  // lignes la colonne est de largeur fixe (4 boutons au plus : 3 pastilles + « ajouter », ou
  // 2 pastilles + « +N » + « ajouter ») ; en vue cartes, 3 pastilles puis « +N ».
  const TAGS_MAX_PLAIN = 3;
  const visibleTagCount = total => total <= TAGS_MAX_PLAIN ? total : (viewMode === 'rows' ? 2 : TAGS_MAX_PLAIN);
  function tagsCell(project) {
    const id = escape(project.id);
    const ids = taggedIds(project);
    const shown = ids.slice(0, visibleTagCount(ids.length));
    const rest = ids.slice(shown.length);
    const tags = shown.map(pid => {
      const name = personName(pid);
      return `<span class="admin-tag" data-person="${escape(pid)}" title="${escape(personTip(pid) ? name + ' — ' + personTip(pid) : name)}">` +
        `<span class="admin-avatar" style="--hue:${hueFor(pid)}" aria-hidden="true">${escape(initialsFor(pid, name))}</span>` +
        `<span class="visually-hidden">${escape(name)}</span>` +
        `<button type="button" class="admin-tag-x" data-untag="${id}:${escape(pid)}" aria-label="Retirer ${escape(name)}">×</button></span>`;
    }).join('');
    const more = rest.length
      ? `<button type="button" class="admin-avatar admin-avatar-more" data-pop-anchor="people:${id}" title="${escape(rest.map(personName).join(', '))}" aria-label="${rest.length} autres responsables, modifier la liste">+${rest.length}</button>`
      : '';
    const label = ids.length ? 'Modifier les responsables du next step' : 'Désigner qui doit faire le next step';
    const add = `<button type="button" class="admin-avatar admin-avatar-add" data-pop-anchor="people:${id}" title="${label}" aria-label="${label}" aria-haspopup="dialog">${ICON_USER_PLUS}</button>`;
    return `<div class="admin-tags" data-tags-cell="${id}">${tags}${more}${add}</div>`;
  }

  // `headed` : le libellé (et sa bulle ?) est écrit une seule fois dans le bandeau du volet (vue lignes des
  // Conventions) ; la carte ne le garde que pour les lecteurs d'écran.
  function lastActionBlock(project, headed) {
    const help = headed ? '' : window.HelpTooltip?.markup(homeRowFor(project, LAST_ACTION_FIELD).table, LAST_ACTION_FIELD) || '';
    return `<label class="admin-lastaction">${headed ? '<span class="visually-hidden">Dernière action</span>' : `<span class="admin-field-label">Dernière action${help}</span>`}` +
      DateInput.markup({ iso: CoreUtils.gristDateToInput(readField(project, LAST_ACTION_FIELD)), aria: 'Dernière action', attrs: `data-lastaction-project="${escape(project.id)}" title="Mise à jour automatiquement à chaque modification de cette carte ; modifiable à la main"` }) + `</label>`;
  }

  // Une icône par canal : grise tant qu'aucune date n'est saisie, bleue + date une fois fait.
  function transmitButton(project, kind) {
    const { column, channel, icon } = TRANSMIT_KINDS[kind];
    const iso = CoreUtils.gristDateToInput(readField(project, column));
    const state = iso ? `Transmise ${channel} le ${frDate(iso)}` : `Pas encore transmise ${channel}`;
    return `<button type="button" class="admin-transmit-btn${iso ? ' is-set' : ''}" data-pop-anchor="${kind}:${escape(project.id)}" aria-haspopup="dialog" title="${escape(state)}" aria-label="${escape(`${state} — cliquer pour modifier`)}">` +
      `${icon}${iso ? `<span class="admin-transmit-date">${escape(frDate(iso))}</span>` : ''}</button>`;
  }

  // Dernière étape uniquement : badge + « Transmise au porteur le » suivi des icônes e-mail et papier.
  function signedCell(project) {
    const rows = viewMode === 'rows'; // vue lignes : colonne de largeur fixe, le libellé reste pour les lecteurs d'écran + infobulle
    const help = rows ? '' : window.HelpTooltip?.markup(homeRowFor(project, TRANSMISE_MAIL_FIELD).table, TRANSMISE_MAIL_FIELD) || '';
    return `<div class="admin-signed-cell" data-transmit-cell="${escape(project.id)}"><span class="admin-done-badge">Signée</span>` +
      `<span class="admin-transmit"${rows ? ' title="Transmise au porteur le"' : ''}>${rows ? '<span class="visually-hidden">Transmise au porteur le</span>' : `<span class="admin-field-label">Transmise au porteur le${help}</span>`}` +
      `${transmitButton(project, 'mail')}${transmitButton(project, 'paper')}</span></div>`;
  }

  function convCard(project) {
    const isLast = convStageIndex(project) === CONV_SIGNED_INDEX; // « signée » ET « en cours » : la cellule de transmission reste visible
    const partners = partnersFor(project);
    const headed = viewMode === 'rows'; // les libellés « Next step » / « Dernière action » sont dans le bandeau du volet
    return `<div class="admin-card admin-card-conv" data-project-id="${escape(project.id)}">` +
      `<span class="admin-drag-handle" draggable="true" data-drag-project="${escape(project.id)}" title="Glisser vers une autre étape">${ICON_GRIP}</span>` +
      `<button type="button" class="admin-card-identity" data-open-project="${escape(project.id)}">` +
      `<span class="project-acronym">${escape(CoreUtils.projectName(project, 'Sans acronyme'))}${typeTag(project)}</span>${startDateChip(project, 'conv', isLast)}</button>` +
      `<div class="admin-partners">${partners.map(p => partnerCell(project, p)).join('')}</div>` +
      `<div class="admin-notes"><div class="admin-notes-line">${commentBlock(project)}${lastActionBlock(project, headed)}</div>` +
      `<div class="admin-notes-line admin-notes-next">${nextStepBlock(project, headed)}${tagsCell(project)}</div></div>` +
      conventionDocCell(project) +
      (isLast ? signedCell(project) : '') +
      `</div>`;
  }

  // Colonne Grist dont ce volet affiche une étape : même statut pour tous les
  // volets d'un même côté (notifications_Statut sur Notifications, Conventions_statut
  // sur Projets), donc une bulle d'aide unique par en-tête de volet.
  const STAGE_COLUMN = { notif: { table: 'Notifications', col: 'notifications_Statut' }, conv: { table: 'Projets', col: 'Conventions_statut' } };
  // En-têtes de colonnes du volet Conventions (vue lignes) : ces libellés, avec leur bulle ?, sont écrits une seule
  // fois ici et non plus dans chaque carte. Posés dans le bandeau existant, au-dessus des colonnes de la grille des
  // cartes (mêmes variables --cv-* dans css/administratif.css) : aucune hauteur en plus.
  function conventionColumnHeads(sample) {
    const helpOf = column => window.HelpTooltip?.markup(homeRowFor(sample, column).table, column) || '';
    return `<span class="admin-colhead admin-colhead-text">Commentaire · Next step${helpOf(NEXT_STEP_FIELD)}</span>` +
      `<span class="admin-colhead admin-colhead-last">Dernière action${helpOf(LAST_ACTION_FIELD)}</span>`;
  }
  function buildPanels(side, stages, projectsByStage, cardFn) {
    const stageHelp = window.HelpTooltip?.markup(STAGE_COLUMN[side].table, STAGE_COLUMN[side].col) || '';
    return stages.map((stageLabel, idx) => {
      const items = projectsByStage[idx] || [];
      const state = ensurePanelState(side, idx, items.length === 0);
      const key = panelKey(side, idx);
      // Le volet de la ligne qu'on vient voir est ouvert et visible, sans que ses réglages changent.
      const held = !!guest && guest.key === side && items.some(project => String(project.id) === guest.id);
      const collapsed = state.collapsed && !held, hidden = state.hidden && !held;
      const collapsedCls = collapsed ? ' is-collapsed' : '';
      const label = stripOrdinal(stageLabel);
      const heads = side === 'conv' && viewMode === 'rows' && items.length ? conventionColumnHeads(items[0]) : '';
      return { key, idx, label, collapsedCls, count: items.length, state, hidden,
        html: `<section class="admin-panel${collapsedCls}"${side === 'conv' ? ` data-drop-panel="${escape(key)}"` : ''} aria-labelledby="admin-panel-${escape(key)}">` +
          `<header class="admin-panel-header${heads ? ' has-colheads' : ''}"><h4 id="admin-panel-${escape(key)}">${escape(label)}${stageHelp}</h4>${heads}` +
          `<div class="admin-panel-tools"><span class="kanban-count">${items.length}</span><div class="kanban-column-actions">` +
          `<button type="button" class="kanban-icon-btn" data-toggle-panel="${escape(key)}" aria-expanded="${!collapsed}" aria-label="${collapsed ? 'Déplier' : 'Replier'} le volet ${escape(label)}">${ICON_CHEVRON}</button>` +
          `<button type="button" class="kanban-icon-btn" data-hide-panel="${escape(key)}" aria-label="Masquer le volet ${escape(label)}">${ICON_EYE_OFF}</button>` +
          `</div></div></header><div class="admin-panel-body mode-${viewMode}">${items.length ? items.map(cardFn).join('') : '<p class="kanban-empty">Aucun projet</p>'}</div></section>` };
    });
  }

  function render() {
    const notifRoot = document.getElementById('admin-col-notif');
    const convRoot = document.getElementById('admin-col-conv');
    if (!notifRoot || !convRoot) return;
    // Tables Grist pas encore chargées (premier rendu déclenché par le propre
    // DOMContentLoaded de ce module, avant que app.js n'ait appelé loadAllTables) :
    // ne rien construire, sinon chaque volet verrait 0 projet et démarrerait
    // replié par défaut à tort (cf. ensurePanelState). Le vrai rendu arrive via
    // window.renderAdministratif() une fois les données chargées.
    if (!window.CoreState || !CoreState.getTable('Projets')) return;
    const projects = filteredProjects();
    // « Réinitialiser » : le même bouton que sur Projets (icône, absente quand aucun filtre n'est actif).
    const resetButton = document.getElementById('admin-clear-filters');
    if (resetButton) resetButton.hidden = !hasActiveFilter();

    // Une seule passe : l'étape de chaque projet est calculée une fois (avant : une fois par étape).
    const notifByStage = NOTIF_STAGES.map(() => []);
    projects.forEach(p => { const idx = notifStageIndex(p.id); if (idx >= 0) notifByStage[idx].push(p); });
    const convByStage = CONV_PANELS.map(() => []);
    projects.filter(needsConvention).forEach(p => { const idx = convPanelIndex(p); if (idx >= 0) convByStage[idx].push(p); });
    // Table Notifications supprimée du document : pas de volets Notifications (leur état replié / déplié se fixe au premier rendu avec des données : on ne l'initialise pas à vide).
    const notifAbsent = CoreUtils.tableAbsent('Notifications');
    const notifPanels = notifAbsent ? [] : buildPanels('notif', NOTIF_STAGES, notifByStage, notifCard);
    const convPanels = buildPanels('conv', CONV_PANELS, convByStage, convCard);

    // Une ligne et un bouton vers les Conventions, à la place de huit volets vides.
    notifRoot.innerHTML = notifAbsent ? CoreUtils.absentTableNotice('Notifications', { label: 'Voir les conventions', attr: 'data-absent-goto="conv"' }) : notifPanels.filter(p => !p.hidden).map(p => p.html).join('');
    convRoot.innerHTML = convPanels.filter(p => !p.hidden).map(p => p.html).join('');

    updateTabUI();

    [notifRoot, convRoot].forEach(root => {
      root.querySelectorAll('[data-open-project]').forEach(btn => btn.addEventListener('click', () => {
        const project = projectById(btn.dataset.openProject);
        if (project && window.ProjectModal?.open) window.ProjectModal.open(project);
        else if (window.openProject) window.openProject(btn.dataset.openProject);
      }));
      root.querySelectorAll('[data-toggle-panel]').forEach(btn => btn.addEventListener('click', () => {
        const state = panelState[btn.dataset.togglePanel];
        if (state) state.collapsed = btn.getAttribute('aria-expanded') === 'true'; // ce que la personne voit, pas l'état retenu (un volet peut être ouvert pour un projet invité)
        window.ProjectFocus?.clear();
        render();
        saveAdministratifUserPreferences();
      }));
      root.querySelectorAll('[data-hide-panel]').forEach(btn => btn.addEventListener('click', () => {
        const state = panelState[btn.dataset.hidePanel];
        if (state) state.hidden = true;
        window.ProjectFocus?.clear();
        render();
        saveAdministratifUserPreferences();
      }));
      root.querySelectorAll('[data-absent-goto]').forEach(btn => btn.addEventListener('click', () => { activeTab = btn.dataset.absentGoto; closePopover(); switchTab(); saveActiveTab(); }));
      root.querySelectorAll('[data-advance-notif]').forEach(btn => btn.addEventListener('click', () => advanceNotif(btn.dataset.advanceNotif, btn.dataset.acronym)));
      root.querySelectorAll('[data-nextstep-project]').forEach(textarea => wireTextareaSave(textarea, value => {
        const project = projectById(textarea.dataset.nextstepProject);
        return project ? saveNextStep(project, value) : false;
      }));
      root.querySelectorAll('[data-partner-seg]').forEach(btn => btn.addEventListener('click', () => {
        const [projectId, fieldName, segment] = btn.dataset.partnerSeg.split(':');
        const project = projectById(projectId);
        if (project) clickPartnerSegment(project, fieldName, Number(segment));
      }));
      root.querySelectorAll('[data-comment-project]').forEach(textarea => wireTextareaSave(textarea, value => saveComment(textarea.dataset.commentProject, value)));
    });

    lastPanels = { notif: notifPanels, conv: convPanels };
    renderHiddenPanels(activeTab === 'notif' ? notifPanels : convPanels);
    syncPopover();
    hydrateFileNames(convByStage.slice(FILE_FROM_STAGE).flat());
  }
  // Volets du dernier rendu : render() construit les DEUX onglets, changer d'onglet n'a donc qu'à
  // basculer l'affichage (avant : tout reconstruire, ~100 ms pour 300 projets).
  let lastPanels = null;
  function switchTab() {
    if (!lastPanels) { render(); return; }
    updateTabUI();
    renderHiddenPanels(lastPanels[activeTab]);
    syncPopover();
  }

  function updateTabUI() {
    document.querySelectorAll('[data-admin-tab]').forEach(btn => {
      const isActive = btn.dataset.adminTab === activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    document.querySelectorAll('[data-admin-panel]').forEach(section => {
      section.classList.toggle('is-hidden', section.dataset.adminPanel !== activeTab);
    });
  }

  function renderHiddenPanels(panels) {
    const container = document.getElementById('admin-hidden-panels');
    if (!container) return;
    const hiddenPanels = panels.filter(p => p.hidden);
    container.hidden = hiddenPanels.length === 0;
    container.classList.toggle('is-single', hiddenPanels.length === 1);
    container.innerHTML = hiddenPanels.length
      ? `<span class="kanban-hidden-label">Masqués :</span>${hiddenPanels.map(p => `<button type="button" class="kanban-restore-chip" data-restore-panel="${escape(p.key)}" aria-label="Afficher le volet ${escape(p.label)}">${ICON_EYE}<span>${escape(p.label)}</span></button>`).join('')}`
      : '';
    container.querySelectorAll('[data-restore-panel]').forEach(btn => btn.addEventListener('click', () => {
      const state = panelState[btn.dataset.restorePanel];
      if (state) state.hidden = false;
      render();
      saveAdministratifUserPreferences();
    }));
  }

  // Premier lancement après la demande du 03/11/2026 : crée dans Projets les colonnes
  // neuves (CONV_NEW_COLUMNS) qui n'existent dans aucune des deux tables. À appeler
  // AVANT le chargement des tables (js/app.js), pour que les données les contiennent.
  // Si le schéma ne peut pas être modifié (accès en lecture, règle d'accès), le widget
  // continue et dit lesquelles créer à la main.
  async function ensureAdministratifColumns() {
    if (!window.CoreGrist || !CoreGrist.gristInstance) return false;
    // Colonnes déjà connues par le schéma lu au démarrage (aucun appel) ; sinon relecture de la table,
    // comme avant (schéma illisible).
    const columnsOf = async name => {
      const known = CoreGrist.knownColumns && CoreGrist.knownColumns(name);
      if (known && known.size) return known;
      try { return new Set(Object.keys(await CoreGrist.gristInstance.docApi.fetchTable(name))); }
      catch (err) { return new Set(); }
    };
    const [projets, notifications] = await Promise.all([columnsOf('Projets'), columnsOf('Notifications')]);
    if (!projets.size) return false; // schéma illisible : ne rien deviner
    const missing = CONV_NEW_COLUMNS.filter(col => !projets.has(col.id) && !notifications.has(col.id));
    if (!missing.length) return false;
    try {
      await CoreGrist.ensureColumns('Projets', missing);
      return true;
    } catch (err) {
      console.warn('Création des colonnes Conventions impossible :', err.message);
      CoreUtils.showToast(`Colonnes à créer dans Projets : ${missing.map(col => `${col.id} (${col.type === 'Date' ? 'Date' : 'Référence multiple vers Annuaire'})`).join(', ')}`, true);
      return false;
    }
  }

  async function loadAdministratifUserPreferences() {
    if (!window.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureTable(PREFS_TABLE, [EMAIL_TRIGGER_COLUMN, ...ADMIN_PREFS_COLUMNS]);
      await CoreGrist.ensureColumns(PREFS_TABLE, ADMIN_PREFS_COLUMNS);
      const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true }); // lecture partagée au démarrage (js/app.js)
      // Première utilisation dans ce navigateur (ou cache perdu) : la ligne est créée une seule fois pour toutes les pages (js/core/utils.js).
      const found = await CoreUtils.ensurePrefsRow(rows, PREFS_TABLE);
      const row = found.row;
      if (!row) { prefsRowId = found.id; visaMailPrefs = { model: '', client: '' }; return; }
      prefsRowId = row.id;
      visaMailPrefs = { model: text(row.Mail_visa_modele).trim(), client: text(row.Mail_visa_client).trim() };
      // L'onglet est appliqué à part, AVANT le garde-fou ci-dessous : il ne compte pas comme « préférence de volets » (sinon un
      // onglet seul enregistré ferait lire des listes vides comme « aucun volet replié », volets vides dépliés compris).
      if (row.Admin_onglet_actif === 'notif' || row.Admin_onglet_actif === 'conv') activeTab = row.Admin_onglet_actif;
      const hasSavedPreferences = !!(text(row.Admin_notif_repliees) || text(row.Admin_notif_masquees) ||
        text(row.Admin_conv_repliees) || text(row.Admin_conv_masquees) ||
        text(row.Admin_filtre_programme) || text(row.Admin_filtre_instance) || text(row.Admin_filtre_recherche));
      if (!hasSavedPreferences) return;
      pendingAdminPrefs = {
        notifCollapsed: new Set(decodeIdxList(row.Admin_notif_repliees)),
        notifHidden: new Set(decodeIdxList(row.Admin_notif_masquees)),
        convCollapsed: new Set(decodeIdxList(row.Admin_conv_repliees)),
        convHidden: new Set(decodeIdxList(row.Admin_conv_masquees))
      };
      applyAdminPrefsToPanelState();
      applyStoredAdminFilters(row);
    } catch (err) {
      console.warn('Chargement des préférences Administratif a échoué :', err.message);
    }
  }

  function applyStoredAdminFilters(row) {
    // Ne pose que dataset.selectedValues : le résumé affiché dans le champ
    // (input.value) est recalculé par le renderFilters() qui suit cet appel
    // (window.renderAdministratif), pas besoin de le dupliquer ici.
    const programmeInput = document.getElementById('admin-filter-programme');
    if (programmeInput && row.Admin_filtre_programme) programmeInput.dataset.selectedValues = encodeColumnList(decodeColumnList(row.Admin_filtre_programme));
    const instanceInput = document.getElementById('admin-filter-instance');
    if (instanceInput && row.Admin_filtre_instance) instanceInput.dataset.selectedValues = encodeColumnList(decodeColumnList(row.Admin_filtre_instance));
    const search = document.getElementById('admin-filter-search');
    if (search && row.Admin_filtre_recherche) search.value = row.Admin_filtre_recherche;
  }

  // Applique pendingAdminPrefs aux volets déjà créés dans panelState (au cas où
  // le chargement des préférences arrive APRÈS un premier rendu, au lieu
  // d'avant comme prévu dans js/app.js) — les volets pas encore créés seront
  // initialisés directement au bon état par ensurePanelState à la volée.
  function applyAdminPrefsToPanelState() {
    if (!pendingAdminPrefs) return;
    NOTIF_STAGES.forEach((_, idx) => {
      const state = panelState[panelKey('notif', idx)];
      if (state) { state.collapsed = pendingAdminPrefs.notifCollapsed.has(idx); state.hidden = pendingAdminPrefs.notifHidden.has(idx); }
    });
    CONV_PANELS.forEach((_, idx) => {
      const state = panelState[panelKey('conv', idx)];
      if (state) { state.collapsed = pendingAdminPrefs.convCollapsed.has(idx); state.hidden = pendingAdminPrefs.convHidden.has(idx); }
    });
  }

  async function saveAdministratifUserPreferences() {
    saveAdministratifUserPreferencesSoon.cancel();
    if (!prefsRowId || !window.CoreGrist?.gristInstance) return;
    const collect = (side, prop) => encodeIdxList(Object.keys(panelState)
      .filter(key => key.startsWith(`${side}:`) && panelState[key][prop])
      .map(key => Number(key.split(':')[1])));
    const fields = {
      Admin_notif_repliees: collect('notif', 'collapsed'),
      Admin_notif_masquees: collect('notif', 'hidden'),
      Admin_conv_repliees: collect('conv', 'collapsed'),
      Admin_conv_masquees: collect('conv', 'hidden'),
      Admin_filtre_programme: encodeColumnList(multiComboValues('admin-filter-programme')),
      Admin_filtre_instance: encodeColumnList(multiComboValues('admin-filter-instance')),
      Admin_filtre_recherche: document.getElementById('admin-filter-search')?.value || ''
    };
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, fields]]);
    } catch (err) {
      console.warn('Enregistrement des préférences Administratif a échoué :', err.message);
    }
  }
  // Changement d'onglet : seul l'onglet est écrit. Une sauvegarde complète figerait au passage l'état par défaut des volets (un volet
  // vide au moment du clic resterait replié même une fois rempli) alors que l'utilisateur n'y a pas touché.
  async function saveActiveTab() {
    if (!prefsRowId || !window.CoreGrist?.gristInstance) return;
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, { Admin_onglet_actif: activeTab }]]);
    } catch (err) {
      console.warn("Enregistrement de l'onglet Administratif a échoué :", err.message);
    }
  }
  // Frappe dans la recherche : écriture différée (une seule, après la dernière lettre) plutôt qu'à chaque touche.
  const saveAdministratifUserPreferencesSoon = CoreUtils.debounce(() => saveAdministratifUserPreferences(), 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveAdministratifUserPreferencesSoon.flush(); }); // page masquée : on n'attend plus

  function updateViewToggle() {
    const btn = document.getElementById('admin-toggle-view');
    if (!btn) return;
    const nextIsCards = viewMode === 'rows';
    btn.innerHTML = nextIsCards ? ICON_VIEW_CARDS : ICON_VIEW_ROWS;
    btn.setAttribute('aria-label', nextIsCards ? 'Afficher en cartes' : 'Afficher en tableau');
  }

  const DRAG_TYPE = 'application/x-suivi-convention';
  const carriesConvCard = event => !!(event.dataTransfer && Array.from(event.dataTransfer.types || []).includes(DRAG_TYPE));

  // Délégation sur la racine (persistante) : render() reconstruit tout son contenu,
  // et seule une carte portant DRAG_TYPE est acceptée (jamais un fichier ou un texte
  // glissé de l'extérieur). Édition du lien : mêmes délégations.
  function initConvDelegation() {
    const root = document.getElementById('admin-col-conv');
    if (!root) return;
    const closest = (event, selector) => (event.target && event.target.closest) ? event.target.closest(selector) : null;
    const clearDragFeedback = () => {
      draggingCard = null;
      root.querySelectorAll('.is-drop-target, .is-dragging').forEach(el => el.classList.remove('is-drop-target', 'is-dragging'));
    };
    root.addEventListener('dragstart', event => {
      const handle = closest(event, '[data-drag-project]');
      if (!handle || !event.dataTransfer) return;
      const dt = event.dataTransfer;
      dt.effectAllowed = 'move';
      dt.setData(DRAG_TYPE, handle.dataset.dragProject);
      dt.setData('text/plain', handle.dataset.dragProject); // Firefox exige au moins une donnée standard
      const card = handle.closest('.admin-card');
      if (card && dt.setDragImage) { try { dt.setDragImage(card, 14, 14); } catch (err) { /* aperçu par défaut */ } }
      draggingCard = card;
      // Après le retour du gestionnaire : l'aperçu de glisser est capturé avant l'estompage.
      if (card) setTimeout(() => { if (draggingCard === card) card.classList.add('is-dragging'); }, 0);
    });
    root.addEventListener('dragover', event => {
      const panel = closest(event, '[data-drop-panel]');
      if (!panel || !carriesConvCard(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (!panel.classList.contains('is-drop-target')) {
        root.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
        panel.classList.add('is-drop-target');
      }
    });
    root.addEventListener('dragleave', event => {
      const panel = closest(event, '[data-drop-panel]');
      if (panel && !panel.contains(event.relatedTarget)) panel.classList.remove('is-drop-target');
    });
    root.addEventListener('drop', event => {
      const panel = closest(event, '[data-drop-panel]');
      if (!panel || !carriesConvCard(event)) return;
      event.preventDefault();
      const projectId = event.dataTransfer.getData(DRAG_TYPE);
      clearDragFeedback();
      if (projectId) moveConv(projectId, Number(panel.dataset.dropPanel.split(':')[1]));
    });
    root.addEventListener('dragend', clearDragFeedback);

    root.addEventListener('click', event => {
      const anchor = closest(event, '[data-pop-anchor]');
      if (anchor) {
        const [kind, projectId] = anchor.dataset.popAnchor.split(':');
        const owner = projectById(projectId);
        if (!owner) return;
        if (kind === 'people') openPeoplePopover(anchor, owner);
        else if (kind === 'files') openFilesPopover(anchor, owner);
        else if (kind === 'visa-mail') startVisaMail(anchor, owner);
        else if (TRANSMIT_KINDS[kind]) openDatePopover(anchor, owner, kind, transmitSpec(kind));
        else if (STEP_BY_KIND[kind]) openDatePopover(anchor, owner, kind, stepSpec(STEP_BY_KIND[kind]));
        return;
      }
      const untag = closest(event, '[data-untag]');
      if (untag) {
        const [projectId, personId] = untag.dataset.untag.split(':');
        const owner = projectById(projectId);
        if (owner) setResponsables(owner, taggedIds(owner).filter(id => String(id) !== personId));
        return;
      }
      const fileBtn = closest(event, '[data-open-file], [data-download-file], [data-detach-file], [data-upload-file]');
      if (fileBtn) { onFileAction(fileBtn); return; }
      const btn = closest(event, '[data-edit-link]');
      const project = btn && projectById(btn.dataset.editLink);
      if (project) openLinkEditor(project);
    });
    // Le champ « Dernière action » existe sur les cartes Conventions ET Notifications.
    [root, document.getElementById('admin-col-notif')].forEach(host => host && host.addEventListener('change', event => {
      const input = closest(event, '[data-lastaction-project]');
      const project = input && projectById(input.dataset.lastactionProject);
      const iso = input && DateInput.iso(input); // null : saisie incomplète ou fausse (champ signalé), rien n'est écrit
      if (project && iso !== null) saveDateColumn(project, LAST_ACTION_FIELD, iso, 'de la dernière action');
    }));
    root.addEventListener('keydown', event => {
      const input = closest(event, '[data-link-input]');
      const project = input && projectById(input.dataset.linkInput);
      if (!project) return;
      if (event.key === 'Enter') { event.preventDefault(); commitLink(project, input.value, true); }
      else if (event.key === 'Escape') { event.preventDefault(); cancelLinkEditor(project, 'edit'); }
    });
    root.addEventListener('focusout', event => {
      const input = closest(event, '[data-link-input]');
      const project = input && projectById(input.dataset.linkInput);
      if (project) commitLink(project, input.value, false);
    });
  }

  // Écouteurs du popover, posés une seule fois sur document : fermeture au clic
  // extérieur (le clic sur sa propre ancre est géré par le bouton, qui le referme),
  // à Échap, et suivi de l'ancre quand la page défile ou se redimensionne.
  function initPopoverListeners() {
    document.addEventListener('mousedown', event => {
      if (!popover.el || popover.el.contains(event.target) || DateInput.owns(event.target)) return;
      const anchor = closestFrom(event.target, '[data-pop-anchor]');
      if (anchor && anchor.dataset.popAnchor === popover.key) return;
      closePopover();
    });
    // Navigation au clavier : quitter le popover (Maj+Tab, Tab) le referme, sinon il resterait
    // flottant au-dessus d'une autre vue. Sa propre ancre ne le ferme pas (interrupteur).
    document.addEventListener('focusin', event => {
      if (!popover.el || popover.el.contains(event.target) || DateInput.owns(event.target)) return;
      const anchor = closestFrom(event.target, '[data-pop-anchor]');
      if (anchor && anchor.dataset.popAnchor === popover.key) return;
      closePopover();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && popover.el) { event.preventDefault(); closePopover(true, true); }
    });
    document.addEventListener('scroll', positionPopover, true);
    window.addEventListener('resize', positionPopover);
  }

  function init() {
    initPopoverListeners();
    initConvDelegation();
    renderFilters();
    updateViewToggle();
    render();
    document.getElementById('admin-filter-search')?.addEventListener('input', () => { render(); saveAdministratifUserPreferencesSoon(); });
    document.getElementById('admin-clear-filters')?.addEventListener('click', () => {
      ['admin-filter-programme', 'admin-filter-instance'].forEach(id => {
        const input = document.getElementById(id);
        if (input) { input.value = ''; input.dataset.selectedValues = ''; }
      });
      Object.values(combos).forEach(combo => combo.reset());
      const search = document.getElementById('admin-filter-search');
      if (search) search.value = '';
      renderFilters();
      render();
      saveAdministratifUserPreferences();
    });
    document.getElementById('admin-toggle-view')?.addEventListener('click', () => {
      viewMode = viewMode === 'rows' ? 'cards' : 'rows';
      updateViewToggle();
      render();
    });
    document.querySelectorAll('[data-admin-tab]').forEach(btn => btn.addEventListener('click', () => {
      activeTab = btn.dataset.adminTab;
      closePopover();
      switchTab();
      saveActiveTab();
    }));
  }

  window.renderAdministratif = function () { renderFilters(); render(); };
  // Logique d'urgence exposée pour les tests (seuils) ; setClock() fige "aujourd'hui".
  window.AdministratifUrgency = {
    toneFor: urgencyTone,
    daysUntil: daysUntilStart,
    setClock(fn) { nowFn = typeof fn === 'function' ? fn : () => new Date(); }
  };
  window.loadAdministratifUserPreferences = loadAdministratifUserPreferences;
  // Où en est un projet côté administratif (lu par la fiche projet, js/components/project-way.js) : les mêmes fonctions que les volets, jamais une seconde lecture des statuts.
  window.AdministratifStages = { notif: notifStageIndex, conv: convPanelIndex, needsConvention };
  window.ensureAdministratifColumns = ensureAdministratifColumns;
  // Règles et popover exposés pour les tests.
  window.AdministratifConv = {
    stageFromStatuses, statusAfterSegmentClick, closePopover, placePopover,
    popoverState: () => ({ open: !!popover.el, key: popover.key, anchor: popover.anchor })
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
