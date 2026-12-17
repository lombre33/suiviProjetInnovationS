/**
 * Import de l'historique financier — règles (pures : aucun accès au DOM, ni à Grist sauf par l'objet `io` passé à execute/undo).
 * Testées dans tests/suite-import-historique.js. Planche validée par Antoine le 18/11/2026 ; tableau de contrôle (une ligne par projet,
 * cellules colorées, clic sur une valeur pour la changer) validé sur la maquette v6 le 18/11/2026.
 *
 * Ce que fait l'outil (one-shot) : relier les lignes du journal `Import_Financements` (export financier, une ligne par N° OPE +
 * financeur + ligne budgétaire) aux projets et aux lignes OPE de Grist, en créant ce qui manque. Il n'écrit AUCUN montant : les
 * montants (attribué par année, consommé AE/CP) arrivent par l'import régulier. Il écrit seulement :
 *  - Lignes_OPE : N_OPE et installe_chez (création), installe_chez (complétée si vide, ou remplacée si l'utilisateur prend la valeur de l'export) ;
 *  - Projets : Ligne_OPE (on ajoute, on ne retire jamais), et à la création Projet, Acronyme, Programme, dates, statut, commentaire ;
 *    sur un projet existant, une valeur de Grist déjà remplie est gardée (« écart ») sauf si l'utilisateur prend celle de l'export, cellule par cellule ;
 *  - Import_Journal : chaque écriture (avant / après), ce qui rend un lot annulable.
 *
 * Retrouver le projet, dans cet ordre, au premier succès : 1) un N° OPE déjà dans une ligne OPE rattachée à un projet ;
 * 2) un N° décision déjà cité par un projet ; 3) le nom (égal sans accents ni majuscules, ou très proche) : « à confirmer » ;
 * 4) rien : nouveau projet.
 */
(function (global) {
  'use strict';

  const SOURCE_TABLE = 'Import_Financements';
  const DETAIL_TABLE = 'Depenses_OPE';
  const JOURNAL_TABLE = 'Import_Journal';
  const JOURNAL_COLUMNS = [
    { id: 'Lot', type: 'Text' }, { id: 'Horodatage', type: 'Text' }, { id: 'Table_modifiee', type: 'Text' }, { id: 'Ligne', type: 'Int' },
    { id: 'Operation', type: 'Text' }, { id: 'Apres', type: 'Text' }, { id: 'Avant', type: 'Text' }, { id: 'Annule', type: 'Bool' }
  ];
  // Lots d'import (contrat avec les imports réguliers : /mnt/project-files/imports/import-lots-contrat.md) : un envoi = un lot, repéré par la
  // colonne Lot de Import_Financements. Les deux fils créent la table avec ces mêmes colonnes (ensureTable/ensureColumns, idempotent).
  const LOTS_TABLE = 'Import_Lots';
  const LOT_TYPE_ONESHOT = 'Reprise unique';
  const choiceCol = (id, choices) => ({ id, type: 'Choice', widgetOptions: JSON.stringify({ choices }) });
  const LOTS_COLUMNS = [
    { id: 'Lot', type: 'Text' }, choiceCol('Type', [LOT_TYPE_ONESHOT, 'Macro', 'Détail']), choiceCol('Source', ['Script', 'Fichier']),
    { id: 'Fichier', type: 'Text' }, { id: 'Donnees_au', type: 'Date' }, { id: 'Recu_le', type: 'DateTime:Europe/Paris' }, { id: 'Lignes', type: 'Int' },
    choiceCol('Statut', ['A valider', 'Valide', 'Refuse', 'Annule', 'Remplace']), { id: 'Compare_a', type: 'Text' },
    { id: 'Ajoutees', type: 'Int' }, { id: 'Modifiees', type: 'Int' }, { id: 'Absentes', type: 'Int' }, { id: 'Anomalies', type: 'Int' }, { id: 'Inchangees', type: 'Int' },
    { id: 'Valide_par', type: 'Text' }, { id: 'Valide_le', type: 'DateTime:Europe/Paris' }, { id: 'Lot_journal', type: 'Text' }, { id: 'Note', type: 'Text' }
  ];
  // Les exercices du programme : UNE liste pour tout le widget (js/core/program-years.js, 2022 à 2030 ; audit du 15/12/2026, constat C2 : cinq années en dur s'arrêtaient à 2026,
  // et le montant du premier financement de l'exercice 2027 n'aurait été ni envoyé, ni lu, ni écrit). Une colonne « Attribué AAAA » par exercice, de la table d'arrivée à Lignes_OPE.
  const PROGRAM_YEARS = global.CoreYears.list();
  const YEAR_COLUMNS = PROGRAM_YEARS.map(year => 'Attribue_' + year);
  const yearField = year => ['Attribue_' + year, 'Attribué ' + year, 'Numeric'];
  // Les exercices que TOUT export porte depuis le début (2022 à 2026) restent obligatoires ; ceux d'après (2027 à 2030) sont facultatifs : un fichier ou un formulaire
  // d'avant le 17/12/2026 ne les a pas et se charge comme avant (colonne absente = rien à lire, jamais un 0).
  const LAST_ALWAYS_SENT_YEAR = 2026;
  const STATUS_CLOSED = 'Suposé cloturé sans information sur ...'; // orthographe réelle du Choice dans Grist
  const STATUS_RUNNING = 'en cours';
  const CREATED_NOTE = 'Créé par l\'import de l\'historique financier (18/11/2026) : à compléter (porteur, instance…).';
  const MIN_SIMILARITY = 0.6;       // en dessous, le nom ne propose rien
  const MIN_CANDIDATE = 0.5;        // en dessous, un projet n'est même pas listé comme piste
  const MIN_LABEL_SIMILARITY = 0.75; // programmes et structures : une suggestion préremplie, à relire

  // Plusieurs OPE par projet (24/11/2026) : un projet porte jusqu'à quatre « rangs », chacun une liste de lignes OPE (Projets.Ligne_OPE, puis
  // Ligne_OPE_2, _3, _4, créées par le widget). L'import les lit tous pour retrouver un projet par son N° OPE, et range chaque N° OPE du projet
  // de l'export dans un rang. Un rang n'a AUCUNE signification (30/11/2026, Antoine : « OPE 1, 2 etc. ce ne sont pas des types d'OPE, c'est juste la première qui est
  // l'OPE 1 (le cas général) […] aucun élément par défaut, l'ordre est globalement random ») : ni le financeur ni autre chose ne fait « l'OPE 1 ». Par défaut, le premier rang
  // libre va à l'OPE la plus ancienne (date de début, puis N° OPE) : un ordre neutre et stable, qui ne dit rien de l'OPE. Le financeur se note à part (Projets.Bailleur[_n]).
  // Autres ordres (non utilisés par la page) : `innovations` = les OPE financées par InnovationS d'abord ; `single` = tout dans l'OPE 1 (comportement d'avant les OPE multiples).
  const RANK_MODES = ['innovations', 'date', 'single'];
  const DEFAULT_RANK_MODE = 'date';
  const SLOT_MAX = () => (global.CoreOpes ? global.CoreOpes.MAX : 4);
  const slotColumn = rank => (global.CoreOpes ? global.CoreOpes.ligneColumn(rank) : (rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE'));
  const slotRanks = () => Array.from({ length: SLOT_MAX() }, (_, i) => i + 1);

  // ---------------------------------------------------------------------------------------------------------------
  // Ce que l'outil crée lui-même dans Grist (dès l'ouverture de la page ; jamais ce qui existe déjà : ensureTable / ensureColumns
  // n'ajoutent que ce qui manque). Il ne crée AUCUNE formule de montant sur Lignes_OPE ni ne convertit totalCPConsomme : ces formules
  // relèvent de l'import régulier (fil « export financier → formulaire »), qui complète la même table Import_Financements.
  // ---------------------------------------------------------------------------------------------------------------

  const SOURCE_FIELDS = [
    ['Programme', 'Programme', 'Text'], ['Projet', 'Projet', 'Text'], ['Financeur', 'Financeur', 'Text'], ['Financeurs_du_projet', 'Financeurs du projet', 'Text'],
    ['N_OPE', 'N° OPE', 'Text'], ['Libelle_operation', 'Libellé opération', 'Text'], ['Ligne_budgetaire', 'Ligne budgétaire', 'Text'],
    ['Date_debut', 'Date début', 'Date'], ['Date_fin', 'Date fin', 'Date'], ['Montant_attribue', 'Montant attribué', 'Numeric'], ['Part_du_projet', 'Part du projet', 'Numeric'],
    ...PROGRAM_YEARS.filter(year => year <= LAST_ALWAYS_SENT_YEAR).map(yearField),
    ['Consomme_AE', 'Consommé AE', 'Numeric'], ['Consomme_CP', 'Consommé CP', 'Numeric'], ['Disponible_AE', 'Disponible AE', 'Numeric'], ['Disponible_CP', 'Disponible CP', 'Numeric'],
    ['Statuts', 'Statuts', 'Text'], ['N_decision', 'N° décision', 'Text'], ['Structure', 'Structure', 'Text'], ['Etablissement', 'Établissement', 'Text']
  ];
  // Journal d'import : les 24 colonnes de l'export, plus Cle_ligne et Exporte_le (colonnes de données : le script d'envoi ne les pousse pas,
  // l'import régulier leur ajoute une formule appliquée aux nouveaux enregistrements ; ici elles restent vides, l'outil lit la dernière
  // version de chaque ligne lui-même, par plus grand id).
  // Champ facultatif de l'export (26/11/2026) : une ligne par décision de l'OPE (n°, date, montant, statut), en JSON compact, pour grouper les
  // réattributions sous leur projet. Un export ou un formulaire qui ne l'a pas fonctionne comme avant (aucun regroupement).
  // Description du projet et commentaire de la partie finance (30/11/2026, Antoine : « l'export UB Invest récupère la description et les commentaires sur la partie finance
  // des projets, j'en ai besoin aussi ») : deux colonnes facultatives de l'export, comme le détail des décisions. La description est la même sur chaque ligne d'un projet ;
  // le commentaire est propre à chaque OPE (et financeur). Un export ou un formulaire qui ne les a pas fonctionne comme avant.
  // Instance et date de l'instance de la décision (30/11/2026, Antoine : « le script d'import récupère désormais l'instance avec son nom et sa date pour pouvoir remplir la colonne instance
  // rapportée ») : deux textes facultatifs de l'export. Une seule valeur est reprise telle quelle ; plusieurs décisions donnent une ligne « n° de décision : valeur » par décision.
  const OPTIONAL_FIELDS = [...PROGRAM_YEARS.filter(year => year > LAST_ALWAYS_SENT_YEAR).map(yearField), ['Detail_decisions', 'Détail des décisions', 'Text'], ['Description_du_projet', 'Description du projet', 'Text'], ['Commentaire_financement', 'Commentaire financement', 'Text'],
    ['Instance', 'Instance', 'Text'], ['Date_instance', 'Date instance', 'Text'],
    // Installé d'une OPE = son « Montant total » chez UB Invest, lu tel quel par le script (R5, Antoine 10/12/2026 ; montantHtOpe) : jamais recalculé ici. Facultatif : un export plus ancien n'en a pas.
    ['Installe', 'Installé', 'Numeric'],
    // Identifiants lus dans UB Invest par le script (15/12/2026) : « ID financement » (le premier financement de la ligne) fait le lien « ↗ » de la vue Structure du Contrôle de gestion vers la page du financement (js/core/ub-link.js) ; « ID programme » et « ID projet » sont gardés tels quels. Jamais écrits ailleurs. Facultatifs : un export plus ancien n'en a pas.
    ['ID_programme', 'ID programme', 'Int'], ['ID_projet', 'ID projet', 'Int'], ['ID_financement', 'ID financement', 'Int']];
  const SOURCE_COLUMNS = SOURCE_FIELDS.concat(OPTIONAL_FIELDS).map(([id, label, type]) => ({ id, label, type }))
    .concat([{ id: 'Cle_ligne', type: 'Text' }, { id: 'Exporte_le', type: 'DateTime:Europe/Paris' }, { id: 'Lot', type: 'Text' },
      // Nombre de lignes de l'envoi du script (champ « Lignes du lot » du formulaire) : permet de repérer un envoi arrivé à moitié.
      { id: 'Lignes_du_lot', label: 'Lignes du lot', type: 'Int' },
      // Retrait d'une ligne reçue de la file d'attente (horodatage ; vide = dans la file) : le script ne la pousse pas, le widget la pose.
      { id: 'Retire_de_la_file', label: 'Retiré de la file', type: 'Text' }]);

  // ---------------------------------------------------------------------------------------------------------------
  // Montants UB Invest écrits sur Lignes_OPE (24/11/2026) : une ligne OPE = un N° OPE ; le widget crée les colonnes SIMPLES manquantes (aucune formule)
  // et les remplit à la validation d'un envoi, avec le journal (annulable). Le Consommé CP va dans `totalCPConsomme`, colonne déjà là (Numeric,
  // sans formule) : Antoine (24/11) : « total CP consommé ne peut venir que de l'import UB Invest ». Rien d'autre n'est créé : ni Financeur, ni
  // Ligne budgétaire (CRB / SO / sous-SO : clé commune avec le BO, à contrôler avec l'import BO), ni dates d'OPE, ni identifiant d'envoi (au journal).
  // Le consommé et le disponible valent pour tout le N° OPE (ils se répètent sur chacune de ses lignes d'export) : on prend celui de la version la
  // plus récente, on ne les additionne pas. L'attribué, lui, s'additionne d'une ligne de financement à l'autre.
  // ---------------------------------------------------------------------------------------------------------------
  const numColumn = (id, label) => ({ id, label, type: 'Numeric' });
  const CP_COLUMN = 'totalCPConsomme';   // colonne existante de Lignes_OPE qui reçoit le « Consommé CP » (Consomme_CP) de l'export UB Invest
  const AMOUNT_COLUMNS = [numColumn('Montant_attribue', 'Montant attribué')].concat(YEAR_COLUMNS.map(id => numColumn(id, 'Attribué ' + id.slice(-4))), [
    numColumn('Consomme_AE', 'Consommé AE'), numColumn(CP_COLUMN, 'Total CP consommé'), numColumn('Disponible_AE', 'Disponible AE'), numColumn('Disponible_CP', 'Disponible CP'),
    // 01/12/2026 (Antoine, via le fil Dashboard : « de fin celle de fin de l'OPE ») : la fin de l'OPE, lue sur la « Date fin » de l'export (la plus tardive quand le N° OPE a plusieurs lignes de
    // financement). Le Dashboard et les alertes la lisent dans `Lignes_OPE.Date_fin_OPE`.
    // 07/12/2026 (Antoine : « Date ouverture OPE : stockée dans la table OPE ») : la date d'ouverture de l'OPE dans UB Invest (la « Date début » la plus ancienne des lignes de financement du N° OPE).
    // Ce n'est NI le début du projet (celui de l'instance rattachée), NI `Projets.Date_debut_Projet` (début opérationnel, jamais traité par le widget).
    { id: 'Date_fin_OPE', label: 'Date de fin de l\'OPE', type: 'Date' },
    { id: 'Date_ouverture_OPE', label: 'Date d\'ouverture de l\'OPE', type: 'Date' },
    { id: 'Date_maj_conso', label: 'Données UB Invest au', type: 'Date' }]);
  const AMOUNT_META = ['Date_maj_conso'];   // suivi : posé seulement quand un montant change
  const AMOUNT_IDS = new Set(AMOUNT_COLUMNS.map(col => col.id));
  // Libellé et ligne budgétaire de l'OPE (15/12/2026, Antoine : « le libellé de l'OPE dans la colonne Libelle_Operation_IGEO, et « Ligne budgétaire : » dans une colonne à créer ») : deux TEXTES de la ligne OPE
  // (Lignes_OPE, une valeur par OPE : un projet à plusieurs OPE n'a pas un seul libellé), lus tels qu'UB Invest les donne (colonnes « Libellé opération » et « Ligne budgétaire » de l'export), jamais calculés.
  // `INFO_SOURCE` : la colonne de l'export d'où chacun vient. Pas de `source` dans la définition : elle part telle quelle à AddColumn.
  const INFO_COLUMNS = [{ id: 'Libelle_Operation_IGEO', label: 'Libellé de l\'opération', type: 'Text' }, { id: 'Ligne_Budgetaire_IGEO', label: 'Ligne budgétaire', type: 'Text' }];
  const INFO_SOURCE = { Libelle_Operation_IGEO: 'Libelle_operation', Ligne_Budgetaire_IGEO: 'Ligne_budgetaire' };
  const INFO_IDS = new Set(INFO_COLUMNS.map(col => col.id));
  // Colonnes de Projets qui reçoivent la description et le commentaire finance d'UB Invest : créées par le widget (texte simple, avec une description pour la bulle d'aide), jamais
  // une colonne saisie à la main. `Description_rapide_projet` (texte des notifications) et `Commentaire_ligne_OPE` (commentaire saisi dans la modale) restent intactes : ce sont
  // des textes écrits par l'équipe, que l'import ne doit jamais remplacer.
  const TEXT_COLUMNS = [
    { key: 'desc', id: 'Description_UB_Invest', label: 'Description UB Invest', type: 'Text', description: 'Description du projet telle qu\'elle est dans UB Invest. Remplie par l\'import financier (remplacée à chaque import) : ne pas la modifier ici. La description utilisée dans les notifications est une autre colonne (Description_rapide_projet).' },
    { key: 'comment', id: 'Commentaire_financement_UB_Invest', label: 'Commentaire financement UB Invest', type: 'Text', description: 'Commentaire de la partie finance du projet dans UB Invest (un par OPE ; précédé du N° OPE quand le projet en a plusieurs). Rempli par l\'import financier (remplacé à chaque import) : ne pas le modifier ici. Le commentaire saisi à la main est la colonne « Commentaire ligne OPE ».' }
  ];
  const TEXT_IDS = new Set(TEXT_COLUMNS.map(col => col.id));
  // « Reversé à » (30/11/2026, Antoine : « tous les OPE liés à des conventions de reversement auront deux valeurs : installées à la DR (ou à la DIESE), puis versées au partenaire de la
  // convention, normalement une OPE par partenaire »). Colonne de Lignes_OPE créée par le widget (Ref:Structures, colonne affichée = Acronyme) : `installe_chez` n'est jamais touchée, le partenaire
  // va dans `Reverse_a`. L'export (UB Invest) ne connaît que ce partenaire : sur une ligne de reversement, une structure d'export égale à l'une des deux valeurs n'est pas un écart.
  const REVERSE_COLUMN = 'Reverse_a';
  const reverseColumnDef = () => ({
    id: REVERSE_COLUMN, label: 'Reversé à', type: 'Ref:Structures', isFormula: false, display: { like: 'installe_chez', column: 'Acronyme' },
    description: 'Partenaire à qui la ligne OPE est reversée (convention de reversement). La ligne est installée chez « Installé chez » (souvent la DR ou la DIESE) puis versée à ce partenaire. Remplie par l\'import financier quand UB Invest cite le partenaire.'
  });

  // Bailleur de l'OPE (30/11/2026, Antoine : « il faut noter le bailleur sur l'OPE, c'est super important, et j'en ferai un champ rapporté sur Projet » ; le programme commence en 2022-2023
  // et l'export contient aussi des OPE plus anciennes, sans doute Idex). Puis (15:25) : « le typage de la colonne bailleur prend le nom de la table Grands programmes ». Colonne de Lignes_OPE
  // créée par le widget : une liste de références vers `Grands_Programmes` (colonne affichée Nom : InnovationS, PUI, DReaM, ACT, IdEx), parce qu'une même OPE peut avoir plusieurs financeurs
  // dans l'export. Le « Financeur » de l'export se rapproche d'une ligne de cette table (nom ou acronyme, accents et casse ignorés : « IDEX » = « IdEx »). Un financeur absent de la table n'est
  // pas écrit : il est signalé, à ajouter dans Grands programmes. L'import AJOUTE des bailleurs, il n'en retire jamais : un bailleur saisi à la main reste.
  const BAILLEUR_COLUMN = 'Bailleur';
  const BAILLEUR_TABLE = 'Grands_Programmes';
  const financeurNames = lines => { const seen = new Set(); return lines.map(line => text(line.Financeur)).filter(name => name && !seen.has(normalize(name)) && seen.add(normalize(name))); };
  // Identifiants d'une cellule RefList de Grist : ['L', 3, 5] ; un texte (reste d'une ancienne colonne de choix) ne compte pas.
  const bailleurIdsOf = value => (Array.isArray(value) ? value.filter(item => typeof item === 'number' && item > 0) : typeof value === 'number' && value > 0 ? [value] : []);
  // Cellule de la colonne d'avant (liste de choix : des NOMS) ou déjà convertie (des numéros) : les noms reconnus dans Grands programmes comptent comme des bailleurs déjà notés,
  // pour qu'une écriture n'efface jamais ce que la conversion de la colonne reporte.
  const bailleurIdsOfCell = (value, ctx) => {
    const items = Array.isArray(value) ? value : (value === null || value === undefined || value === '' ? [] : [value]);
    const ids = [];
    items.forEach(item => {
      if (typeof item === 'number' && item > 0) ids.push(item);
      else if (typeof item === 'string' && item !== 'L') { const gp = ctx.grands.byN.get(normalize(item)); if (gp) ids.push(gp.id); }
    });
    return unique(ids);
  };
  const hasBailleurNames = value => (Array.isArray(value) ? value : [value]).some(item => typeof item === 'string' && item !== 'L' && item !== '');
  const bailleurColumnDef = () => ({
    id: BAILLEUR_COLUMN, label: 'Bailleur', type: 'RefList:' + BAILLEUR_TABLE, isFormula: false, display: { column: 'Nom' },
    description: 'Bailleur de l\'OPE : le ou les grands programmes qui la financent (table Grands programmes), d\'après le financeur indiqué par UB Invest. Rempli par l\'import financier, qui ajoute des bailleurs sans jamais en retirer : à reporter dans Projets par un champ rapporté.'
  });

  // ---------------------------------------------------------------------------------------------------------------
  // Lecture de l'export Excel (lignes déjà extraites du classeur par XlsxReader) -> lignes prêtes pour Import_Financements.
  // Mêmes règles que le script d'envoi : en-têtes reconnus sans accent ni casse, une ligne sans N° OPE est ignorée, une valeur illisible
  // arrête tout (rien n'est chargé à moitié).
  // ---------------------------------------------------------------------------------------------------------------

  const MAX_ERRORS_LISTED = 8;
  const isBlank = cell => cell == null || (typeof cell === 'string' && !cell.trim());
  const unixOf = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2200 && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d ? Date.UTC(y, m - 1, d) / 1000 : null);

  function convertCell(type, cell, excelDateToUnix) {
    if (isBlank(cell)) return { skip: true };
    if (type === 'Text') {
      if (typeof cell === 'string') return { value: cell.trim() };
      if (typeof cell === 'number') return { value: String(cell) };
      if (cell && typeof cell === 'object' && 'excelDate' in cell) return { value: new Date(excelDateToUnix(cell.excelDate) * 1000).toISOString().slice(0, 10) };
      return { value: String(cell) };
    }
    if (type === 'Numeric') {
      if (typeof cell === 'number') return { value: cell };
      if (typeof cell === 'string') {
        // Montants à la française, tels qu'Excel les affiche quand la cellule est du texte : « 1 234,56 », « -16719,94 », « −1 234,56 € », « (1 234,56) », « 1.234,56 ».
        const percent = /%\s*$/.test(cell);
        let cleaned = cell.replace(/%\s*$/, '').replace(/[\s\u00a0\u202f]/g, '').replace(/€|eur$/i, '').replace(/[\u2212\u2013]/g, '-');
        let negative = false;
        const bracket = /^\((.*)\)$/.exec(cleaned);
        if (bracket) { cleaned = bracket[1]; negative = true; }
        if (cleaned.includes(',') && cleaned.includes('.')) cleaned = cleaned.replace(/\./g, ''); // « 1.234,56 » : le point sépare les milliers
        cleaned = cleaned.replace(',', '.');
        if (/^-?\d+(\.\d+)?$/.test(cleaned)) return { value: (percent ? Number(cleaned) / 100 : Number(cleaned)) * (negative ? -1 : 1) };
      }
      return { error: true };
    }
    if (type === 'Int') {   // un identifiant (ID programme, ID projet) : un nombre entier, « 21961 » ou 21961.0
      const whole = convertCell('Numeric', cell, excelDateToUnix);
      return whole.error || !Number.isInteger(whole.value) ? { error: true } : whole;
    }
    if (type === 'Date') {
      if (cell && typeof cell === 'object' && 'excelDate' in cell) return { value: excelDateToUnix(cell.excelDate) };
      if (typeof cell === 'number') return cell > 20000 ? { value: excelDateToUnix(cell) } : { error: true };
      if (typeof cell === 'string') {
        const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell.trim()), iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(cell.trim());
        const value = fr ? unixOf(Number(fr[3]), Number(fr[2]), Number(fr[1])) : iso ? unixOf(Number(iso[1]), Number(iso[2]), Number(iso[3])) : null;
        return value == null ? { error: true } : { value };
      }
    }
    return { error: true };
  }
  const shown = cell => (cell && typeof cell === 'object' && 'excelDate' in cell ? 'date ' + cell.excelDate : String(cell));

  function readExport(sheetRows, now, excelDateToUnix) {
    const rows = sheetRows || [];
    const headerAt = rows.findIndex(row => row.some(cell => !isBlank(cell)));
    const empty = { records: [], total: 0, ignored: 0, errors: [], errorCount: 0, missing: [], unknown: [], projets: 0, opes: 0, exporteLe: null, lot: '' };
    if (headerAt < 0) return Object.assign(empty, { missing: SOURCE_FIELDS.map(field => field[1]) });
    const headers = rows[headerAt].map(cell => normalize(cell));
    const columnOf = new Map();
    headers.forEach((header, i) => { if (header && !columnOf.has(header)) columnOf.set(header, i); });
    const missing = SOURCE_FIELDS.filter(field => !columnOf.has(normalize(field[1]))).map(field => field[1]);
    const known = new Set(SOURCE_FIELDS.concat(OPTIONAL_FIELDS).map(field => normalize(field[1])));
    const unknown = rows[headerAt].filter((cell, i) => !isBlank(cell) && !known.has(headers[i]) && columnOf.get(headers[i]) === i).map(cell => String(cell).trim());
    if (missing.length) return Object.assign(empty, { missing, unknown });
    const exporteLe = now.getTime() / 1000;
    const lot = lotIdOf(now);
    const out = Object.assign(empty, { unknown, exporteLe, lot });
    const projets = new Set(), opes = new Set();
    for (let i = headerAt + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every(isBlank)) continue;
      out.total++;
      const record = {};
      let bad = false;
      SOURCE_FIELDS.concat(OPTIONAL_FIELDS.filter(field => columnOf.has(normalize(field[1])))).forEach(([id, label, type]) => {
        const cell = row[columnOf.get(normalize(label))];
        const converted = convertCell(type, cell, excelDateToUnix);
        if (converted.skip) return;
        if (converted.error) {
          bad = true; out.errorCount++;
          if (out.errors.length < MAX_ERRORS_LISTED) out.errors.push({ line: i + 1, column: label, value: shown(cell) });
        } else record[id] = converted.value;
      });
      if (bad) continue;
      if (!text(record.N_OPE)) { out.ignored++; continue; }
      record.Cle_ligne = [record.N_OPE, record.Financeur || '', record.Ligne_budgetaire || ''].join('|');
      record.Exporte_le = exporteLe;
      record.Lot = lot;
      out.records.push(record);
      if (text(record.Projet)) projets.add(normalize(record.Projet));
      opes.add(opeKey(record.N_OPE));
    }
    out.projets = projets.size; out.opes = opes.size;
    return out;
  }
  const MONEY_TOLERANCE = 0.01;
  const CHUNK = 100;                // actions Grist par appel

  const text = value => (value == null ? '' : String(value).trim());
  const FR_NUMBER = new Intl.NumberFormat('fr-FR'); // un seul formateur : toLocaleString('fr-FR') en recrée un à chaque appel (≈ 4 µs × des milliers de cellules à l'ouverture de l'import)
  const toNumber = value => { if (value == null || value === '') return null; const n = Number(value); return Number.isFinite(n) ? n : null; };
  // Mémorisée : la même chaîne (nom de projet, de programme…) est normalisée des milliers de fois pendant la comparaison avec Grist (pure, donc sans risque).
  // Le nom d'UB Invest peut-il prendre la place du titre complet de Grist ? Jamais quand il est plus COURT et sans rapport avec lui (cas SPARK du 10/12/2026 : « Clinical diagnostic tool » ne devient pas « Advancing Ebselen ») ;
  // un nom plus long, ou une variante du même titre choisie à la main, reste possible. Règle commune de la case (brouillon, fenêtre de choix, plan d'écriture).
  function titleReplaceable(title, name) {
    return !(normalize(name).length < normalize(title).length && diceNames(normalize(name), normalize(title)) < MIN_SIMILARITY);
  }
  const normalizeCache = new Map();
  const normalize = value => {
    const raw = text(value);
    let out = normalizeCache.get(raw);
    if (out === undefined) {
      out = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (normalizeCache.size > 20000) normalizeCache.clear();
      normalizeCache.set(raw, out);
    }
    return out;
  };
  // Même règle que le Dashboard (DashboardLogic.opeKey) : « OPE 001 », « ope001 » et « OPE001 » désignent la même ligne.
  const opeKey = value => text(value).toUpperCase().replace(/\s+/g, '');
  // Une ligne OPE « sans numéro » : N° OPE vide, ou le libellé d'attente que le widget montre à sa place (« N° à venir · structure », voir CoreUtils.opeLabel ; 08/12/2026, Antoine : l'OPE 1 temporaire
  // d'un nouveau projet, créée pour définir le budget, est « N° à venir · Service … »). Écrit tel quel dans N_OPE, ce libellé n'est pas un numéro non plus.
  const noOpeNumber = value => !opeKey(value) || /^n\s*[°º˚]?\s*a\s*venir\b/.test(text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());
  const near = (a, b, tolerance = MONEY_TOLERANCE) => Math.abs(a - b) <= tolerance;
  const refListIds = value => (Array.isArray(value) ? value.filter(item => typeof item === 'number' || (typeof item === 'string' && item !== 'L' && item !== '')).map(Number) : []);
  const isEmptyRef = value => !value || value === 0 || (Array.isArray(value) && refListIds(value).length === 0);
  const isEmptyDate = value => value == null || value === '' || value === 0;
  const pushTo = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
  const unique = list => Array.from(new Set(list));
  const sum = (list, pick) => list.reduce((total, item) => total + (toNumber(pick(item)) || 0), 0);

  function bigrams(value) {
    const padded = ' ' + value + ' ', grams = new Map();
    for (let i = 0; i < padded.length - 1; i++) { const gram = padded.slice(i, i + 2); grams.set(gram, (grams.get(gram) || 0) + 1); }
    return grams;
  }
  // Coefficient de Dice sur les bigrammes (0 à 1) ; les deux textes sont déjà normalisés.
  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const ga = bigrams(a), gb = bigrams(b);
    let common = 0, total = 0;
    ga.forEach((count, gram) => { total += count; if (gb.has(gram)) common += Math.min(count, gb.get(gram)); });
    gb.forEach(count => { total += count; });
    return total ? (2 * common) / total : 0;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 1. Journal d'envois -> une version par ligne de financement
  // ---------------------------------------------------------------------------------------------------------------

  // Clé d'une ligne : N° OPE + financeur + ligne budgétaire (à confirmer par Antoine sur le vrai export).
  // Une ligne = un projet sur une OPE pour un financeur et une ligne budgétaire. Le projet est dans la clé : une OPE RH est partagée par de nombreux
  // projets (Antoine, 26/11), qui ont le même financeur et la même ligne budgétaire ; sans lui, une seule de leurs lignes survivait (la dernière lue).
  const lineKeyOf = row => [opeKey(row.N_OPE), normalize(row.Projet), normalize(row.Financeur), normalize(row.Ligne_budgetaire)].join('|');

  // Le journal grossit à chaque envoi : on garde la dernière version de chaque ligne (plus grand id, comme la synthèse Grist).
  // Une ligne sans N° OPE n'est pas rattachable : elle est comptée à part.
  // `bare` : les lignes SANS N° OPE (un projet d'UB Invest sans financement : le script d'export lui garde une ligne, N° OPE vide). L'import ne les traite pas (rien à rattacher par N° OPE), mais le contrôle de
  // gestion les montre : un dossier de l'export n'est jamais absorbé en silence (Antoine, 08/12/2026 : « dans UB Invest j'ai 4 projets, la vue en montre 3, sans message »).
  function latestVersions(rows) {
    const byKey = new Map(), bareByKey = new Map();
    let ignored = 0;
    (rows || []).forEach(row => {
      const bare = !text(row.N_OPE);
      if (bare) ignored++;
      if (bare && !text(row.Projet)) return;
      const target = bare ? bareByKey : byKey, key = lineKeyOf(row), previous = target.get(key);
      if (!previous || Number(row.id) > Number(previous.id)) target.set(key, row);
    });
    const withKey = map => Array.from(map, ([key, row]) => Object.assign({}, row, { _key: key })).sort((a, b) => Number(a.id) - Number(b.id));
    return { lines: withKey(byKey), bare: withKey(bareByKey), ignored, total: (rows || []).length };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 2. Contrôles de cohérence de l'export
  // ---------------------------------------------------------------------------------------------------------------

  const CHECKS = [
    { id: 'annees', label: 'Somme des années = montant attribué' },
    { id: 'disponible', label: 'Disponible (positionné − consommé) = attribué − consommé, AE et CP, par N° OPE' },
    { id: 'cp-ae', label: 'Consommé CP ≤ consommé AE' },
    { id: 'financeurs', label: 'Financeurs du projet = financeurs de ses lignes' },
    { id: 'ope-projets', label: 'N° OPE partagé par plusieurs projets (information)' },
    { id: 'dates', label: 'Date fin ≥ date début' }
  ];

  const projectKey = row => normalize(row.Projet);
  const splitFinanceurs = value => unique(text(value).split(';').map(normalize).filter(Boolean)).sort();

  // Renvoie les écarts trouvés ({level: 'error'|'warn', check, ope, project, message}) ; 'error' exclut la ligne de l'import.
  function checkLines(lines) {
    const issues = [];
    const add = (level, check, line, message) => issues.push({ level, check, key: line && line._key, ope: line ? text(line.N_OPE) : '', project: line ? text(line.Projet) : '', message });
    const money = n => FR_NUMBER.format(Math.round(n * 100) / 100);
    lines.forEach(line => {
      if (!text(line.Projet)) { add('error', 'projet-vide', line, 'Ligne sans titre complet de projet'); return; }
      const attribue = toNumber(line.Montant_attribue);
      const years = YEAR_COLUMNS.map(col => toNumber(line[col])).filter(v => v != null);
      if (attribue != null && years.length) {
        const total = years.reduce((a, b) => a + b, 0);
        if (!near(total, attribue)) add('warn', 'annees', line, `Somme des années ${money(total)} ≠ montant attribué ${money(attribue)}`);
      }
      const ae = toNumber(line.Consomme_AE), cp = toNumber(line.Consomme_CP);
      if (ae != null && cp != null && cp > ae + MONEY_TOLERANCE) add('warn', 'cp-ae', line, `Consommé CP ${money(cp)} > consommé AE ${money(ae)}`);
      const start = toNumber(line.Date_debut), end = toNumber(line.Date_fin);
      if (start != null && end != null && end < start) add('warn', 'dates', line, 'Date de fin avant la date de début');
    });
    // Disponible (04/12/2026, Antoine : « d'où vient les 5 840 de disponible alors que 75 000 AE et CP ? » ; audit M10 du 17/12 : c'est une valeur du SCRIPT, jamais dite « d'UB Invest ») : le script d'export calcule le disponible d'une OPE sur le montant POSITIONNÉ dans UB Invest
    // (positionné − consommé, cumulé sur tous les exercices), pas sur l'attribué. Le consommé et le disponible valent pour tout le N° OPE (ils se répètent sur chacune de ses lignes d'export) : on les compare
    // à l'attribué de TOUTES les lignes du N° OPE (plusieurs financeurs = plusieurs lignes), une fois par OPE, sur la ligne la plus récente. Le message donne le positionné déduit (consommé + disponible).
    const byOpe = new Map();
    lines.forEach(line => { if (text(line.N_OPE) && text(line.Projet)) pushTo(byOpe, opeKey(line.N_OPE), line); });
    byOpe.forEach(group => {
      const attributed = group.map(line => toNumber(line.Montant_attribue)).filter(v => v != null);
      if (!attributed.length) return;
      const attribue = attributed.reduce((a, b) => a + b, 0), last = group[group.length - 1];
      const found = [['AE', 'Consomme_AE', 'Disponible_AE'], ['CP', 'Consomme_CP', 'Disponible_CP']].map(([label, consumed, available]) => {
        const c = toNumber(last[consumed]), d = toNumber(last[available]);
        return c != null && d != null && !near(attribue - c, d) ? { label, c, d } : null;
      }).filter(Boolean);
      if (!found.length) return;
      const same = found.length === 2 && near(found[0].d, found[1].d) && near(found[0].c, found[1].c);
      (same ? [{ label: 'AE et CP', c: found[0].c, d: found[0].d }] : found).forEach(({ label, c, d }) => {
        add('warn', 'disponible', last, `Disponible ${label} ${money(d)} ≠ attribué − consommé (${money(attribue - c)}) : calculé par le script, pas donné par UB Invest (positionné − consommé), soit ${money(c + d)} positionnés pour ${money(attribue)} attribués`);
      });
    });
    const byProject = new Map();
    lines.forEach(line => { if (text(line.Projet)) pushTo(byProject, projectKey(line), line); });
    byProject.forEach(group => {
      const first = group[0];
      // Plus de contrôle « parts du projet = 100 % » (audit M10, 17/12/2026, avis du fil expert) : la part est CALCULÉE par le script d'export (montant attribué ÷ total du projet), elle fait 1 par construction ; la contrôler
      // n'aurait jamais rien dit, et la présenter comme une donnée d'UB Invest serait faux (R1). La colonne `Part_du_projet` reste lisible telle quelle, sans valeur de contrôle.
      const declared = splitFinanceurs(first.Financeurs_du_projet), actual = unique(group.map(line => normalize(line.Financeur)).filter(Boolean)).sort();
      if (declared.length && JSON.stringify(declared) !== JSON.stringify(actual)) add('warn', 'financeurs', first, `Financeurs du projet « ${text(first.Financeurs_du_projet)} » ≠ ceux de ses lignes (${unique(group.map(l => text(l.Financeur))).join(', ')})`);
    });
    const projectsOfOpe = new Map();
    lines.forEach(line => { if (text(line.Projet) && text(line.N_OPE)) pushTo(projectsOfOpe, opeKey(line.N_OPE), line); }); // sans N° OPE : aucun partage possible
    // Une OPE portée par plusieurs projets est normale (OPE RH : une par programme pour de nombreux projets, Antoine 26/11) : simple information,
    // les lignes restent dans l'import et chaque projet garde la sienne.
    projectsOfOpe.forEach(group => {
      const names = unique(group.map(projectKey));
      if (names.length > 1) add('warn', 'ope-projets', group[0], `Le N° OPE ${text(group[0].N_OPE)} est partagé par ${names.length} projets dans UB Invest (normal pour une OPE RH) : ${unique(group.map(l => text(l.Projet))).slice(0, 4).join(' / ')}${names.length > 4 ? '…' : ''}`);
    });
    return issues;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 3. Projets de l'export (regroupement des lignes par nom de projet)
  // ---------------------------------------------------------------------------------------------------------------

  function mostCommon(list) {
    const counts = new Map();
    list.forEach(item => counts.set(item, (counts.get(item) || 0) + 1));
    return Array.from(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }

  // Montants d'un N° OPE à partir de ses lignes d'export (dernières versions) : voir AMOUNT_COLUMNS. Une valeur absente de l'export n'est pas
  // renvoyée (rien à écrire). `conflict` signale des lignes qui ne donnent pas le même consommé ou disponible pour le même N° OPE.
  const SHARED_AMOUNTS = ['Consomme_AE', 'Consomme_CP', 'Disponible_AE', 'Disponible_CP'];
  function aggregateOpe(lines) {
    const rows = (lines || []).slice().sort((a, b) => Number(a.id) - Number(b.id));
    const out = { conflict: false };
    if (!rows.length) return out;
    const latest = rows[rows.length - 1];
    const total = id => { const values = rows.map(r => toNumber(r[id])).filter(v => v != null); return values.length ? values.reduce((a, b) => a + b, 0) : null; };
    const newest = id => { for (let i = rows.length - 1; i >= 0; i--) { const v = toNumber(rows[i][id]); if (v != null) return v; } return null; };
    const put = (id, value) => { if (value != null && value !== '') out[id] = value; };
    put('Montant_attribue', total('Montant_attribue'));
    YEAR_COLUMNS.forEach(id => put(id, total(id)));
    SHARED_AMOUNTS.forEach(id => {
      put(id === 'Consomme_CP' ? CP_COLUMN : id, newest(id));   // la source s'appelle Consomme_CP, la colonne de Lignes_OPE totalCPConsomme
      const values = rows.map(r => toNumber(r[id])).filter(v => v != null);
      if (values.length > 1 && values.some(v => !near(v, values[0]))) out.conflict = true;
    });
    const ends = rows.map(r => toNumber(r.Date_fin)).filter(v => v != null);
    put('Date_fin_OPE', ends.length ? Math.max(...ends) : null);
    const opens = rows.map(r => toNumber(r.Date_debut)).filter(v => v != null);
    put('Date_ouverture_OPE', opens.length ? Math.min(...opens) : null);
    const seconds = lotSeconds(latest.Lot) || toNumber(latest.Exporte_le);
    put('Date_maj_conso', seconds ? Math.floor(seconds / 86400) * 86400 : null);
    return out;
  }

  // Libellé et ligne budgétaire d'un N° OPE : le dernier texte renseigné de ses lignes d'export (dernières versions) ; un texte absent n'est pas renvoyé (l'import ne vide jamais une colonne).
  function infoOfOpe(lines) {
    const rows = (lines || []).slice().sort((a, b) => Number(a.id) - Number(b.id)), out = {};
    INFO_COLUMNS.forEach(col => {
      for (let i = rows.length - 1; i >= 0; i--) { const value = text(rows[i][INFO_SOURCE[col.id]]); if (value) { out[col.id] = value; break; } }
    });
    return out;
  }

  // Décisions d'une OPE (colonne « Détail des décisions » de l'export) : [{ number, date (secondes ou null), amount (attribué), status }], de la plus
  // ancienne à la plus récente. La première est la décision initiale, les suivantes sont des réattributions ou des prolongations. Une valeur
  // illisible ou absente donne une liste vide (pas de regroupement, jamais d'erreur).
  function parseDecisions(value) {
    const raw = text(value);
    if (!raw) return [];
    let data;
    try { data = JSON.parse(raw); } catch (error) { return []; }
    if (!Array.isArray(data)) return [];
    const timeOf = item => (item.date == null ? Infinity : item.date);
    return data.filter(item => item && typeof item === 'object' && !Array.isArray(item))
      .map(item => ({ number: text(item.n), date: unixOfIso(item.d), amount: toNumber(item.a) || 0, status: text(item.s) }))
      .sort((a, b) => (timeOf(a) === timeOf(b) ? 0 : timeOf(a) < timeOf(b) ? -1 : 1) || a.number.localeCompare(b.number, 'fr', { numeric: true }));
  }
  const DECISION_KINDS = { re: 'Réattribution', pro: 'Prolongation', ign: 'Ignorer' };
  // Nature proposée pour une décision qui suit la première : de l'argent en plus = réattribution ; accepté sans montant = prolongation (à qualifier) ;
  // pas accepté (refusé, en cours) = rien à signaler.
  function decisionKind(decision) {
    if (decision.amount > 0) return 're';
    return normalize(decision.status).split(' ').includes('accepte') ? 'pro' : 'ign';
  }

  // Commentaire finance d'un N° OPE : le texte de chacune de ses lignes d'export (une par financeur), sans doublon ; précédé du financeur quand ils en disent plusieurs.
  function commentOfOpe(lines) {
    const byText = new Map();
    lines.forEach(l => { const t = text(l.Commentaire_financement); if (t) { if (!byText.has(t)) byText.set(t, []); const f = text(l.Financeur); if (f && !byText.get(t).includes(f)) byText.get(t).push(f); } });
    if (!byText.size) return '';
    if (byText.size === 1) return Array.from(byText.keys())[0];
    return Array.from(byText, ([t, financeurs]) => (financeurs.length ? financeurs.join(', ') + ' : ' : '') + t).join('\n');
  }
  // Commentaire d'un projet (colonne de Projets) : celui de son OPE s'il n'en a qu'une, sinon un bloc par OPE commentée, précédé de son N° OPE.
  function commentOfProject(opes) {
    const withText = opes.filter(o => o.comment);
    if (!withText.length) return '';
    if (opes.length === 1) return withText[0].comment;
    return withText.map(o => `${o.ope} : ${o.comment}`).join('\n\n');
  }
  function groupProjects(lines, issues) {
    const blockedOpe = new Map();
    (issues || []).filter(issue => issue.level === 'error' && issue.check === 'ope-projets').forEach(issue => blockedOpe.set(opeKey(issue.ope), issue.message));
    const groups = new Map(), orphans = [];
    lines.forEach(line => { if (text(line.Projet)) pushTo(groups, projectKey(line), line); else orphans.push(line); });
    // Une OPE partagée par plusieurs projets : ses montants valent pour l'OPE entière (somme des lignes de tous les projets), pas pour un seul projet.
    const linesOfOpe = new Map();
    groups.forEach(group => group.forEach(line => { if (text(line.N_OPE)) pushTo(linesOfOpe, opeKey(line.N_OPE), line); })); // une ligne sans N° OPE n'est partagée avec personne
    const sharedOpes = new Map();
    linesOfOpe.forEach((list, key) => { const n = unique(list.map(projectKey)).length; if (n > 1) sharedOpes.set(key, n); });
    const entries = Array.from(groups, ([key, group]) => {
      const opeMap = new Map();
      group.forEach(line => {
        const k = opeKey(line.N_OPE);
        if (!opeMap.has(k)) opeMap.set(k, { key: k, ope: text(line.N_OPE), structures: [], lines: [] });
        const ope = opeMap.get(k);
        ope.lines.push(line);
        if (text(line.Structure)) ope.structures.push(text(line.Structure));
      });
      const opes = Array.from(opeMap.values()).map(ope => {
        const starts = ope.lines.map(l => toNumber(l.Date_debut)).filter(v => v != null);
        return Object.assign(ope, {
          structure: mostCommon(ope.structures), structureCount: unique(ope.structures).length, etablissement: mostCommon(ope.lines.map(l => text(l.Etablissement)).filter(Boolean)),
          financeur: mostCommon(ope.lines.map(l => text(l.Financeur)).filter(Boolean)), innovations: ope.lines.some(l => normalize(l.Financeur) === 'innovations'),
          bailleurs: financeurNames(sharedOpes.has(ope.key) ? linesOfOpe.get(ope.key) : ope.lines),
          dateDebut: starts.length ? Math.min(...starts) : null, shared: sharedOpes.has(ope.key), sharedBy: sharedOpes.get(ope.key) || 1,
          amounts: aggregateOpe(sharedOpes.has(ope.key) ? linesOfOpe.get(ope.key) : ope.lines), infos: infoOfOpe(sharedOpes.has(ope.key) ? linesOfOpe.get(ope.key) : ope.lines),
          decisions: ope.lines.flatMap(l => parseDecisions(l.Detail_decisions)), comment: commentOfOpe(ope.lines)
        });
      });
      const starts = group.map(l => toNumber(l.Date_debut)).filter(v => v != null), ends = group.map(l => toNumber(l.Date_fin)).filter(v => v != null);
      const blocked = opes.map(o => blockedOpe.get(o.key)).find(Boolean) || '';
      return {
        key, name: mostCommon(group.map(l => text(l.Projet))), lines: group, opes,
        description: mostCommon(group.map(l => text(l.Description_du_projet)).filter(Boolean)), comment: commentOfProject(opes),
        programme: mostCommon(group.map(l => text(l.Programme)).filter(Boolean)), programmes: unique(group.map(l => text(l.Programme)).filter(Boolean)),
        financeurs: unique(group.map(l => text(l.Financeur)).filter(Boolean)), bailleurs: financeurNames(group), decisions: unique(group.map(l => text(l.N_decision)).filter(Boolean)),
        dateDebut: starts.length ? Math.min(...starts) : null, dateFin: ends.length ? Math.max(...ends) : null,
        attribue: sum(group, l => l.Montant_attribue), consommeAE: sum(group, l => l.Consomme_AE), consommeCP: sum(group, l => l.Consomme_CP),
        blocked
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return { entries, orphans };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 4. Contexte Grist et rapprochement
  // ---------------------------------------------------------------------------------------------------------------

  // Acronyme « passe-partout » (30/11/2026, Antoine : la ligne #155 « Projet 24 heures de l'innovation X Keolis » était rapprochée de « NomProjetTest » à 90 %, parce que
  // l'acronyme du projet test est « [projet] » et que le mot « projet » est dans le nom de l'export) : un acronyme entre crochets (modèle non rempli) ou réduit à un mot
  // courant ne désigne aucun projet, il ne sert donc jamais à rapprocher. Le projet reste retrouvé par ses N° OPE, ses N° de décision ou son nom.
  const GENERIC_ACRONYMS = new Set(['projet', 'test', 'nom', 'nom projet', 'acronyme', 'exemple', 'sans nom', 'a definir', 'tbd', 'xxx']);
  const isGenericAcronym = raw => /^\s*\[[^\]]*\]\s*$/.test(text(raw)) || GENERIC_ACRONYMS.has(normalize(raw));

  // Type de projet (30/11/2026, Antoine : « un projet pourra avoir plusieurs lignes avec le même nom, lors d'une réattribution ou d'une prolongation ; il faudra bien
  // prendre en compte la case type partout ») : Projets.Type_projet (Projet par défaut, Ingénierie création / renouvellement, Réattribution, Prolongation, MyPhD+). Une
  // réattribution ou une prolongation est une ligne de plus du même projet : ce n'est PAS un doublon, elle n'est jamais fusionnée avec la ligne initiale. `typeTag` est le
  // libellé montré à côté du nom pour les distinguer (vide pour un « Projet » ordinaire) ; une ligne « dérivée » ne passe jamais avant la ligne initiale à égalité de nom.
  // Commentaires saisis depuis le panneau de revue (30/11/2026, Antoine : « pouvoir ajouter un commentaire, par exemple sur la ligne OPE dans ma cellule commentaire OPE ») : celui de la
  // ligne OPE (colonne de Projets `Commentaire_ligne_OPE`, `_2` à `_4` pour les rangs 2 à 4) et celui du suivi du projet (`comentaire_general_Suivi_projet`). Ils sont à l'équipe : jamais
  // mélangés avec le commentaire importé d'UB Invest (colonne `Commentaire_financement_UB_Invest`). La saisie est un choix du brouillon (`edits`), écrite à « Écrire ».
  const PROJECT_COMMENT_COLUMN = 'comentaire_general_Suivi_projet';
  const opeCommentColumn = rank => (global.CoreOpes ? global.CoreOpes.commentColumn(rank) : (rank > 1 ? 'Commentaire_ligne_OPE_' + rank : 'Commentaire_ligne_OPE'));
  // Correspondances retenues (04/12/2026, Antoine : « SPARK se mappe sur SPARK-Bordeaux : est-ce que l'outil peut le retenir ? ») : les noms que l'export donne à un programme, une structure ou une
  // instance de Grist sont dans une colonne de cet élément (`Noms_UB_Invest`, « SPARK ; SPARK Bordeaux »), créée par le widget. Voir import-correspondances-logic.js.
  const ALIAS_COLUMN = 'Noms_UB_Invest';
  // « C'est le même projet » (Antoine, 10/12/2026 : « j'ai cliqué sur c'est le même projet et la ligne passe au ✓ alors que les acronymes diffèrent ») : relier un dossier sans N° OPE à un projet de Grist n'est PAS accepter que
  // leurs acronymes diffèrent. Deux faits, deux colonnes de Projets : `Dossiers_UB_Invest` = « ce nom d'UB Invest est ce projet » (le dossier est retrouvé ; l'écart d'acronyme reste à trancher) ; `Noms_UB_Invest` =
  // « et cet acronyme différent me convient » (« Garder Grist » : plus d'alerte). Un nom de `Noms_UB_Invest` relie aussi (rien à re-relier).
  const LINK_COLUMN = 'Dossiers_UB_Invest';
  const linkColumnDef = () => ({
    id: LINK_COLUMN, label: 'Dossiers UB Invest', type: 'Text', isFormula: false,
    description: 'Les noms de dossiers d\'UB Invest que tu as reliés à ce projet (« C\'est le même projet »), séparés par « ; ». Le dossier est retrouvé sans qu\'on te le redemande ; l\'écart d\'acronyme reste à trancher (« Garder Grist » le retient dans « Noms UB Invest »).'
  });
  const aliasesOf = row => text(row && row[ALIAS_COLUMN]).split(/[;\n]+/).map(item => item.trim()).filter(Boolean);
  const linksOf = row => text(row && row[LINK_COLUMN]).split(/[;\n]+/).map(item => item.trim()).filter(Boolean);
  const aliasFields = row => { const aliases = aliasesOf(row), links = linksOf(row); return { aliases, aliasText: text(row && row[ALIAS_COLUMN]), aliasN: unique(aliases.map(normalize).filter(Boolean)), links, linkText: text(row && row[LINK_COLUMN]), linkN: unique(links.map(normalize).filter(Boolean)) }; };
  const opeCommentKey = (rowKey, opeKey) => `${rowKey}|oc|${opeKey}`;
  const projectCommentKey = rowKey => `${rowKey}|pc`;
  const trimEnd = value => text(value).replace(/\s+$/g, '');
  const PARENT_COLUMN = 'Projet_Parent_le_cas_echeant_'; // colonne Ref:Projets du Grist d'Antoine : la ligne mère d'une prolongation ou d'une réattribution
  const TYPE_LABELS = { 'projet': '', 'ingenierie_creation': 'Ingénierie création', 'ingenierie_renouvellement': 'Ingénierie renouvellement', 'reattribution': 'Réattribution', 'prolongation': 'Prolongation', 'myphd+': 'MyPhD+', 'arret': 'Arrêt' }; // « Arret » (15/12/2026) : projet fils créé à l'arrêt d'un projet ; typeKey ôte l'accent
  const DERIVED_TYPES = ['reattribution', 'prolongation'];
  const typeKey = value => text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const typeTag = value => { const key = typeKey(value); return !key ? '' : (key in TYPE_LABELS ? TYPE_LABELS[key] : text(value)); };
  const isDerivedType = value => DERIVED_TYPES.includes(typeKey(value));
  const DEFAULT_TYPE_CHOICES = ['Projet', 'Ingenierie_creation', 'Ingenierie_renouvellement', 'reattribution', 'prolongation', 'myphd+', 'Arret'];
  // Libellé d'une valeur du Choice dans une liste : « Projet » est la ligne initiale ; les autres valeurs ont leur libellé lisible.
  const typeOptionLabel = value => (typeKey(value) === 'projet' ? 'Projet (ligne initiale)' : (typeTag(value) || text(value)));
  function buildContext({ projets, lignes, programmes, structures, isFormula, hasColumn, statusChoices, typeChoices, rankMode, withAmounts, withInfo, withTexts, withBailleur, withShare, projectColumns, grandsProgrammes, seances, instanceTypes, withInstance, decisions, withDecisions }) {
    const ligneIdsByKey = new Map(), ligneById = new Map(), projectsByLigne = new Map(), slotsByProject = new Map();
    (lignes || []).forEach(ligne => { ligneById.set(Number(ligne.id), ligne); const k = opeKey(ligne.N_OPE); if (k) pushTo(ligneIdsByKey, k, Number(ligne.id)); });
    const projectById = new Map();
    const projects = (projets || []).map(project => {
      projectById.set(Number(project.id), project);
      // Les lignes OPE d'un projet sont dans ses quatre rangs, pas seulement dans Ligne_OPE (un N° OPE rangé en OPE 2 doit retrouver son projet).
      const slots = slotRanks().map(rank => ({ rank, column: slotColumn(rank), ids: refListIds(project[slotColumn(rank)]) }));
      slotsByProject.set(Number(project.id), slots);
      unique(slots.flatMap(slot => slot.ids)).forEach(id => pushTo(projectsByLigne, id, Number(project.id)));
      const acronyme = text(project.Acronyme), name = text(project.Projet);
      return {
        id: Number(project.id), name, acronyme, label: acronyme || name || `Projet #${project.id}`,
        nName: normalize(name), nAcr: isGenericAcronym(acronyme) ? '' : normalize(acronyme),
        // Les noms que l'export donne à ce projet, RETENUS (Antoine, 07/12/2026 : « Garder » un acronyme volontairement différent) : colonne Noms_UB_Invest de Projets.
        ...aliasFields(project),
        type: text(project.Type_projet), typeTag: typeTag(project.Type_projet), derived: isDerivedType(project.Type_projet),
        parentId: isEmptyRef(project[PARENT_COLUMN]) || Array.isArray(project[PARENT_COLUMN]) ? 0 : Number(project[PARENT_COLUMN]) || 0, // « rattaché à » (04/12/2026) : le projet de Grist dont celui-ci est une ligne de plus
        decisionText: opeKey(`${text(project.numero_descisions_OLD)} ${text(project.prolongation_numeroDecisionInitial)}`)
      };
    });
    // Grands programmes (le bailleur) : { id, name, n } ; le rapprochement lit le nom et l'acronyme.
    // 07/12/2026 (Antoine : « c'est qui le truc de MESRI non noté ? ») : un financeur absent de la table se règle depuis l'import (l'ajouter aux Grands programmes, ou le rattacher à l'un d'eux : le
    // rapprochement est alors retenu dans la colonne Noms_UB_Invest de Grands programmes) ; `nameColumn` = la colonne où écrire le nom d'un grand programme ajouté, `own` = ses noms propres (nom, acronyme).
    const grands = { list: [], byN: new Map(), byId: new Map(), nameColumn: ['Nom', 'Grands_Programmes', 'Acronymes', 'Acronyme'].find(col => (grandsProgrammes || []).some(row => text(row[col]))) || 'Nom' };
    (grandsProgrammes || []).forEach(row => {
      const name = text(row.Nom) || text(row.Grands_Programmes) || text(row.Acronymes) || text(row.Acronyme);
      if (!name || !Number(row.id)) return;
      const item = Object.assign({ id: Number(row.id), name, n: normalize(name) }, aliasFields(row));
      item.own = unique([item.n, normalize(row.Acronymes || row.Acronyme)].filter(Boolean));
      grands.list.push(item); grands.byId.set(item.id, item);
    });
    grands.list.forEach(item => { if (!grands.byN.has(item.n)) grands.byN.set(item.n, item); });
    (grandsProgrammes || []).forEach(row => { const acr = normalize(row.Acronymes || row.Acronyme), item = grands.byId.get(Number(row.id)); if (acr && item && !grands.byN.has(acr)) grands.byN.set(acr, item); });
    const programmeList = (programmes || []).map(p => Object.assign({ id: Number(p.id), label: text(p.Programme), n: normalize(p.Programme) }, aliasFields(p))).filter(p => p.label);
    const structureList = (structures || []).map(s => {
      const own = unique([s.Acronyme, s.Nom_Complet, s.Nom_Complet_clean].map(normalize).filter(Boolean)), alias = aliasFields(s);
      return Object.assign({ id: Number(s.id), label: text(s.Acronyme) || text(s.Nom_Complet), full: text(s.Nom_Complet), own, names: unique(own.concat(alias.aliasN)) }, alias);
    }).filter(s => s.label);
    // Le programme de chaque projet (07/12/2026, Antoine : « indiquer en plus des projets leur programme à chaque fois que l'on mentionne un projet ») : lu une fois ici, repris partout où un projet est nommé.
    const programmeLabels = new Map(programmeList.map(item => [item.id, item.label]));
    projects.forEach(item => { const ref = projectById.get(item.id).Programme; item.programme = !isEmptyRef(ref) && !Array.isArray(ref) ? (programmeLabels.get(Number(ref)) || '') : ''; });
    return {
      withAmounts: !!withAmounts, withInfo: !!withInfo, withShare: !!withShare, withTexts: !!withTexts, withBailleur: !!withBailleur && grands.list.length > 0, grands, ligneIdsByKey, ligneById, projectsByLigne, slotsByProject, rankMode: RANK_MODES.includes(rankMode) ? rankMode : DEFAULT_RANK_MODE, projects, projectById, programmeList, structureList,
      programmeById: new Map(programmeList.map(p => [p.id, p])), structureById: new Map(structureList.map(s => [s.id, s])),
      statusChoices: statusChoices || [], // liste de choix de Projets.Statut_operationnel_projet (vide = inconnue : aucun contrôle)
      typeChoices: typeChoices && typeChoices.length ? typeChoices : DEFAULT_TYPE_CHOICES, // valeurs du Choice Projets.Type_projet (celles de Grist ; à défaut, les valeurs connues)
      isFormula: isFormula || (() => false), hasColumn: hasColumn || (() => true),
      // Les colonnes de Projets que Grist connaît (« sans masse ») : le schéma quand il est lisible, sinon celles de la table lue ; `null` = inconnu (alors `hasColumn` répond).
      projectColumns: typeof projectColumns === 'function' ? projectColumns : () => null,
      canRename: !isFormula || !isFormula('Programmes', 'Programme'), // le libellé d'un programme peut être réécrit tant que sa colonne n'est pas une formule
      instance: buildInstanceContext({ seances, instanceTypes, withInstance, hasColumn, decisions, withDecisions })
    };
  }

  // OPE partagée : portée par plusieurs projets dans l'export, ou déclarée « RH » dans Grist (Lignes_OPE.Type_ligne_OPE).
  const isSharedOpe = (ope, ctx) => !!ope.shared || (ctx.ligneIdsByKey.get(ope.key) || []).some(id => { const ligne = ctx.ligneById.get(id); return !!ligne && text(ligne.Type_ligne_OPE) === 'RH'; });
  const candidateOf = (project, score, why) => ({ id: project.id, label: project.label, name: project.name, type: project.typeTag || '', programme: project.programme || '', score, why });
  // Ce que ImportRattachements (rattachements des lignes de Grist à leur projet d'UB Invest) emprunte à ce fichier ; une fonction, pour que les constantes définies plus bas existent à l'appel.
  const rattachHelpers = () => ({ normalize, nameScore, MIN_SIMILARITY, isSharedOpe, programmeLabelOf, isoOfUnix, isEmptyRef, seanceDateOf, SEANCE_COLUMN });

  // Deux noms qui ne diffèrent que par une année ne sont pas le même projet (04/12/2026, Antoine : « j'ai des lignes OPE ajoutées par l'import par erreur sur ce projet » : OPE-2024-0425,
  // OPE-2025-0024 et OPE-2024-0747 étaient rangées dans « Programmation 2027 - formation innovation », dont l'OPE 1 est « N° à venir »). « Programmation 2024 - formation innovation » et
  // « Programmation 2027 - … » ne diffèrent que d'un chiffre : le coefficient des bigrammes les trouvait proches à 90 %, l'import proposait « nom proche », et une confirmation (ou la correction
  // d'une case de la ligne, qui vaut accord sur la piste) rangeait les OPE de l'export dans le mauvais projet. Une programmation, un appel, une édition par année sont des projets distincts :
  // quand les deux noms portent des nombres (2024, 2027, 24…) et qu'aucun des deux jeux de nombres n'est inclus dans l'autre, la ressemblance des lettres ne compte plus. Un nom sans nombre d'un
  // côté, ou les mêmes nombres des deux côtés, se rapprochent comme avant ; le choix explicite d'une personne (« Autre projet… ») n'est jamais empêché.
  const numbersIn = value => unique((String(value || '').match(/\d+/g) || []).map(n => String(Number(n))));
  function differByNumbers(a, b) {
    const na = numbersIn(a), nb = numbersIn(b);
    return !!na.length && !!nb.length && !na.every(n => nb.includes(n)) && !nb.every(n => na.includes(n));
  }
  const NUMBER_CLASH_SCORE = 0.3; // sous MIN_CANDIDATE : la piste n'est même pas listée
  const diceNames = (a, b) => (differByNumbers(a, b) ? Math.min(dice(a, b), NUMBER_CLASH_SCORE) : dice(a, b));

  // Ressemblance entre le nom d'un projet de l'export (déjà normalisé) et un projet de Grist : par son nom, ou par son acronyme.
  function nameScore(name, project) {
    let score = 0, why = '';
    if (project.nName) { const s = name === project.nName ? 1 : diceNames(name, project.nName); if (s > score) { score = s; why = s === 1 ? 'même titre complet' : 'titre complet proche'; } }
    if (name && ((project.aliasN || []).includes(name) || (project.linkN || []).includes(name))) { score = 1; why = 'nom UB Invest retenu'; } // correspondance retenue : ce nom d'export EST ce projet
    if (project.nAcr) {
      const whole = (' ' + name + ' ').includes(' ' + project.nAcr + ' ') && project.nAcr.length >= 3;
      const s = name === project.nAcr ? 1 : (whole ? 0.9 : diceNames(name, project.nAcr));
      if (s > score) { score = s; why = name === project.nAcr ? 'même acronyme' : (whole ? 'acronyme dans le titre complet' : 'acronyme proche'); }
    }
    return { score, why };
  }

  // Les projets de la même ligne OPE partagée (01/12/2026, Antoine : « pour bien séparer les postes RH dont les noms sont proches, base-toi sur la ligne OPE : une ligne OPE RH par programme »).
  // Une OPE RH est partagée par tous les postes d'un programme : elle ne désigne pas UN projet (rung 1), mais elle dit DANS QUEL PROGRAMME chercher. Les projets de Grist qui la portent forment
  // le « pool » ; un projet qui porte une AUTRE ligne OPE RH sans porter celles de l'export est d'un autre programme : il n'est plus proposé (un poste de même nom ailleurs n'est pas celui-ci).
  // Sans ligne partagée dans Grist (ou sans projet qui la porte), rien ne change.
  function opePool(entry, ctx) {
    const shared = entry.opes.filter(ope => isSharedOpe(ope, ctx));
    const lineIds = new Set(shared.flatMap(ope => ctx.ligneIdsByKey.get(ope.key) || [])), ids = new Set();
    lineIds.forEach(lineId => (ctx.projectsByLigne.get(lineId) || []).forEach(projectId => ids.add(projectId)));
    if (!ids.size) return null;
    const rhLinesOf = project => (ctx.slotsByProject.get(project.id) || []).flatMap(slot => slot.ids).filter(id => { const ligne = ctx.ligneById.get(id); return !!ligne && text(ligne.Type_ligne_OPE) === 'RH'; });
    return { ids, lineIds, opes: unique(shared.map(ope => ope.ope)), has: project => ids.has(project.id), excludes: project => !ids.has(project.id) && rhLinesOf(project).some(id => !lineIds.has(id)) };
  }

  // Résultat : { status: 'sure' | 'maybe' | 'new' | 'conflict', rung, projectId, candidates, reason }
  function matchEntry(entry, ctx) {
    if (entry.blocked) return { status: 'blocked', rung: 0, projectId: null, candidates: [], reason: entry.blocked };
    // 1. N° OPE déjà rattaché à un projet
    // Une OPE partagée par plusieurs projets (OPE RH) ne désigne aucun projet en particulier : elle ne sert pas à retrouver le projet.
    const byOpe = new Map();
    entry.opes.filter(ope => !isSharedOpe(ope, ctx)).forEach(ope => (ctx.ligneIdsByKey.get(ope.key) || []).forEach(ligneId => (ctx.projectsByLigne.get(ligneId) || []).forEach(projectId => pushTo(byOpe, projectId, ope.ope))));
    if (byOpe.size === 1) {
      const [projectId, opes] = Array.from(byOpe)[0], project = ctx.projectById.get(projectId);
      return { status: 'sure', rung: 1, projectId, candidates: [candidateOf(ctx.projects.find(p => p.id === projectId), 1, 'N° OPE')], reason: `N° OPE ${unique(opes).join(', ')} déjà dans ce projet`, project };
    }
    if (byOpe.size > 1) {
      const candidates = Array.from(byOpe.keys()).map(id => candidateOf(ctx.projects.find(p => p.id === id), 1, 'N° OPE'));
      // 04/12/2026 (Antoine : « les deux postes de technicien sont en fait rattachés au projet « Fab Lab Coh@bit » d'UB Invest ») : plusieurs lignes de Grist sur la même OPE ne sont plus « à trancher » quand elles
      // forment une famille (parents écrits) ou que l'une porte le nom de l'export : c'est le chef de file, les autres lui seront rattachées (voir ImportRattachements).
      const R = global.ImportRattachements, chief = R ? R.familyChief(Array.from(byOpe.keys()), entry, ctx, rattachHelpers()) : null;
      if (chief) {
        const picked = ctx.projects.find(p => p.id === chief.id), opes = unique(Array.from(byOpe.values()).flat()).join(', ');
        const reason = chief.exact ? `N° OPE ${opes} porté par ${byOpe.size} lignes de Grist : celle-ci est le chef de file (${chief.family ? 'les autres lui sont déjà rattachées' : 'elle porte le titre complet d\'UB Invest, les autres lui seront rattachées'})`
          : `N° OPE ${opes} porté par ${byOpe.size} lignes de Grist : celle-ci a le titre complet le plus proche (${Math.round(chief.score * 100)} %)`;
        return { status: chief.exact ? 'sure' : 'maybe', rung: 1, byName: !chief.family, family: true, projectId: chief.id, candidates: [candidateOf(picked, chief.score || 1, chief.family ? 'N° OPE (famille)' : 'N° OPE + titre complet')].concat(candidates.filter(item => item.id !== chief.id)), reason, project: ctx.projectById.get(chief.id) };
      }
      return { status: 'conflict', rung: 1, projectId: null, candidates, reason: 'Les N° OPE de ce projet sont déjà dans plusieurs projets de Grist' };
    }
    // 1 bis. Aucune OPE propre au projet (OPE RH ou partagées seulement) : son nom exact suffit quand TOUTES les OPE de l'export sont déjà dans ce même projet de Grist.
    // 30/11/2026 (Antoine : « 25 projets "à régler" sont apparus d'un coup » après l'écriture de 186) : un projet créé par l'import avec seulement des OPE partagées n'était
    // retrouvé, à la relecture, que par son nom : « à confirmer » alors qu'il venait d'être écrit. Nom exact + OPE déjà rattachées = deux indices, pas un seul.
    if (entry.opes.length) {
      const holds = (project, ope) => (ctx.ligneIdsByKey.get(ope.key) || []).some(id => (ctx.projectsByLigne.get(id) || []).includes(project.id));
      const exactName = normalize(entry.name);
      const holders = exactName ? ctx.projects.filter(p => p.nName && p.nName === exactName && entry.opes.every(ope => holds(p, ope))) : [];
      if (holders.length === 1) {
        return { status: 'sure', rung: 1, byName: true, projectId: holders[0].id, candidates: [candidateOf(holders[0], 1, 'même titre complet + N° OPE')], project: ctx.projectById.get(holders[0].id),
          reason: `Même nom et N° OPE ${unique(entry.opes.map(ope => ope.ope)).join(', ')} (partagé) déjà dans ce projet` };
      }
    }
    const pool = opePool(entry, ctx);
    // 2. N° décision déjà cité par un projet
    const decisions = entry.decisions.map(opeKey).filter(key => key.length >= 5);
    if (decisions.length) {
      let hits = ctx.projects.filter(project => project.decisionText && decisions.some(key => project.decisionText.includes(key)));
      // Plusieurs projets citent ce N° décision : ceux de la même ligne OPE partagée passent d'abord (les postes d'un autre programme sont écartés).
      const citing = hits.length;
      if (pool && citing > 1) {
        const kept = hits.filter(project => !pool.excludes(project)), inPool = kept.filter(pool.has);
        hits = inPool.length ? inPool : kept.length ? kept : hits;
        if (hits.length === 1) return { status: 'sure', rung: 2, projectId: hits[0].id, pool: { opes: pool.opes }, candidates: [candidateOf(hits[0], 1, 'N° décision + ligne OPE')],
          reason: `N° décision ${entry.decisions.join(', ')} cité par ${citing} projets : celui-ci porte la même ligne OPE (${pool.opes.join(', ')})` };
      }
      if (hits.length === 1) return { status: 'sure', rung: 2, projectId: hits[0].id, candidates: [candidateOf(hits[0], 1, 'N° décision')], reason: `N° décision ${entry.decisions.join(', ')} déjà cité par ce projet` };
      if (hits.length > 1) {
        // 30/11/2026 (Antoine : « il est normal qu'un numéro de décision puisse porter sur plusieurs projets, ce n'est pas un souci ») : plusieurs projets qui citent le même N° décision
        // ne sont pas une anomalie. On les départage par le nom (ou l'acronyme) de l'export : si l'un ressemble nettement plus que les autres, c'est lui, sans rien demander ;
        // la confirmation n'est demandée que lorsque le nom ne permet vraiment pas de choisir (aucun ne ressemble, ou plusieurs autant).
        const ranked = hits.map(p => ({ p, s: nameScore(normalize(entry.name), p) })).sort((a, b) => (b.s.score - a.s.score) || ((a.p.derived ? 1 : 0) - (b.p.derived ? 1 : 0)));
        const numbers = entry.decisions.join(', ');
        const near = ranked.filter(item => ranked[0].s.score - item.s.score < 0.15);
        if (ranked[0].s.score >= MIN_SIMILARITY && near.length === 1) {
          const pct = Math.round(ranked[0].s.score * 100);
          return { status: 'sure', rung: 2, byName: true, projectId: ranked[0].p.id, candidates: [candidateOf(ranked[0].p, ranked[0].s.score, 'N° décision + titre complet')],
            reason: `N° décision ${numbers} partagé par ${hits.length} projets : celui-ci par son nom (${pct} %)` };
        }
        // Même nom (la ligne initiale et ses prolongations / réattributions) : la ligne initiale est proposée, jamais fusionnée avec une prolongation sans qu'on le confirme.
        const initial = near.filter(item => !item.p.derived);
        if (ranked[0].s.score >= MIN_SIMILARITY && initial.length === 1) {
          const others = unique(near.filter(item => item.p.derived).map(item => item.p.typeTag)).join(', ');
          return { status: 'maybe', rung: 2, byName: true, byType: true, projectId: initial[0].p.id, candidates: ranked.map(item => candidateOf(item.p, item.s.score, 'N° décision + titre complet')),
            reason: `N° décision ${numbers} partagé par ${hits.length} projets de même titre complet (${others}) : la ligne initiale est proposée` };
        }
        const candidates = ranked.map(({ p }) => candidateOf(p, 1, 'N° décision'));
        return { status: 'conflict', rung: 2, projectId: null, candidates, reason: 'Ce N° décision est cité par plusieurs projets de Grist, et le titre complet d\'UB Invest ne permet pas de choisir' };
      }
    }
    // 3. nom
    const name = normalize(entry.name);
    const everyone = ctx.projects.filter(project => !pool || !pool.excludes(project)).map(project => Object.assign({ project }, nameScore(name, project))).filter(item => item.score >= MIN_CANDIDATE)
      .sort((a, b) => (b.score - a.score) || ((a.project.derived ? 1 : 0) - (b.project.derived ? 1 : 0)));
    // Des projets de la ligne OPE partagée portent un nom ressemblant : ce sont eux qui décident (les autres ne servent qu'à compléter la liste de pistes).
    const inPool = pool ? everyone.filter(item => pool.has(item.project)) : [];
    const pooled = inPool.length > 0, scored = pooled ? inPool : everyone;
    const poolNote = pooled ? ` · parmi les projets de la ligne OPE ${pool.opes.join(', ')}` : '', poolInfo = pooled ? { opes: pool.opes, size: pool.ids.size } : null;
    const candidates = (pooled ? inPool.concat(everyone.filter(item => !pool.has(item.project))) : everyone).slice(0, 3).map(item => candidateOf(item.project, Math.round(item.score * 100) / 100, item.why));
    if (scored.length >= 2 && scored[0].score >= 0.99 && scored[1].score >= 0.99) {
      // Plusieurs lignes de Grist au même nom : si une seule est la ligne initiale (les autres sont des prolongations ou des réattributions), c'est elle qui est proposée ; sinon, à trancher.
      const same = scored.filter(item => item.score >= 0.99), initial = same.filter(item => !item.project.derived);
      if (initial.length === 1) {
        const others = unique(same.filter(item => item.project.derived).map(item => item.project.typeTag)).join(', ');
        return { status: 'maybe', rung: 3, byType: true, projectId: initial[0].project.id, candidates, pool: poolInfo, reason: `${same.length} lignes de Grist portent ce nom (${others}) : la ligne initiale est proposée` };
      }
      return { status: 'conflict', rung: 3, projectId: null, candidates, pool: poolInfo, reason: `Plusieurs projets de Grist portent ce nom${poolNote}` };
    }
    // `retained` : le nom de l'export EST le nom que Grist donne à ce projet (titre complet identique, acronyme identique, ou correspondance retenue dans Noms_UB_Invest) et aucun autre projet ne le porte (deux projets au même nom
    // sont rendus plus haut) : le contrôle de gestion n'a plus rien à confirmer pour un dossier sans N° OPE. Un projet créé depuis le contrôle (même titre complet) est donc retrouvé tout de suite, sans reposer la question.
    if (scored.length && scored[0].score >= MIN_SIMILARITY) {
      const retained = scored[0].why === 'nom UB Invest retenu' || scored[0].why === 'même acronyme' || scored[0].why === 'même titre complet';
      // 15/12/2026 (Antoine : « lorsque je crée un nouveau projet je vais quasiment à chaque fois faire cette option [Ligne OPE sans numéro] pour l'OPE : dès qu'un import permet d'identifier le projet […] au prochain import
      // qui montre l'OPE on fusionne sur l'OPE 1 ») : le projet qu'attend son OPE est reconnu sans question (voir `awaitsOpe`).
      const awaiting = retained && !pooled && awaitsOpe(scored[0].project, entry, ctx);
      return { status: awaiting ? 'sure' : 'maybe', rung: 3, retained, awaiting, byName: awaiting || undefined, projectId: scored[0].project.id, candidates, pool: poolInfo,
        reason: awaiting ? `${scored[0].why} + ligne sans N° OPE` : `${scored[0].why} (${Math.round(scored[0].score * 100)} %)${poolNote}` };
    }
    // 4. rien
    return { status: 'new', rung: 4, projectId: null, candidates, reason: 'Aucun projet de Grist ne correspond' };
  }

  // Le projet de Grist qui ATTEND son OPE (15/12/2026) : créé avec « Ligne OPE sans numéro » (OPE 1 temporaire), il n'a encore aucun N° OPE en commun avec l'export, donc aucun indice autre que son nom. Il est reconnu sans
  // question seulement quand TOUT est sans équivoque (garde-fous du fil expert) : (a) son nom EXACT (acronyme, titre complet ou nom UB Invest retenu, casse et accents ignorés) n'est porté que par CE projet ;
  // (b) il porte UNE seule ligne OPE sans numéro, et elle est à lui seul ; (c) le dossier d'export apporte UNE seule OPE qui n'est nulle part dans Lignes_OPE : c'est elle qui prend cette ligne (OPE 1). Sinon
  // (plusieurs lignes au même nom, plusieurs OPE nouvelles, OPE déjà dans Grist, ligne partagée) rien n'est deviné : « à confirmer », comme avant.
  function awaitsOpe(project, entry, ctx) {
    if (!project || !entry || !entry.opes || !entry.opes.length) return false;
    const name = normalize(entry.name);
    if (!name) return false;
    const sameName = ctx.projects.filter(p => p.nName === name || (!!p.nAcr && p.nAcr === name) || (p.aliasN || []).includes(name) || (p.linkN || []).includes(name));
    if (sameName.length !== 1 || sameName[0].id !== project.id) return false;
    const ids = unique((ctx.slotsByProject.get(project.id) || []).flatMap(slot => slot.ids));
    const blanks = ids.filter(id => { const ligne = ctx.ligneById.get(id); return !!ligne && noOpeNumber(ligne.N_OPE) && (ctx.projectsByLigne.get(id) || []).every(pid => pid === project.id); });
    if (blanks.length !== 1) return false;
    const fresh = entry.opes.filter(ope => !(ctx.ligneIdsByKey.get(ope.key) || []).length);
    return fresh.length === 1;
  }

  // Un projet de Grist ne se donne pas à deux dossiers de l'export sans qu'on le confirme (Antoine, 07/12/2026, point 14 : « un projet qui apparaît en triple », puis « un projet mal reconnu dans un autre
  // projet alors qu'il est bien reconnu en dessous comme projet à part entière »). Le « propriétaire » d'un projet de Grist est son propre dossier d'export :
  //  1) le dossier qui porte EXACTEMENT son nom (« Fab Lab Coh@bit Emploi Etudiant » en face du projet de ce nom) ; tout autre dossier de nom différent qui le retrouve, par n'importe quel indice
  //     (même par un N° OPE : une OPE rangée dans le mauvais projet), passe à « à confirmer » ;
  //  2) sans dossier de ce nom : l'unique dossier qui le retrouve par un N° OPE du projet ; les dossiers de noms différents qui ne le retrouvent que par un indice plus faible (N° de décision partagé,
  //     nom proche) passent à « à confirmer ».
  // Les dossiers « à confirmer » disent « déjà pris par … », proposent le projet en dernier choix après les projets de nom proche, et la création. Rien n'est refusé : confirmer ce projet reste possible
  // (un choix de la personne l'emporte, comme partout). Ne sont pas touchés : deux dossiers du même nom (réattribution, prolongation), des dossiers retrouvés tous par N° OPE sans dossier de même nom que le projet.
  function matchAll(entries, ctx) {
    const matches = new Map(entries.map(entry => [entry.key, matchEntry(entry, ctx)]));
    const claims = new Map();
    entries.forEach(entry => {
      const match = matches.get(entry.key);
      if (!match || match.projectId == null || (match.status !== 'sure' && match.status !== 'maybe')) return;
      if (!claims.has(match.projectId)) claims.set(match.projectId, []);
      claims.get(match.projectId).push({ entry, match });
    });
    claims.forEach((list, projectId) => {
      if (list.length < 2) return;
      const project = ctx.projects.find(p => p.id === projectId);
      if (!project) return;
      const ownName = item => { const n = normalize(item.entry.name); return !!n && (n === project.nName || (!!project.nAcr && n === project.nAcr) || ((project.aliasN || []).includes(n) || (project.linkN || []).includes(n))); };
      const named = list.filter(ownName), byOpe = list.filter(item => item.match.rung === 1 && item.match.status === 'sure');
      let owner, downgrade;
      if (named.length) { owner = named[0]; downgrade = item => !ownName(item); }
      else if (byOpe.length === 1) { owner = byOpe[0]; downgrade = item => item !== owner && item.match.rung >= 2 && normalize(item.entry.name) !== normalize(owner.entry.name); }
      else return;
      list.forEach(item => {
        if (!downgrade(item) || normalize(item.entry.name) === normalize(owner.entry.name)) return;
        const name = normalize(item.entry.name);
        const others = ctx.projects.filter(p => p.id !== projectId).map(p => Object.assign({ project: p }, nameScore(name, p))).filter(c => c.score >= MIN_CANDIDATE).sort((a, b) => b.score - a.score).slice(0, 2)
          .map(c => candidateOf(c.project, Math.round(c.score * 100) / 100, c.why));
        const held = item.match.candidates && item.match.candidates.find(c => c.id === projectId);
        matches.set(item.entry.key, Object.assign({}, item.match, {
          status: 'maybe', claimedBy: { key: owner.entry.key, name: owner.entry.name, reason: owner.match.reason },
          candidates: others.concat([candidateOf(project, held ? held.score : 1, 'déjà pris par un autre dossier')]),
          reason: `Déjà pris par « ${owner.entry.name} » : ${named.length ? 'c\'est le dossier de ce projet (même titre complet)' : owner.match.reason}`
        }));
      });
    });
    return matches;
  }

  // Un libellé de l'export (programme, structure) retrouvé dans une liste de Grist : `exact` quand l'égalité tient (sans accents ni
  // majuscules), sinon `suggestion` quand un libellé est très proche (à relire), sinon rien.
  // 30/11/2026 (Antoine : « la suggestion n'est pas en haut ») : « Nouveaux espaces d'apprentissage (ex Salles de créativité) » (export) et « … (NEA) » (Grist)
  // ne se ressemblaient pas assez lettre à lettre. Quand `rawsOf` est donné (les libellés tels qu'écrits), deux libellés qui ne diffèrent que par leur
  // parenthèse, ou dont l'un est le début de l'autre (au moins deux mots), sont aussi proposés.
  const stripNote = value => normalize(text(value).replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
  function looseLabelScore(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 0.9;
    const wa = a.split(' '), wb = b.split(' ');
    let shared = 0;
    while (shared < wa.length && shared < wb.length && wa[shared] === wb[shared]) shared++;
    return shared >= 2 && shared === Math.min(wa.length, wb.length) ? 0.8 : 0; // l'un est le début de l'autre
  }
  function matchLabel(label, items, namesOf, rawsOf) {
    const n = normalize(label);
    if (!n) return { item: null, exact: false, suggestion: null };
    const exact = items.find(item => namesOf(item).includes(n));
    if (exact) return { item: exact, exact: true, suggestion: null };
    const stripped = rawsOf ? stripNote(label) : '';
    let best = null, bestScore = 0;
    items.forEach(item => {
      namesOf(item).forEach(name => { const s = dice(n, name); if (s > bestScore) { bestScore = s; best = item; } });
      if (rawsOf) rawsOf(item).forEach(raw => { const s = looseLabelScore(stripped, stripNote(raw)); if (s > bestScore) { bestScore = s; best = item; } });
    });
    return { item: null, exact: false, suggestion: best && bestScore >= MIN_LABEL_SIMILARITY ? best : null };
  }

  // L'acronyme d'un projet créé par l'import : la partie du nom de l'export avant « - » (« GAMMA - Projet Gamma » → « GAMMA »), JAMAIS raccourcie ensuite (Antoine, 08/12/2026 : « le nom Grist
  // « 2025_INSTITUT EVERING_Création de portra » a été tronqué par le widget lui-même »). Avant, l'import COUPAIT en plus cette partie à 40 caractères : tout nom d'export plus long entrait dans Grist
  // mutilé, puis le contrôle de gestion le disait « différent ». Aucun nom (titre complet, acronyme, structure, programme…) n'est raccourci à l'écriture : `tests/suite-import-noms-jamais-tronques.js` le garde.
  const acronymeHead = name => text(name).split(/\s+-\s+/)[0].trim() || text(name);
  function defaultAcronyme(name) { return acronymeHead(name); }
  // Ce que l'import écrivait AVANT la correction (partie avant « - », coupée à 40 caractères) : sert seulement à reconnaître, dans Grist, un acronyme que le widget a lui-même raccourci.
  function legacyAcronyme(name) {
    const head = acronymeHead(name);
    return head.length > 40 ? head.slice(0, 40).trim() : head;
  }
  // Vrai quand `value` (un acronyme de Grist) est l'ancien acronyme COUPÉ de ce nom d'export : la partie avant « - » faisait plus de 40 caractères et `value` n'en est que le début.
  function isCutAcronyme(name, value) {
    const head = acronymeHead(name);
    return head.length > 40 && normalize(legacyAcronyme(name)) === normalize(value) && normalize(head) !== normalize(value);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 5. Le tableau de contrôle : une ligne par projet de l'export, une cellule par valeur, et ce qui sera écrit
  // ---------------------------------------------------------------------------------------------------------------
  //
  // Une cellule compare ce que dit l'export (`e`) à ce qu'il y a dans Grist (`g`), et porte une couleur :
  //   add = valeur d'un projet ou d'une ligne OPE créés · fill = valeur posée dans une cellule vide, ou valeur de l'export prise à la place
  //   de celle de Grist · conf = écart : Grist est rempli et diffère, Grist garde sa valeur · same = identique · empty = rien des deux côtés ·
  //   bad = anomalie (valeur que Grist n'accepte pas : choix absent, référence inconnue, dates à l'envers…), à corriger avant d'écrire ·
  //   plain = ligne pas encore décidée ou écartée : valeurs montrées sans couleur.
  // L'utilisateur change une valeur d'un clic : `edits` (id de cellule -> valeur ; null = ne pas renseigner) l'emporte sur l'export.
  // Ce que le tableau montre est exactement ce qu'écrit buildPlan : le plan se déduit des cellules.

  // Un projet a DEUX noms dans Grist (07/12/2026, Antoine, point 20 : « partout où l'on parle de nom, il faut bien préciser, comme pour les dates, si on travaille sur l'acronyme ou sur le titre complet ») :
  // `Projets.Projet` = le TITRE COMPLET, `Projets.Acronyme` = l'ACRONYME. Aucun écran de l'import ne dit « Projet » ni « Nom » pour l'un ou l'autre : il dit toujours l'un de ces deux mots.
  const NAME_LABEL = 'Titre complet', ACRONYM_LABEL = 'Acronyme';
  const KIND_LABEL = { name: NAME_LABEL, acr: ACRONYM_LABEL, prog: 'Programme', start: 'Début', end: 'Fin', stat: 'Statut du projet', s: 'Structure', inst: 'Instance rattachée', dec: 'N° décision' };
  const APPLY_ALL_KINDS = ['prog', 'stat', 's'];
  const isoOfUnix = seconds => (seconds == null || seconds === '' || Number(seconds) === 0 ? null : new Date(Number(seconds) * 1000).toISOString().slice(0, 10));
  const unixOfIso = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(iso)); return m ? unixOf(Number(m[1]), Number(m[2]), Number(m[3])) : null; };
  const programmeLabelOf = (ctx, id) => { if (isEmptyRef(id)) return null; const p = ctx.programmeById.get(Number(id)); return p ? p.label : '#' + id; };
  const structureLabelOf = (ctx, id) => { if (isEmptyRef(id)) return null; const s = ctx.structureById.get(Number(id)); return s ? s.label : '#' + id; };
  // Une ligne OPE est « de reversement » quand Grist le dit (Lignes_OPE.Type_ligne_OPE = Reversement), ou, sans type, quand son projet a une convention de reversement : sa structure d'installation
  // (DR, DIESE) n'est alors pas celle que cite l'export, qui parle du partenaire. Un type RH ou Projet n'est jamais un reversement.
  const isReversementLine = (ligne, project) => {
    const type = ligne ? text(ligne.Type_ligne_OPE) : '';
    if (type) return type === 'Reversement';
    return !!project && !!project.Convention_de_reversement;
  };

  // Cases dont la valeur se choisit DANS UNE LISTE de Grist (programme, structure ; pas le statut, qui peut être ajouté à la liste) : une correction gardée au brouillon qui n'est plus dans la liste (le programme a été renommé ou retiré depuis, l'export
  // a changé de graphie) alors que la valeur de l'export, elle, est valide, est PÉRIMÉE. Point 19 (07/12/2026, Antoine : « je clique sur Valider et pouf, projet suivant juste en dessous, encore ça ») :
  // 62 lignes gardaient « Prematuration » au brouillon alors que l'export et Grist disaient déjà « Pré-maturation » : elles restaient orange sans qu'aucun choix ne les règle. Une correction périmée est
  // ignorée (la case se lit comme sans correction : l'export et Grist, tels qu'ils sont) ; elle reste au brouillon, sans effet.
  const LIST_KINDS = new Set(['prog', 's']);
  function evalCell({ id, kind, g, e, neu, edits, check, same }) {
    const staleEdit = edits.has(id) && LIST_KINDS.has(kind) && check && e != null && e !== '' && !check(e) && edits.get(id) != null && edits.get(id) !== '' && !!check(edits.get(id));
    const edited = edits.has(id) && !staleEdit, cur = edited ? edits.get(id) : e, base = neu ? null : (g == null || g === '' ? null : g);
    const cell = { id, kind, g: base, e: e == null ? null : e, v: null, state: 'empty', err: '', hint: '', raw: cur == null || cur === '' ? null : cur, alt: null, edited };
    if (cur == null || cur === '') { cell.v = base; cell.state = base == null ? 'empty' : 'same'; return cell; }
    cell.v = cur;
    const problem = check ? check(cur) : null;
    if (problem) { cell.state = 'bad'; cell.err = problem.err; cell.hint = problem.hint || ''; return cell; }
    if (neu) cell.state = 'add';
    else if (base == null) cell.state = 'fill';
    else if ((same || ((a, b) => a === b))(base, cur)) { cell.state = 'same'; cell.v = base; }
    else if (edited) cell.state = 'fill';
    else { cell.state = 'conf'; cell.v = base; cell.alt = cur; }
    return cell;
  }

  // Décision de l'utilisateur pour un projet de l'export : { mode: 'auto'|'project'|'new'|'skip'|'other', projectId, confirmed }.
  // Un rapprochement sûr (N° OPE, N° décision) vaut accord ; « nouveau » aussi (le projet créé se voit en bleu dans le tableau) ;
  // « à confirmer » et « à trancher » attendent un choix.
  function effectiveDecision(match, decision) {
    const d = decision || { mode: 'auto' };
    if (match.status === 'blocked') return { action: 'skip', reason: 'blocked', confirmed: true };
    if (d.mode === 'skip') return { action: 'skip', reason: 'skipped', confirmed: true };
    if (d.mode === 'new') return { action: 'create', confirmed: true };
    // Ligne fille (30/11/2026, Antoine : « pouvoir rattacher à un projet parent/fils ») : un projet créé comme prolongation / réattribution d'un projet de Grist, relié par Projets.Projet_Parent_le_cas_echeant_.
    if (d.mode === 'child') return d.parentId ? { action: 'create', confirmed: true, parentId: Number(d.parentId) } : { action: 'pending', confirmed: false };
    if (d.mode === 'other' && !d.projectId) return { action: 'pending', confirmed: false }; // « Autre projet… » choisi, projet pas encore désigné
    if (d.mode === 'project' && d.projectId) return { action: 'link', projectId: Number(d.projectId), confirmed: d.confirmed !== false };
    if (match.status === 'sure') return { action: 'link', projectId: match.projectId, confirmed: true };
    if (match.status === 'maybe') return { action: 'link', projectId: match.projectId, confirmed: !!d.confirmed };
    if (match.status === 'new') return { action: 'create', confirmed: true };
    return { action: 'pending', confirmed: false }; // conflit : à trancher
  }

  // Statut proposé pour un projet créé, écrit comme le libellé RÉEL de la colonne Choice de Grist (30/11/2026) : le libellé figé
  // d'ici ne collait pas toujours (faute, accent, numéro devant), et Grist affichait alors « Absent de la liste de choix ».
  // Cherche d'abord le libellé exact, puis le même sens (accents, casse, ponctuation et numéro devant ignorés).
  // Rien de tel dans la liste : on propose quand même le libellé d'ici (`missing`), que l'écriture ajoutera à la liste de choix.
  const STATUS_MEANING = { closed: /^(\d+ )?supp?ose clotur/, running: /^(\d+ )?en cours$/ };
  function proposeStatus(dateFin, nowSeconds, choices) {
    const closed = dateFin != null && dateFin < nowSeconds, fallback = closed ? STATUS_CLOSED : STATUS_RUNNING, list = choices || [];
    if (!list.length || list.includes(fallback)) return { value: fallback, missing: false };
    const same = list.find(choice => STATUS_MEANING[closed ? 'closed' : 'running'].test(normalize(choice)));
    return same ? { value: same, missing: false } : { value: fallback, missing: true };
  }

  const sameText = (a, b) => normalize(a) === normalize(b);
  const squash = value => text(value).replace(/\s+/g, ' ').trim();
  // 01/12/2026 (Antoine : « quand des dates ne matchent pas, peu importe le choix (garder Grist ou l'import), un commentaire s'ajoute dans la colonne commentaire Ligne OPE, avec le choix fait et les
  // deux valeurs ; si la colonne a déjà du texte, ajoute après, n'efface pas ») : une phrase par date qui diffère. Elle est ajoutée UNE fois (déjà dans le commentaire = pas redite).
  const frDateOfIso = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso)); return m ? `${m[3]}/${m[2]}/${m[1]}` : text(iso); };
  const DATE_NOTE_KINDS = [['end', 'Fin de l\'OPE']]; // le début est l'instance (information) ; seule la fin de l'OPE, réécrite par l'import, se note
  function dateNoteParts(row) {
    return DATE_NOTE_KINDS.map(([kind, label]) => {
      const c = row.cells[kind];
      if (!c || c.state === 'bad' || c.g == null || c.e == null || c.g === c.e) return '';
      const choice = c.v === c.g ? 'Grist gardé' : c.v === c.e ? 'import repris' : `saisi : ${frDateOfIso(c.v)}`;
      return `${label} : Grist ${frDateOfIso(c.g)}, import ${frDateOfIso(c.e)} → ${choice}.`;
    }).filter(Boolean);
  }

  // Ordre dans lequel les N° OPE d'un projet prennent leur rang (voir RANK_MODES) ; à égalité, le N° OPE.
  function orderOpes(opes, mode) {
    const startOf = ope => (ope.dateDebut == null ? Infinity : ope.dateDebut);
    return opes.slice().sort((a, b) => {
      if (mode === 'innovations' && !!a.innovations !== !!b.innovations) return a.innovations ? -1 : 1;
      const sa = startOf(a), sb = startOf(b);
      if (sa !== sb) return sa < sb ? -1 : 1;
      return String(a.key).localeCompare(String(b.key), 'fr', { numeric: true });
    });
  }

  // Rang (1 à 4) de chaque N° OPE du projet de l'export, par sa clé. `rankOfExisting(ope)` rend le rang où la ligne est déjà rangée dans le projet
  // de Grist (0 sinon) : elle le garde. Les autres prennent, dans l'ordre choisi, le premier rang libre (`occupied` : rangs de Grist qui ont déjà
  // une ligne, même absente de l'export) ; quand les quatre sont pris, le surplus rejoint la liste du dernier rang (c'est une liste de lignes).
  function placeOpes(opes, rankOfExisting, mode, occupied) {
    const ranks = new Map(), taken = new Set(occupied || []), max = SLOT_MAX(), todo = [];
    opes.forEach(ope => { const rank = rankOfExisting(ope); if (rank) { ranks.set(ope.key, rank); taken.add(rank); } else todo.push(ope); });
    orderOpes(todo, mode).forEach(ope => {
      if (mode === 'single') { ranks.set(ope.key, 1); return; }
      let rank = 1;
      while (rank <= max && taken.has(rank)) rank++;
      if (rank > max) rank = max;
      ranks.set(ope.key, rank); taken.add(rank);
    });
    return ranks;
  }

  // La part du projet dans une OPE, posée « sans masse » dans sa fiche (Antoine, 10/12/2026 : « la part de chaque projet est forcément dispo sur UB Invest puisque les attributions se font par projet » ; « une colonne
  // "sans masse" plutôt que de deviner »). Elle vient des lignes de CE dossier pour cette OPE (jamais du total de l'OPE : une OPE partagée donne à chaque projet sa part), année par année (« Attribué AAAA »), le reste non
  // réparti sur l'année du N° OPE ; les trois masses saisies dans la fiche ne sont JAMAIS touchées (CoreOpes.planNoMass : seul le reste va « sans masse »). Rend toujours un objet : `on` (la ligne en parle), `write` (une case change),
  // `why` (la raison quand rien ne s'écrit : une case de rang qui porte plusieurs OPE ne se découpe pas, colonne calculée, aucun montant…), `cells` { column, year, value, before, create }, `wanted`, `unsplit`.
  const SHARE_YEARS = PROGRAM_YEARS;
  function buildShare(ctx, ope, rank, project, alone) {
    const none = why => ({ on: false, write: false, why, rank, cells: [], wanted: {}, unsplit: null, total: 0 });
    if (!ctx.withShare || !ctx.withAmounts || !global.CoreOpes) return none('');
    if (!ope.ope) return none('Aucun N° OPE : rien à poser dans la fiche.');
    const rows = ope.lines || [];
    const years = {};
    SHARE_YEARS.forEach(year => { years[year] = rows.reduce((total, line) => total + (toNumber(line[`Attribue_${year}`]) || 0), 0); });
    const totals = rows.map(line => toNumber(line.Montant_attribue)).filter(value => value != null);
    const total = totals.length ? totals.reduce((a, b) => a + b, 0) : null;
    if (total === null && !Object.keys(years).some(year => years[year] !== 0)) return none('UB Invest ne donne aucun montant attribué à ce projet pour cette OPE.');
    if (!alone) return Object.assign(none(`la case de l'OPE ${rank} porte plusieurs OPE : le montant ne se découpe pas`), { on: true });
    const spread = global.CoreOpes.spreadShare({ total, years, code: ope.ope }, { tolerance: 0.5 });
    if (spread.error) return Object.assign(none(spread.error), { on: true });
    const planned = global.CoreOpes.planNoMass(project || null, rank, spread.wanted, { has: col => { const known = ctx.projectColumns(); return known ? known.has(col) : ctx.hasColumn('Projets', col); }, isFormula: col => ctx.isFormula('Projets', col) });
    if (planned.why) return Object.assign(none(planned.why), { on: true, wanted: spread.wanted, unsplit: spread.unsplit, total: spread.total });
    return { on: true, write: planned.cells.length > 0, why: '', rank, cells: planned.cells, typed: planned.typed, wanted: spread.wanted, unsplit: spread.unsplit, total: spread.total };
  }
  const SHARE_COLUMN = /^c\d{4}_M00_Sans_masse(?:_[2-4])?$/;
  const isShareColumn = col => SHARE_COLUMN.test(String(col));

  function buildRow(entry, match, decisionRaw, edits, ctx, nowSeconds) {
    const decision = effectiveDecision(match, decisionRaw);
    const target = decision.action === 'link' ? ctx.projectById.get(decision.projectId) || null : null;
    const skip = decision.action === 'skip';
    const unresolved = !skip && (decision.action === 'pending' || !decision.confirmed || (decision.action === 'link' && !target));
    const neu = !target;
    const key = entry.key;
    const row = { key, entry, match, decision, target, state: 'same', reason: '', cells: {}, lines: [], anomalies: 0, plain: skip || (unresolved && !target) };
    // Type de la ligne (30/11/2026, Antoine : « en cas de doute sur un même nom, me proposer d'indiquer si prolongation / réattribution ») : les lignes de Grist qui portent déjà
    // le nom de ce projet (`sameName`), et le type choisi dans le panneau (edits `<projet>|type`), écrit dans Projets.Type_projet (nouveau projet, ou ligne de Grist liée).
    row.sameName = ctx.projects.filter(p => p.nName && p.nName === normalize(entry.name)).map(p => ({ id: p.id, label: p.label, name: p.name, type: p.typeTag, programme: p.programme || '', derived: p.derived }));
    if (skip) row.reason = decision.reason === 'blocked' ? match.reason : 'Mis de côté';
    // Rattachements (04/12/2026) : les lignes de Grist du projet (chef de file, déjà rattachées, à rattacher, à qualifier). Seulement pour un projet relié et confirmé ; rien d'écrit sans case cochée.
    // Calculé avant les lignes OPE : une ligne de Grist de la même famille, ou qui porte la même OPE sans appartenir à un autre dossier (à rattacher, décochée comprise), n'est pas « un autre projet » qui la réclame (voir `owners`).
    row.rattach = !skip && !unresolved && !neu && global.ImportRattachements ? global.ImportRattachements.analyse(row, ctx, edits, rattachHelpers()) : null;
    const sameFamily = new Set(row.rattach ? row.rattach.lines.filter(line => line.role !== 'chief' && line.role !== 'elsewhere').map(line => line.id) : []); // une ligne décochée reste à part, mais son OPE partagée n'est plus un conflit : seule une ligne d'un AUTRE dossier en est un
    // En attente d'un choix avec une piste (« à confirmer ») : les valeurs sont comparées à ce projet, sans rien écrire.
    const shownProject = target || (unresolved && match.projectId ? ctx.projectById.get(match.projectId) || null : null);
    const isNewHere = !shownProject;
    const typeEdit = text(edits.get(key + '|type')), typeNow = shownProject ? text(shownProject.Type_projet) : '';
    const parent = decision.parentId ? ctx.projectById.get(Number(decision.parentId)) : null;
    row.parentId = parent ? Number(parent.id) : null;
    row.parent = parent ? ctx.projects.find(p => p.id === Number(parent.id)) || null : null;
    const pcG = shownProject ? trimEnd(shownProject[PROJECT_COMMENT_COLUMN]) : '', pcEdit = edits.has(projectCommentKey(key)) ? trimEnd(edits.get(projectCommentKey(key))) : null;
    row.projectComment = { id: projectCommentKey(key), column: PROJECT_COMMENT_COLUMN, g: pcG, edit: pcEdit, write: !skip && pcEdit !== null && pcEdit !== pcG };
    row.type = { edit: typeEdit || null, g: typeNow, write: !skip && !!typeEdit && (!shownProject || typeEdit !== typeNow) };
    const g = shownProject ? {
      name: text(shownProject.Projet) || null, acr: text(shownProject.Acronyme) || null, prog: programmeLabelOf(ctx, shownProject.Programme),
      stat: text(shownProject.Statut_operationnel_projet) || null,
      inst: seanceLabelOf(ctx, shownProject[SEANCE_COLUMN])
    } : {};
    const programmeNames = p => [p.n].concat(p.aliasN || []); // le nom de Grist, et ceux que l'export lui donne (Noms_UB_Invest)
    const canonProgramme = label => { const m = matchLabel(label, ctx.programmeList, programmeNames); return m.exact ? m.item.label : label; };
    const canonStructure = label => { const m = matchLabel(label, ctx.structureList, s => s.names); return m.exact ? m.item.label : label; };
    const programmeCheck = value => {
      if (!ctx.programmeList.length || ctx.programmeList.some(p => p.label === value)) return null;
      const near = matchLabel(value, ctx.programmeList, programmeNames, p => [p.label]).suggestion;
      return { err: 'Programme inconnu dans Grist', hint: near ? near.label : '' };
    };
    const structureCheck = value => {
      if (!ctx.structureList.length || ctx.structureList.some(s => s.label === value)) return null;
      const near = matchLabel(value, ctx.structureList, s => s.names).suggestion;
      return { err: 'Structure inconnue dans Grist', hint: near ? near.label : '' };
    };
    const cell = (kind, e, check, same, cellEdits) => (row.cells[kind] = evalCell({ id: key + '|' + kind, kind, g: g[kind], e, neu: isNewHere, edits: cellEdits || edits, check, same }));
    // « Titre complet différent » seulement si le nom de l'export ne correspond à RIEN de ce que Grist appelle ainsi le projet (Antoine, 10/12/2026, devant « Titre complet différent : « Assurance verte et réduction
    // des pesticides… » dans Grist, « Assurance verte » dans UB Invest » : « c'est une alerte qui n'a pas de sens : si le nom UB Invest et l'acronyme de Grist correspondent, pas d'alerte sur le nom du tout »).
    // UB Invest ne donne qu'UN nom par projet, sans dire si c'est un acronyme ou un titre : égal à l'acronyme de Grist (ou à celui qu'on vient de choisir), ou à un nom retenu (`Noms_UB_Invest`), c'est le même nom.
    const ownNames = shownProject ? [normalize(shownProject.Acronyme)].concat(aliasFields(shownProject).aliasN, edits.has(key + '|acr') ? [normalize(edits.get(key + '|acr'))] : []).filter(Boolean) : [];
    // 10/12/2026 (Antoine, devant « Titre complet : Clinical diagnostic tool → Advancing Ebselen » dans la fenêtre « Écrire ») : le nom d'UB Invest ne REMPLACE jamais le titre complet d'un projet de Grist par un nom plus COURT
    // (règle du contrôle de gestion, `titleGap.shorter`). Un choix « prendre le nom d'UB Invest » resté au brouillon (posé avant cette règle) est écarté : la case revient à ce que dit Grist. Un titre VIDE se complète toujours,
    // et un nom plus long, choisi à la main, s'écrit.
    const keepsTitle = !isNewHere && !!shownProject && text(shownProject.Projet) !== '' && edits.has(key + '|name') && !sameText(edits.get(key + '|name'), shownProject.Projet)
      && !titleReplaceable(shownProject.Projet, edits.get(key + '|name'));
    const nameEdits = keepsTitle ? new Map(Array.from(edits).filter(([id]) => id !== key + '|name')) : undefined;
    cell('name', entry.name, null, (a, b) => sameText(a, b) || (!(nameEdits || edits).has(key + '|name') && ownNames.includes(normalize(b))), nameEdits);
    row.cells.name.typeTag = typeTag(typeEdit || typeNow); // le type s'affiche à côté du nom (un « Projet » ordinaire ne montre rien)
    cell('acr', isNewHere ? defaultAcronyme(entry.name) : null, null, sameText);
    cell('prog', entry.programme ? canonProgramme(entry.programme) : null, programmeCheck);
    if (entry.programme && ctx.programmeList.some(p => (p.aliasN || []).includes(normalize(entry.programme)) && p.n !== normalize(entry.programme))) row.cells.prog.via = text(entry.programme); // l'export dit « SPARK », Grist « SPARK-Bordeaux » : correspondance retenue
    // L'instance est lue AVANT le début : la date de l'instance rattachée est la date de début par défaut (07/12/2026). Les trois cases (début, fin, statut) gardent leur place dans `row.cells`.
    row.cells.start = null; row.cells.end = null; row.cells.stat = null;
    // Instance rattachée (30/11/2026) : la séance de Grist qui correspond à l'instance et à la date de l'export. Seule une séance qui existe (ou dont la création est validée d'un clic) est proposée.
    {
      const I = ctx.instance;
      const derivedHere = isDerivedType(typeEdit || typeNow), gristSeanceId = shownProject && !Array.isArray(shownProject[SEANCE_COLUMN]) ? Number(shownProject[SEANCE_COLUMN]) || 0 : 0;
      // Dossier d'origine : les lignes parentes (en remontant la chaîne « rattaché à ») et leurs séances ; une ligne renouvelée, réattribuée, prolongée ou rattachée poursuit ce dossier.
      const originSeanceIds = [], seenUp = new Set(shownProject ? [Number(shownProject.id)] : []);
      for (let up = shownProject ? refIdOf(shownProject[PARENT_COLUMN]) : 0; up && !seenUp.has(up) && ctx.projectById.has(up); up = refIdOf(ctx.projectById.get(up)[PARENT_COLUMN])) {
        seenUp.add(up);
        const seanceId = refIdOf(ctx.projectById.get(up)[SEANCE_COLUMN]);
        if (seanceId) originSeanceIds.push(seanceId);
      }
      const continues = derivedHere || typeKey(typeEdit || typeNow) === 'ingenierie_renouvellement' || (shownProject ? !!refIdOf(shownProject[PARENT_COLUMN]) : false);
      const picked = I.on ? instanceFor(entry.lines, { gristSeanceId, derived: derivedHere, otherDerived: row.sameName.some(p => p.derived && (!shownProject || p.id !== shownProject.id)), continues, originSeanceIds, ctx, edits }) : { info: null };
      const seance = picked.ambiguous ? Object.assign(matchSeance(null, ctx, edits), { ambiguous: true }) : Object.assign(matchSeance(picked.info, ctx, edits), picked.ofOrigin ? { ofOrigin: picked.ofOrigin } : {});
      // « Pas d'instance pour ce projet » (01/12/2026) : le choix qui règle une instance qu'on ne veut pas rattacher (séance à créer ou instance inconnue) ; rien n'est alors proposé ni créé.
      const none = !!edits.get(noInstanceKey(key)) && (seance.state === 'create' || seance.state === 'type');
      const proposed = none ? null : seance.state === 'found' ? seance.seance.label : seance.state === 'create' && seance.validated ? seance.label : null;
      row.inst = seance;
      if (I.on) { // la cellule n'existe que si la page lit les séances de Grist (sinon la fonction est éteinte : aucune cellule de plus)
        // 07/12/2026 (Antoine, « Projet Labcom@Bordeaux » : « 1 projet écrit, 1 à vérifier, relu : 0 sur 1 à jour » alors que tout était écrit) : « prendre l'export » sur une séance À CRÉER garde au brouillon son
        // libellé d'AVANT l'écriture (« X - 2023-09-20 (nouvelle séance) »). Une fois « Écrire » passé, cette séance existe sous son vrai libellé : le choix, resté au brouillon, désigne désormais la séance trouvée
        // (il n'est ni inconnu ni à refaire). Sans cela la relecture lisait « Séance inconnue de Grist » : case rouge, projet « À régler » et « à vérifier » dans le bilan d'un lot pourtant écrit.
        const draftInst = edits.get(key + '|inst');
        const futureDone = seance.state === 'found' && typeof draftInst === 'string' && draftInst.endsWith(SEANCE_FUTURE_SUFFIX);
        cell('inst', proposed, value => (I.seanceByLabel.has(value) || value === seance.label ? null : { err: 'Séance inconnue de Grist' }), undefined, futureDone ? new Map(edits).set(key + '|inst', seance.seance.label) : undefined);
        row.cells.inst.pending = seance.state === 'type' ? 'type' : seance.state === 'partial' ? 'partial' : '';
        row.cells.inst.none = none;
      }
      // N° de décision (14/12/2026, carte « Dans l'import, avec création ») : la décision d'UB Invest que cette ligne de Projets représente (celle que l'instance de la ligne a déjà choisie : la plus ancienne pour une
      // ligne initiale, la sienne pour une ligne qui poursuit un dossier, jamais devinée quand plusieurs lignes dérivées portent le même titre) face à `Projets.numero_decision` (la ligne de la table des décisions
      // d'instances à laquelle le projet est relié). Même code couleur que toute case : relié à la bonne décision = rien ; vide = bleu (sera relié) ; relié à une autre = orange (« Garder Grist » / « Prendre UB
      // Invest »). Une décision absente de la table est CRÉÉE à « Écrire » sous la séance du même jour (la séance elle-même est créée par l'instance quand elle manque) : jamais sans séance, jamais deux fois.
      const D = I.on ? I.decisions : null;
      if (D && D.on) {
        const currentId = shownProject ? refIdOf(shownProject[DECISION_COLUMN]) : 0, currentRow = currentId ? D.byId.get(currentId) || null : null;
        const tokens = picked.info ? decisionsOf(picked.info.decision) : [], number = tokens.length === 1 ? tokens[0] : '';
        const known = number ? D.byNumber.get(decisionKey(number)) || [] : [];
        const seanceOk = !none && !picked.ambiguous && (seance.state === 'found' || (seance.state === 'create' && !!seance.validated));
        const dec = { number: '', numbers: tokens, pending: '', targetId: 0, create: false };
        if (picked.ambiguous) dec.pending = 'ambiguous';
        else if (tokens.length > 1) dec.pending = 'several';
        else if (number) {
          dec.number = number;
          if (known.length > 1 && !(currentRow && currentRow.keys.has(decisionKey(number)))) { dec.pending = 'rows'; dec.number = ''; dec.rows = known.map(item => item.id); }
          else if (known.length) dec.targetId = currentRow && known.includes(currentRow) ? currentRow.id : known[0].id;
          else if (seanceOk) dec.create = true;
          else { dec.pending = 'noseance'; dec.shown = number; dec.number = ''; }
        }
        dec.currentId = currentId; dec.currentRow = currentRow;
        const spelled = currentRow && dec.number ? currentRow.tokens.find(token => decisionKey(token) === decisionKey(dec.number)) : '';
        g.dec = currentRow ? (spelled || currentRow.text || `décision n° ${currentRow.id} sans numéro`) : (currentId ? `décision n° ${currentId}` : null);
        row.dec = dec;
        cell('dec', dec.number || null, null, (a, b) => decisionTokens(String(a)).some(token => decisionKey(token) === decisionKey(b)) || decisionKey(a) === decisionKey(b));
        row.cells.dec.pending = dec.pending;
        row.cells.dec.numbers = tokens;
      }
    }
    // Début (07/12/2026, Antoine, règle définitive : « date début projet opérationnel : on s'en contre-fout, jamais traité par notre widget ; date de début : récupérée sur l'INSTANCE ; date d'ouverture
    // de l'OPE : stockée dans la table OPE »). Le début affiché est la date de l'instance rattachée au projet : celle de la séance que la case « Instance » montre (séance de Grist, ou celle de l'export, existante
    // ou à créer). Une information, aucun choix : `Projets.Date_debut_Projet` n'est ni lue, ni comparée, ni proposée, ni écrite. La date d'ouverture de l'OPE d'UB Invest va dans Lignes_OPE (`line.opening`).
    {
      const instCell = row.cells.inst;
      let iso = null;
      if (instCell && instCell.v) {
        const known = ctx.instance && ctx.instance.seanceByLabel ? ctx.instance.seanceByLabel.get(instCell.v) : null;
        iso = known ? known.date || null : (row.inst && row.inst.label === instCell.v ? row.inst.date || null : null);
      }
      row.cells.start = { id: key + '|start', kind: 'start', g: null, e: null, v: iso, state: iso ? 'same' : 'empty', err: '', hint: '', raw: null, alt: null, edited: false, info: true, instance: instCell && instCell.v ? instCell.v : '' };
    }
    // Fin de l'OPE (07/12/2026, Antoine : « 1. Date_de_fin_Projet : on s'en fiche, on ne la prend pas en compte. 2. La fin de l'OPE, via UB Invest. 3. Date_limite_financement : normalement la fin de l'OPE, pas
    // toujours (renouvellement) ; saisie dans la fiche projet, jamais touchée depuis UB Invest. L'import ne doit toucher QUE la fin de l'OPE »). La case compare donc la fin de l'OPE d'UB Invest à celle de Grist
    // (`Lignes_OPE.Date_fin_OPE`, la plus tardive des OPE du projet) : une information, pas un choix (UB Invest fait foi, la ligne OPE reçoit sa date avec les montants). `limit` : la date limite de financement
    // de la fiche projet, donnée à voir seulement.
    {
      const opeEnds = shownProject ? (ctx.slotsByProject.get(Number(shownProject.id)) || []).flatMap(slot => slot.ids).map(id => ctx.ligneById.get(id)).filter(l => l && !isEmptyDate(l.Date_fin_OPE)).map(l => Number(l.Date_fin_OPE)) : [];
      const gEnd = opeEnds.length ? isoOfUnix(Math.max(...opeEnds)) : null, eEnd = isoOfUnix(entry.dateFin) || null;
      // Une fin d'OPE avant son ouverture reste signalée (donnée incohérente d'UB Invest : à corriger là-bas, la fin n'étant pas modifiable ici).
      const opened = isoOfUnix(entry.dateDebut) || null, reversed = !!(eEnd && opened && eEnd < opened);
      row.cells.end = { id: key + '|end', kind: 'end', g: gEnd, e: eEnd, v: eEnd || gEnd, state: reversed ? 'bad' : (eEnd || gEnd ? 'same' : 'empty'), err: reversed ? 'Fin avant l\'ouverture' : '', hint: '', raw: reversed ? frDateOfIso(eEnd) : null, alt: null, edited: false,
        info: true, differs: !!(gEnd && eEnd && gEnd !== eEnd), limit: shownProject && !isEmptyDate(shownProject.Date_limite_financement) ? isoOfUnix(shownProject.Date_limite_financement) : null };
    }
    const statusChoices = ctx.statusChoices || [];
    // Le statut proposé vient de la liste de choix de Grist ; s'il n'y est pas du tout, ce n'est pas une anomalie : l'écriture l'y ajoutera.
    const proposal = isNewHere ? proposeStatus(unixOfIso(row.cells.end.v), nowSeconds, statusChoices) : null;
    cell('stat', proposal ? proposal.value : null,
      value => (statusChoices.length && !statusChoices.includes(value) && !(proposal && proposal.missing && value === proposal.value) ? { err: 'Absent de la liste de choix' } : null));
    row.cells.stat.willAdd = !!(proposal && proposal.missing && row.cells.stat.state !== 'bad' && row.cells.stat.v === proposal.value);
    // Rang de chaque N° OPE (OPE 1 à 4) : celui où la ligne est déjà rangée dans le projet de Grist, sinon le premier rang libre.
    const slots = shownProject ? (ctx.slotsByProject.get(Number(shownProject.id)) || []) : [];
    const current = unique(slots.flatMap(slot => slot.ids));
    // 08/12/2026 (Antoine : « il a créé des OPE 2 sur des projets au lieu de prendre leur OPE 1 »). Trois règles, pour qu'une OPE ne soit jamais rangée deux fois et que l'OPE 1 se remplisse d'abord :
    //  1. Lignes_OPE peut avoir PLUSIEURS lignes pour un même N° OPE : celle que le projet range déjà passe avant la première de la liste (sinon la première était « rattachée » en plus, en OPE 2).
    //  2. Une OPE qui ne sera PAS écrite (« N° OPE déjà utilisé » non réglé) ne prend aucun rang avant celles qui le seront : sinon l'OPE 1 restait vide et la suivante partait en OPE 2.
    //  3. Une ligne OPE du projet SANS N° OPE (OPE 1 créée à la main) reçoit le N° OPE d'une OPE nouvelle de l'export (la plus ancienne d'abord) au lieu qu'une nouvelle ligne naisse en OPE 2.
    const lineIdFor = k => { const ids = ctx.ligneIdsByKey.get(k) || []; return ids.find(id => current.includes(id)) || ids[0] || 0; };
    const ownersOf = (ope, id) => (id && !isSharedOpe(ope, ctx)
      ? (ctx.projectsByLigne.get(id) || []).filter(pid => (!shownProject || pid !== shownProject.id) && !sameFamily.has(pid) && edits.get(`gv|${pid}|${id}`) !== 'remove') : []);
    const isBlocked = ope => { if (!ownersOf(ope, lineIdFor(ope.key)).length) return false; const answer = edits.get(key + '|c|' + ope.key); return answer !== 'keep' && answer !== 'move'; };
    const adopted = new Map(); // N° OPE (clé) -> ligne du projet sans N° OPE qui le reçoit
    const blanks = unique(current.filter(id => { const l = ctx.ligneById.get(id); return !!l && noOpeNumber(l.N_OPE) && (ctx.projectsByLigne.get(id) || []).every(pid => shownProject && pid === shownProject.id); }));
    if (blanks.length) orderOpes(entry.opes.filter(ope => !lineIdFor(ope.key) && !isBlocked(ope)), ctx.rankMode || DEFAULT_RANK_MODE).slice(0, blanks.length).forEach((ope, i) => adopted.set(ope.key, blanks[i]));
    const idFor = ope => adopted.get(ope.key) || lineIdFor(ope.key);
    const rankOfExisting = ope => { const id = idFor(ope), slot = id ? slots.find(item => item.ids.includes(id)) : null; return slot ? slot.rank : 0; };
    const occupied = slots.filter(slot => slot.ids.length).map(slot => slot.rank), mode = ctx.rankMode || DEFAULT_RANK_MODE;
    const ranks = placeOpes(entry.opes.filter(ope => !isBlocked(ope)), rankOfExisting, mode, occupied);
    placeOpes(entry.opes.filter(isBlocked), rankOfExisting, mode, occupied.concat(Array.from(ranks.values()))).forEach((rank, k) => ranks.set(k, rank));
    // Les lignes OPE du projet de Grist, par rang (30/11/2026, Antoine, projet « AMI Science Po » : deux lignes, OPE-2026-0258 et OPE-2026-0259, toutes deux « OPE 1 ») : un rang est une colonne
    // de Projets (Ligne_OPE, Ligne_OPE_2…) qui peut recevoir PLUSIEURS lignes ; le panneau les liste pour savoir quelle structure va avec quelle OPE.
    const gristLines = slots.flatMap(slot => slot.ids.map(id => { const l = ctx.ligneById.get(id); return { id, rank: slot.rank, ope: l ? text(l.N_OPE) : '#' + id, structure: l ? structureLabelOf(ctx, l.installe_chez) : null }; }));
    entry.opes.forEach(ope => {
      const existingId = idFor(ope), ligne = existingId ? ctx.ligneById.get(existingId) : null, adopt = adopted.has(ope.key);
      // Ligne de reversement : « Installé chez » (g) et « Reversé à » (reverseLabel) valent tous deux pour l'export. Structure d'export différente des deux, avec « Reversé à » vide :
      // ce n'est pas un écart mais le partenaire, à renseigner (bleu) dans « Reversé à » ; « Installé chez » n'est pas touchée.
      const structureId = key + '|s|' + ope.key;
      const installeLabel = ligne ? structureLabelOf(ctx, ligne.installe_chez) : null, exportLabel = ope.structure ? canonStructure(ope.structure) : null;
      const reverseLabel = ligne ? structureLabelOf(ctx, ligne[REVERSE_COLUMN]) : null;
      const reverseLike = !!ligne && isReversementLine(ligne, shownProject);
      const proposeReverse = reverseLike && !reverseLabel && !!installeLabel && !!exportLabel && exportLabel !== installeLabel && !structureCheck(exportLabel) && !edits.has(structureId);
      const structure = evalCell({
        id: structureId, kind: 's', g: installeLabel, e: exportLabel,
        neu: !existingId, edits, check: structureCheck,
        same: reverseLike ? (base, cur) => cur === base || cur === reverseLabel || (proposeReverse && cur === exportLabel) : undefined
      });
      // La ligne sans N° OPE qui reçoit celui de l'export (OPE 1 temporaire « N° à venir · structure ») : sa structure n'était qu'un prévu. Si l'export en donne une autre, ce n'est pas une raison de créer une
      // ligne ni un conflit orange : la structure de l'export est proposée en BLEU (« avant : … » montre l'ancienne) ; la personne peut garder celle de Grist en la choisissant dans la case.
      if (adopt && structure.state === 'conf') { structure.state = 'fill'; structure.v = structure.alt; structure.replaces = true; }
      if (ope.structure && ctx.structureList.some(item => (item.aliasN || []).includes(normalize(ope.structure)) && !(item.own || []).includes(normalize(ope.structure)))) structure.via = text(ope.structure); // nom d'export retenu pour cette structure
      const reverse = { column: REVERSE_COLUMN, like: reverseLike, g: reverseLabel, e: proposeReverse ? exportLabel : null, write: proposeReverse && structure.state === 'same' };
      // Bailleur de l'OPE : les grands programmes de l'export qui manquent à la ligne de Grist s'ajoutent (jamais retirés). Une ligne à créer reçoit tous ceux de l'export ; un financeur absent de la table
      // Grands_Programmes n'est pas écrit (`unknown`).
      const wanted = (ope.bailleurs || []).map(raw => ({ raw, gp: ctx.grands.byN.get(normalize(raw)) || null }));
      const eIds = unique(wanted.filter(w => w.gp).map(w => w.gp.id)), unknown = unique(wanted.filter(w => !w.gp).map(w => w.raw));
      const gIds = ligne ? bailleurIdsOfCell(ligne[BAILLEUR_COLUMN], ctx) : [], addIds = eIds.filter(id => !gIds.includes(id));
      const nameOfGp = id => (ctx.grands.byId.get(id) || { name: '#' + id }).name;
      // names : chaque financeur de l'export de cette OPE, et ce que Grist en fait ({ raw, n, id, name, state } : « known » = nom propre d'un grand programme, « alias » = rattaché à un autre nom (correspondance),
      // « add » = grand programme à ajouter à « Écrire », « unknown » = absent de Grands programmes, rien de décidé).
      const names = wanted.map(w => ({ raw: w.raw, n: normalize(w.raw), id: w.gp ? w.gp.id : 0, name: w.gp ? w.gp.name : '', state: !w.gp ? 'unknown' : w.gp.pending ? 'add' : (w.gp.own || []).includes(normalize(w.raw)) ? 'known' : 'alias' }));
      const bailleur = { column: BAILLEUR_COLUMN, names, gIds, g: gIds.map(nameOfGp), eIds, e: eIds.map(nameOfGp), addIds, add: addIds.map(nameOfGp), unknown, on: !!ctx.withBailleur, write: !!ctx.withBailleur && !!ligne && addIds.length > 0 };
      const sharedOpe = isSharedOpe(ope, ctx);
      // Une OPE que la personne a décidé de retirer du projet de Grist qui la porte (review dans les deux sens, 04/12/2026) n'est plus un conflit pour ce projet de l'export.
      const owners = ownersOf(ope, existingId);
      const conflictId = key + '|c|' + ope.key;
      const ownerProject = owners.length ? ctx.projects.find(p => p.id === owners[0]) : null;
      // Trois réponses à « N° OPE déjà utilisé » (04/12/2026, Antoine : « retirer une OPE d'un projet ») : `keep` la rattacher aussi à ce projet (elle reste dans l'autre), `move` la DÉPLACER ici (elle est
      // retirée de l'autre projet, valeur d'avant gardée pour l'annulation du lot), `skip` écarter ce projet (décision du projet, pas de la ligne).
      const conflictValue = edits.get(conflictId);
      const conflict = owners.length ? { id: conflictId, owner: ownerProject ? ownerProject.label : '#' + owners[0], ownerName: ownerProject ? ownerProject.name || ownerProject.label : '', ownerProgramme: ownerProject ? ownerProject.programme || '' : '', ownerIds: owners.slice(), resolved: conflictValue === 'keep' || conflictValue === 'move', move: conflictValue === 'move' } : null;
      const inProject = !!existingId && current.includes(existingId);
      const needsLink = !inProject && !(conflict && !conflict.resolved);
      let state = structure.state;
      if (conflict && !conflict.resolved) state = 'bad';
      else if (reverse.write && state === 'same') state = 'fill'; // « Reversé à » à renseigner : la ligne OPE sera complétée
      else if (bailleur.write && state === 'same') state = 'fill'; // bailleur à noter sur la ligne OPE déjà dans Grist : elle sera complétée
      else if (!existingId && state !== 'bad') state = 'add';
      else if (existingId && state !== 'bad' && state !== 'fill' && state !== 'conf' && needsLink) state = 'fill';
      if (adopt && state === 'same') state = 'fill'; // la ligne du projet sans N° OPE reçoit celui de l'export
      const rank = ranks.get(ope.key) || 1;
      const ocKey = opeCommentKey(key, ope.key), ocG = shownProject ? trimEnd(shownProject[opeCommentColumn(rank)]) : '', ocEdit = edits.has(ocKey) ? trimEnd(edits.get(ocKey)) : null;
      row.lines.push({ opening: { e: isoOfUnix(ope.dateDebut) || null, g: ligne && !isEmptyDate(ligne.Date_ouverture_OPE) ? isoOfUnix(ligne.Date_ouverture_OPE) : null }, reverse, bailleur, gristLines, slotMates: gristLines.filter(item => item.rank === rank && item.id !== existingId), comment: { id: ocKey, column: opeCommentColumn(rank), g: ocG, edit: ocEdit, write: ocEdit !== null && ocEdit !== ocG, note: '', final: ocEdit }, key: ope.key, ope: ope.ope, amounts: ope.amounts, infos: ope.infos, share: buildShare(ctx, ope, rank, shownProject, !gristLines.some(item => item.rank === rank && item.id !== existingId)), shared: sharedOpe, decisions: ope.decisions || [], existingId, ligne, adopt, isNew: !existingId, cell: structure, conflict, needsLink, state, rank, column: slotColumn(rank), id: conflict && !conflict.resolved ? conflictId : structure.id });
    });
    // Description et commentaire finance d'UB Invest : ils ne sont pas des cellules du tableau (rien à corriger) mais s'écrivent avec le projet, dans leurs colonnes de Projets.
    // `write` : ce qu'il faudra écrire (une valeur d'export qui diffère de celle de Grist) ; l'export ne vide jamais une colonne (une valeur absente n'est pas « effacée »).
    row.texts = {};
    TEXT_COLUMNS.forEach(col => {
      const e = text(col.key === 'desc' ? entry.description : entry.comment), was = shownProject ? text(shownProject[col.id]) : '';
      if (e || was) row.texts[col.key] = { col: col.id, e, g: was, write: !!e && squash(e) !== squash(was) };
    });
    // Dates de l'export différentes de celles de Grist : une note part dans le commentaire de la ligne OPE de plus petit rang (colonne de Projets), à la suite de ce qui y est (jamais effacé).
    row.dateNote = null;
    if (!skip && !unresolved && target && row.lines.length) {
      const line = row.lines.reduce((a, b) => (b.rank < a.rank ? b : a)), c = line.comment, base = c.edit !== null ? c.edit : c.g;
      const missing = dateNoteParts(row).filter(part => !squash(base).includes(squash(part)));
      if (missing.length) {
        const stamp = nowSeconds ? `[${frDateOfIso(isoOfUnix(nowSeconds))}] ` : '';
        c.note = `${stamp}Import UB Invest, dates différentes de Grist. ${missing.join(' ')}`;
        c.final = base ? `${base}\n${c.note}` : c.note;
        c.write = c.final !== c.g;
        row.dateNote = { line: line.key, column: c.column, text: c.note };
      }
    }
    // Pas encore décidé ou écarté : les valeurs restent visibles, sans couleur ni anomalie propre.
    if (row.plain) {
      Object.keys(row.cells).forEach(k => { const c = row.cells[k]; if (c.state !== 'bad') c.state = c.state === 'empty' ? 'empty' : 'plain'; });
      row.lines.forEach(line => { if (line.state !== 'bad') line.state = 'plain'; });
    }
    if (skip) {
      Object.keys(row.cells).forEach(k => { row.cells[k].state = row.cells[k].state === 'empty' ? 'empty' : 'plain'; row.cells[k].err = ''; });
      row.lines.forEach(line => { line.state = 'plain'; line.conflict = null; line.cell.err = ''; });
    }
    if (skip) row.state = 'skip';
    else if (unresolved) row.state = 'tbd';
    else if (neu) row.state = 'add';
    else {
      const changed = Object.keys(row.cells).some(k => row.cells[k].state === 'fill') || row.lines.some(line => line.isNew || line.needsLink || line.state === 'fill' || line.comment.write) || row.type.write || row.projectComment.write;
      const attaches = !!(row.rattach && row.rattach.pending);
      // La part du projet (« sans masse ») change dans Grist : c'est une modification du projet, visible dans « À voir » et « Modifications » (jamais cachée parmi les « Inchangés »).
      const shares = row.lines.some(line => line.share && line.share.write);
      row.structOnly = attaches && !changed; // seuls des rattachements changent : la pastille dit « Rattachement »
      row.shareOnly = shares && !changed && !attaches; // seul le budget du projet change : la pastille dit « Budget »
      row.state = changed || attaches || shares ? 'mod' : 'same';
    }
    if (!skip) {
      // 01/12/2026 (Antoine : « un projet ayant une colonne en orange est dans « Modifications » au lieu d'être dans « À régler » : si orange quelque part → à régler ») : un écart (orange : Grist rempli
      // et différent de l'export) est une décision à prendre, au même titre qu'une anomalie rouge. Choisir « garder Grist » ou « prendre l'export » règle la case ; le choix reste au brouillon.
      // Un projet encore « à confirmer » (le rapprochement n'est pas tranché) est déjà compté une fois : l'écart de nom avec la piste n'ajoute rien.
      const open = state => state === 'bad' || (state === 'conf' && !unresolved);
      // 01/12/2026 (Antoine : « des projets dans Inchangés avec l'instance qui n'est pas validée et même pas en orange ») : une instance de l'export que Grist ne connaît pas (aucune instance de ce nom) est une
      // décision à prendre aussi, tant que le projet n'a pas d'instance rattachée : case orange, projet « À régler » jusqu'au choix (ou « Pas d'instance pour ce projet »). Une séance manquante d'une instance
      // connue n'est plus une décision : elle est créée à « Écrire » (voir `matchSeance`).
      // Une instance dont l'export ne donne que le nom ou que la date (`partial`) n'est qu'un avertissement : il n'y a rien à trancher dans la page.
      const inst = row.cells.inst;
      if (inst) inst.toSettle = !unresolved && !inst.none && inst.pending === 'type' && (inst.v == null || inst.v === '');
      row.anomalies = (unresolved ? 1 : 0) + Object.keys(row.cells).filter(k => open(row.cells[k].state)).length + row.lines.filter(line => open(line.state)).length + (inst && inst.toSettle ? 1 : 0) + (row.rattach ? row.rattach.todo : 0); // une ligne à qualifier (réattribution ou prolongation ?) est une décision à prendre
      row.later = !!edits.get(laterKey(key)) && row.anomalies > 0;
    } else row.later = false;
    return row;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Instance de la décision (30/11/2026, Antoine : « le script d'import récupère désormais l'instance avec son nom et la date, pour remplir la colonne instance rapportée avec sa date…
  // il faut pouvoir identifier si les instances existent et sinon les créer avec validation manuelle en un clic, pas besoin d'une modale »).
  // L'export donne, par OPE, le NOM de l'instance (« Instance ») et la DATE de sa décision (« Date instance », AAAA-MM-JJ). Dans Grist, `Projets.Instance_ratachee` pointe une SÉANCE
  // (`Suivi_Instance` : une instance de `Instances`, un numéro, une date). Le rapprochement : le type d'instance (`Instances`) se retrouve par son nom, la séance par ce type + la date.
  //  - séance trouvée : écrite dans `Instance_ratachee` du projet quand elle est vide (une autre séance déjà saisie reste, signalée en écart comme toute autre case) ;
  //  - séance absente : proposée à la création, JAMAIS toute seule : un clic dans le panneau de la case (un même clic vaut pour tous les projets de la même séance) ;
  //  - instance inconnue de Grist : le panneau propose l'instance de Grist qui correspond (retenu pour toutes les lignes du même nom) ou de la créer, avec sa séance.
  // Projet de plusieurs décisions : l'instance de la PLUS ANCIENNE (la décision initiale). Rien n'est exclu de l'écriture : sans clic, le projet s'écrit sans instance.
  // ---------------------------------------------------------------------------------------------------------------
  const SEANCE_COLUMN = 'Instance_ratachee';
  const INSTANCE_TYPE_PREFIX = 'inst-type|', SEANCE_NEW_PREFIX = 'seance-new|';
  // « Plus tard » (03/12/2026, Antoine : « une option pour mettre une ligne en à traiter plus tard : elle n'apparaît pas dans À régler mais dans une nouvelle catégorie, où je peux la traiter ou la renvoyer vers À régler ») :
  // un choix du brouillon par projet (`<projet>|later`), annulable, retenu d'un import à l'autre. Il ne vaut que pour un projet qui a quelque chose à régler ; la ligne n'est pas écrite tant qu'elle n'est pas tranchée.
  const laterKey = rowKey => `${rowKey}|later`;
  const noInstanceKey = rowKey => `${rowKey}|noinst`; // choix « pas d'instance pour ce projet » : une clé par projet (oubliée avec le projet, comme ses autres corrections)
  // 07/12/2026, Antoine (point 12, « KIC - ingénierie », 5 réattributions) : « L'export ne donne pas la date de l'instance », alors que la cellule « Date instance » de l'export la porte.
  // Cause : un projet à plusieurs décisions a une ligne « n° de décision : valeur » par décision, et le n° n'était reconnu que sous la forme « 23-0001 » ; les vrais n° d'UB Invest
  // (« 20240601_1 », « DEC-2023-045 »…) faisaient lire toute la cellule comme un seul texte, donc aucune date. Le n° de décision est maintenant n'importe quelle suite sans espace
  // ni « : » (un chiffre au moins), ou l'un des n° que l'export liste lui-même dans « N° décision » ; une date de l'export est aussi reconnue dans une cellule qu'on ne sait pas découper.
  const DECISION_LINE = /^([^\s:]*\d[^\s:]*)\s*:\s*(.+)$/;
  const DATED_LINE = /^(.+?)\s*:\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\s*$/;
  // N° de décision que l'export liste pour une ligne (« 23-0001; 25-0042 », ou séparés par des virgules / retours à la ligne).
  const decisionsOf = value => text(value).split(/[;,\n]/).map(item => item.trim()).filter(Boolean);

  // Une cellule de l'export : un texte seul, ou une ligne « n° de décision : valeur » par décision. `known` : les n° de décision déjà connus (liste « N° décision », clés de la cellule des dates) ;
  // `dated` : la valeur est une date, la clé peut alors être n'importe quel texte devant « : AAAA-MM-JJ ».
  function perDecision(value, known, dated) {
    const lines = text(value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const keys = unique((known || []).filter(Boolean)).sort((a, b) => b.length - a.length);
    const parseLine = line => {
      for (const key of keys) {
        if (!line.startsWith(key)) continue;
        const m = /^\s*:\s*(.+)$/.exec(line.slice(key.length));
        if (m) return [key, m[1].trim()];
      }
      const m = (dated && DATED_LINE.exec(line)) || DECISION_LINE.exec(line);
      return m ? [m[1].trim(), m[2].trim()] : null;
    };
    const parsed = lines.map(parseLine);
    if (lines.length && parsed.every(Boolean)) return { all: '', by: new Map(parsed) };
    return { all: lines.join(' '), by: new Map() };
  }
  // Date lue dans l'export : AAAA-MM-JJ (le script), JJ/MM/AAAA, ou une date Grist (secondes) quand la colonne a été typée Date ; sinon rien.
  function isoOfExport(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return isoOfUnix(value) || '';
    const raw = text(value);
    if (/^\d{9,11}$/.test(raw)) return isoOfUnix(Number(raw)) || '';
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (m) return unixOfIso(`${m[1]}-${m[2]}-${m[3]}`) != null ? `${m[1]}-${m[2]}-${m[3]}` : '';
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
    return m && unixOfIso(`${m[3]}-${m[2]}-${m[1]}`) != null ? `${m[3]}-${m[2]}-${m[1]}` : '';
  }
  // Toutes les décisions de l'export avec leur instance et leur date : { decision, name, date }, les datées d'abord, de la plus ancienne à la plus récente.
  function instancePairs(lines) {
    const pairs = [];
    (lines || []).forEach(line => {
      const listed = decisionsOf(line.N_decision);
      const dat = perDecision(line.Date_instance, listed, true);
      const inst = perDecision(line.Instance, listed.concat(Array.from(dat.by.keys())));
      const keys = unique(Array.from(inst.by.keys()).concat(Array.from(dat.by.keys())));
      // Une cellule de dates qu'on ne sait pas découper mais qui contient des dates : la plus ancienne (jamais « l'export ne donne pas la date » devant une cellule qui en a une).
      const anyDate = dat.by.size || isoOfExport(dat.all) ? '' : ((text(dat.all).match(/\d{4}-\d{2}-\d{2}/g) || []).filter(d => isoOfExport(d)).sort()[0] || '');
      if (keys.length) keys.forEach(k => pairs.push({ decision: k, name: inst.by.get(k) || inst.all, date: isoOfExport(dat.by.get(k) || dat.all) || anyDate }));
      else pairs.push({ decision: text(line.N_decision), name: inst.all, date: isoOfExport(dat.all) || anyDate });
    });
    const usable = pairs.filter(pair => pair.name || pair.date);
    const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    return usable.filter(pair => pair.date && pair.name).sort(byDate).concat(usable.filter(pair => !(pair.date && pair.name)));
  }
  // Instance et date de la décision la plus ancienne d'un projet (lignes d'export) : { name, date, decision } ou null quand l'export n'en dit rien.
  function instanceOfLines(lines) { return instancePairs(lines)[0] || null; }
  // Quelle décision de l'export correspond à CETTE ligne de Projets ? (03/12/2026, Antoine : « quand les projets ont le même nom mais que ce sont des réattributions / renouvellements, j'ai peur que ça propose de
  // changer l'instance car ça confond les projets ») L'export regroupe toutes les décisions d'un projet ; Grist a une ligne par décision (initiale, réattribution, prolongation). Dans l'ordre :
  //  1. une décision de l'export qui désigne DÉJÀ la séance rattachée à la ligne de Grist : c'est la bonne, aucun écart ;
  //  2. une ligne réattribuée / prolongée : jamais la décision initiale. La plus récente quand elle est la seule de son espèce ; sinon (plusieurs lignes dérivées de même nom) rien n'est deviné ;
  //  3. une ligne initiale (ou sans type) : la décision la plus ancienne.
  // 4. Une ligne qui POURSUIT un dossier (04/12/2026, Antoine, « Animation des communautés », Ingénierie renouvellement : Grist « CTO Innovation#23 - 2026-04-27 », export « CTO Innovation 2023-07-19 »,
  //    « nouvelle séance » proposée et la ligne « À régler » : « l'une des dates correspond au projet parent et l'autre au renouvellement ») : renouvellement, réattribution, prolongation ou ligne reliée à un
  //    parent. L'export cite la décision du DOSSIER ; ce qui est plus ancien que la séance propre de la ligne, ou qui désigne la séance d'une ligne parente, est celle du dossier d'origine : ce n'est pas
  //    un écart, la séance de cette ligne reste, et la séance de 2023 n'est pas créée. Seules les décisions de l'export qui ne sont pas « d'origine » peuvent encore être proposées (la plus récente
  //    pour une ligne réattribuée / prolongée). Sans séance propre ni parent rattaché à une séance, rien ne change.
  function instanceFor(lines, { gristSeanceId, derived, otherDerived, continues, originSeanceIds, ctx, edits }) {
    const pairs = instancePairs(lines);
    let dated = pairs.filter(pair => pair.date && pair.name);
    if (!pairs.length) return { info: null };
    if (gristSeanceId) {
      const hit = dated.find(pair => { const m = matchSeance(pair, ctx, edits); return m.state === 'found' && m.seance.id === gristSeanceId; });
      if (hit) return { info: hit };
    }
    if (continues && dated.length) {
      const own = gristSeanceId ? ctx.instance.seanceById.get(gristSeanceId) : null, origin = originSeanceIds || [];
      const ofOrigin = pair => (own && own.date && pair.date < own.date) || (origin.length > 0 && (() => { const m = matchSeance(pair, ctx, edits); return m.state === 'found' && origin.includes(m.seance.id); })());
      const mine = dated.filter(pair => !ofOrigin(pair));
      if (!mine.length) return { info: null, ofOrigin: dated[dated.length - 1] };
      dated = mine;
    }
    if (derived && dated.length > 1) return otherDerived ? { info: null, ambiguous: true } : { info: dated[dated.length - 1] };
    return { info: dated[0] || pairs[0] };
  }
  // Projet parent proposé (03/12/2026, Antoine : « un projet à part MAIS avec le projet similaire en projet parent, en essayant de guess le plus ancien, que je puisse modifier ») :
  // parmi les projets semblables (celui de Grist rapproché, les pistes, les lignes de même nom), le plus ancien (date de début ; sans date : l'ordre des pistes, une ligne initiale
  // avant une prolongation) ; s'il est lui-même relié à un projet parent, on remonte à l'origine de la chaîne. Rend { id, start } (start = date ISO ou '') ou null.
  const refIdOf = value => Number(Array.isArray(value) ? 0 : value) || 0;
  function guessParent(row, ctx) {
    const ids = [], add = value => { const id = Number(value) || 0; if (id && !ids.includes(id) && ctx.projectById.has(id)) ids.push(id); };
    add(row.target && row.target.id); add(row.match && row.match.projectId);
    ((row.match && row.match.candidates) || []).forEach(candidate => add(candidate.id));
    (row.sameName || []).forEach(project => add(project.id));
    if (!ids.length) return null;
    const ranked = ids.map((id, order) => ({ id, order, start: isoOfUnix(ctx.projectById.get(id).Date_debut_Projet) || '', derived: isDerivedType(ctx.projectById.get(id).Type_projet) ? 1 : 0 }));
    ranked.sort((a, b) => (a.start && b.start ? (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) : a.start ? -1 : b.start ? 1 : 0) || (a.derived - b.derived) || (a.order - b.order));
    let id = ranked[0].id;
    const seen = new Set([id]);
    for (;;) { const up = refIdOf(ctx.projectById.get(id)[PARENT_COLUMN]); if (!up || seen.has(up) || !ctx.projectById.has(up)) break; seen.add(up); id = up; }
    return { id, start: isoOfUnix(ctx.projectById.get(id).Date_debut_Projet) || '' };
  }
  // Instances de Grist (table Instances) et séances (Suivi_Instance), prêtes à rapprocher. `withInstance` : la page a pu lire la table des séances ET la colonne de Projets existe.
  // N° de décision d'UB Invest <-> table des décisions d'instances de Grist (14/12/2026, Antoine : « est-ce que tu récupères les numéros de décisions ? […] en ayant bien en tête la façon dont ils sont gérés dans
  // le Grist : table suivi décisions instances, numéro rattaché aux instances » ; carte « Dans l'import, avec création »). `Suivi_Descisions_Instances` (sic) : une ligne par décision, son ou ses n° UB Invest
  // en texte (`Decisions_associes`) et la séance qui l'a prise (`Edition_de_l_instance`) ; `Projets.numero_decision` pointe cette ligne (plusieurs projets peuvent partager la même).
  const DECISION_TABLE = 'Suivi_Descisions_Instances', DECISION_COLUMN = 'numero_decision', DECISION_NUMBERS = 'Decisions_associes', DECISION_SEANCE = 'Edition_de_l_instance';
  const decisionTokens = value => (typeof value === 'string' ? value.split(/[\s;,|]+/).map(token => token.replace(/^[(\["']+|[)\]"'.:]+$/g, '')).filter(Boolean) : []);
  const decisionKey = value => text(value).toLowerCase();
  // Les lignes de la table des décisions, prêtes à rapprocher : `byNumber` (n° en minuscules -> lignes qui le portent), `byId`. `on` : la table et ses deux colonnes sont lisibles ET `Projets.numero_decision` existe ET les
  // séances sont lues (une décision se range toujours sous une séance) ; sinon la colonne « N° décision » n'existe pas et rien n'est écrit.
  function buildDecisionContext({ rows, withDecisions, instanceOn, hasColumn }) {
    const list = (rows || []).map(row => {
      const tokens = decisionTokens(typeof row[DECISION_NUMBERS] === 'string' ? row[DECISION_NUMBERS] : '');
      return { id: Number(row.id), text: text(row[DECISION_NUMBERS]), tokens, keys: new Set(tokens.map(decisionKey)), seanceId: refIdOf(row[DECISION_SEANCE]) };
    }).filter(item => item.id);
    const byNumber = new Map();
    list.forEach(item => item.keys.forEach(key => pushTo(byNumber, key, item)));
    const on = !!instanceOn && !!withDecisions && (!hasColumn || (hasColumn('Projets', DECISION_COLUMN) && hasColumn(DECISION_TABLE, DECISION_NUMBERS) && hasColumn(DECISION_TABLE, DECISION_SEANCE)));
    return { on, list, byNumber, byId: new Map(list.map(item => [item.id, item])) };
  }
  function buildInstanceContext({ seances, instanceTypes, withInstance, hasColumn, decisions, withDecisions }) {
    const typeList = (instanceTypes || []).map(t => {
      const name = text(t.Instances) || text(t.Instance) || text(t.Nom);
      return Object.assign({ id: Number(t.id), name, n: normalize(name) }, aliasFields(t));
    }).filter(t => t.id && t.name);
    const typeById = new Map(typeList.map(t => [t.id, t]));
    const used = new Set();
    const seanceList = (seances || []).map(s => {
      const typeId = Number(Array.isArray(s.Instance) ? 0 : s.Instance) || 0, type = typeById.get(typeId);
      const date = isoOfUnix(toNumber(s.date)) || '';
      let label = text(s.Nom) || `${type ? type.name : 'Instance'}#${text(s.Numero)} - ${date}`;
      if (used.has(label)) label += ` · #${s.id}`;
      used.add(label);
      return { id: Number(s.id), typeId, date, num: text(s.Numero), label };
    }).filter(s => s.id);
    const byDate = new Map();
    seanceList.forEach(s => { if (s.date) pushTo(byDate, s.date, s); });
    const on = !!withInstance && (!hasColumn || hasColumn('Projets', SEANCE_COLUMN));
    return {
      on, decisions: buildDecisionContext({ rows: decisions, withDecisions, instanceOn: on, hasColumn }), typeList, typeById, seanceList, byDate,
      seanceById: new Map(seanceList.map(s => [s.id, s])), seanceByLabel: new Map(seanceList.map(s => [s.label, s]))
    };
  }
  // Ressemblance d'un nom d'instance de l'export avec une instance de Grist : 3 = même nom, 2 = l'un contient l'autre (mots entiers), 0 = rien.
  function typeScore(nName, nType) {
    if (!nName || !nType) return 0;
    if (nName === nType) return 3;
    const a = ` ${nName} `, b = ` ${nType} `;
    return a.includes(b) || b.includes(a) ? 2 : 0;
  }
  // Libellé de la séance rattachée à un projet de Grist (id absent de la table lue : « #id »), ou null.
  function seanceLabelOf(ctx, ref) {
    const id = Number(Array.isArray(ref) ? 0 : ref) || 0, s = id ? ctx.instance.seanceById.get(id) : null;
    return id ? (s ? s.label : '#' + id) : null;
  }
  // Date (ISO) de la séance rattachée à un projet de Grist, ou '' : c'est son début (07/12/2026, Antoine : « date début : récupérer sur l'instance »). `Projets.Date_debut_Projet` n'est jamais lue pour cela.
  function seanceDateOf(ctx, ref) {
    const id = Number(Array.isArray(ref) ? 0 : ref) || 0, s = id && ctx.instance && ctx.instance.seanceById ? ctx.instance.seanceById.get(id) : null;
    return s && s.date ? s.date : '';
  }
  // Noms d'instance d'UB Invest qui désignent une instance de Grist, une fois pour toutes (décision d'Antoine, 01/12/2026 : « CTO Institution » dans l'import = CTO Innovation).
  const INSTANCE_ALIASES = new Map([['cto institution', 'CTO Innovation']]);
  const SEANCE_FUTURE_SUFFIX = ' (nouvelle séance)';
  const seanceFutureLabel = (typeName, date) => `${typeName} - ${date}${SEANCE_FUTURE_SUFFIX}`;
  // Rapproche l'instance d'un projet : état 'none' | 'partial' | 'found' | 'create' | 'type'.
  //  found  : { seance }                     la séance existe
  //  create : { typeId | newType, key, validated, label, tmp }   le type est connu (ou à créer), la séance n'existe pas encore
  //  type   : { candidates }                 aucune instance de Grist ne porte ce nom (ou plusieurs s'en approchent)
  function matchSeance(info, ctx, edits) {
    const I = ctx.instance, out = { state: 'none', name: info ? info.name : '', date: info ? info.date : '' };
    if (!I || !I.on || !info) return out;
    if (!info.name || !info.date) return Object.assign(out, { state: 'partial', why: info.name ? 'UB Invest ne donne pas la date de l\'instance.' : 'UB Invest ne donne pas le nom de l\'instance.' });
    const nName = normalize(info.name), typeKey = INSTANCE_TYPE_PREFIX + nName;
    const mapped = edits && edits.get(typeKey), sameDay = (I.byDate.get(info.date) || []).map(s => s.label);
    let type = null, newType = false, candidates = [];
    const aliasName = INSTANCE_ALIASES.get(nName), aliased = (aliasName ? I.typeList.find(t => t.n === normalize(aliasName)) : null) || I.typeList.find(t => (t.aliasN || []).includes(nName)) || null; // la colonne Noms_UB_Invest d'une instance de Grist retient ses noms d'export
    // « Créer cette instance » (choix gardé au brouillon) : une fois « Écrire » passé, l'instance existe sous ce nom : c'est elle qu'on retrouve, sinon la relecture proposerait de la créer une seconde fois
    // (07/12/2026, test général « tout ce qui est choisi puis écrit revient déjà à jour »).
    if (mapped === 'new') { const created = I.typeList.find(t => t.n === nName); if (created) type = created; else newType = true; }
    else if (mapped && I.typeById.has(Number(mapped))) type = I.typeById.get(Number(mapped));
    else if (aliased) type = aliased; // nom d'UB Invest connu une fois pour toutes (« CTO Institution » = « CTO Innovation ») ou retenu dans Grist : aucune question
    else {
      const scored = I.typeList.map(t => ({ t, score: typeScore(nName, t.n) })).filter(item => item.score > 0);
      const best = scored.reduce((max, item) => Math.max(max, item.score), 0);
      candidates = scored.filter(item => item.score === best).map(item => item.t);
      if (candidates.length === 1) type = candidates[0];
    }
    if (!type && !newType) return Object.assign(out, { state: 'type', candidates, sameDay, typeKey, nName });
    if (type) {
      const found = (I.byDate.get(info.date) || []).filter(s => s.typeId === type.id);
      if (found.length) return Object.assign(out, { state: 'found', seance: found[0], type, sameDay });
    }
    const typeName = type ? type.name : info.name, key = SEANCE_NEW_PREFIX + (type ? type.id : 'n:' + nName) + '|' + info.date;
    // 01/12/2026 (Antoine : « on pourrait gagner du temps et juste créer les instances CTO auto ? et ne garder que si anomalie ? ») : quand le type d'instance est reconnu (ou que l'instance à créer
    // a été choisie), la séance manquante est créée À « ÉCRIRE » sans validation : visible dans la confirmation et le bilan, annulable avec le lot. Seule une instance inconnue reste à trancher.
    const validated = true;
    return Object.assign(out, {
      state: 'create', type, newType, typeName, key, validated, sameDay, typeKey, nName, label: seanceFutureLabel(typeName, info.date), tmp: 'seance:' + key,
      typeTmp: newType ? 'type:' + nName : null
    });
  }

  // Renommer un programme de Grist comme UB Invest l'appelle (30/11/2026, Antoine : « me proposer de renommer mon programme comme UB Invest, directement l'objet est
  // modifié ») : « CTO Innovation » devient « CTO Innov. 2024 ». Le choix est une correction comme les autres (`edits`, annulable, dans le brouillon) ; le tableau voit
  // aussitôt le programme sous son nouveau nom, et l'écriture ajoute une modification de Programmes.Programme au lot (annulable avec lui).
  const RENAME_PREFIX = 'rename-programme|';
  const renameKey = programmeId => RENAME_PREFIX + programmeId;
  function applyRenames(ctx, edits) {
    const renames = [];
    edits.forEach((to, key) => {
      if (!key.startsWith(RENAME_PREFIX) || to == null || to === '') return;
      const programme = ctx.programmeById.get(Number(key.slice(RENAME_PREFIX.length)));
      if (programme && programme.label !== to && !ctx.programmeList.some(p => p.id !== programme.id && p.label === to)) renames.push({ id: programme.id, from: programme.label, to: String(to) });
    });
    if (!renames.length) return { ctx, renames };
    const byId = new Map(renames.map(r => [r.id, r]));
    const programmeList = ctx.programmeList.map(p => (byId.has(p.id) ? Object.assign({}, p, { label: byId.get(p.id).to, n: normalize(byId.get(p.id).to), renamedFrom: p.label }) : p));
    return { ctx: Object.assign({}, ctx, { programmeList, programmeById: new Map(programmeList.map(p => [p.id, p])) }), renames };
  }
  // Choisit « renommer le programme `programmeId` comme l'export » pour la cellule `cellId` : le nom de l'export (UB Invest) devient celui du programme, et la cellule
  // reprend la valeur de l'export (désormais connue). `edits` est modifié. Faux quand la cellule n'existe pas ou n'a pas de valeur d'export.
  // `to` : le nom de l'export tel qu'il est écrit. Point 19 (07/12/2026, Antoine : « je clique sur Valider et pouf, projet suivant juste en dessous, encore ça ») : la cellule, elle, peut porter le nom de GRIST
  // (`e` est ramené au programme de Grist quand une correspondance le relie : « Prematuration » -> « Pré-maturation ») ; renommer « Pré-maturation » en « Pré-maturation » ne faisait rien, et ne réglait que la
  // cellule ouverte. Le nom à écrire est donc TOUJOURS celui de la ligne de l'export (`entry.programme`), et le renommage règle d'un coup toutes les lignes qui disent ce nom d'export : leurs corrections
  // d'avant (une valeur périmée gardée au brouillon) sont retirées, elles suivent le programme renommé.
  const exportProgrammeOf = (table, cellId) => {
    const row = table.rows.find(item => item.cells && item.cells.prog && item.cells.prog.id === cellId);
    return row && row.entry ? text(row.entry.programme) : '';
  };
  function renameProgramme(table, edits, cellId, programmeId, to) {
    const cell = table.cellIndex.get(cellId);
    const value = to != null && to !== '' ? to : (exportProgrammeOf(table, cellId) || (cell ? cell.e : null));
    if (!cell || cell.kind !== 'prog' || value == null || value === '') return false;
    const programme = table.ctx && table.ctx.programmeById ? table.ctx.programmeById.get(Number(programmeId)) : null;
    if (programme && programme.label === value) return false; // le programme porte déjà ce nom : rien à renommer
    edits.set(renameKey(programmeId), value);
    const wanted = normalize(value);
    table.rows.forEach(row => { if (row.cells && row.cells.prog && normalize(row.entry.programme) === wanted) edits.delete(row.cells.prog.id); });
    edits.delete(cellId);
    return true;
  }

  // « Ajouter MESRI aux Grands programmes » (07/12/2026) : un choix du brouillon par financeur absent de la table (clé `bailleur-ajout|<nom normalisé>`). Le grand programme n'existe pas encore : il est
  // présenté comme un grand programme « à créer » (identifiant négatif, jamais dans la liste proposée), créé à « Écrire » avant les lignes OPE qui le citent (annulable avec le lot).
  // L'autre choix, « Rattacher à… », est une correspondance retenue (clé `alias|bail|<nom>` du brouillon, colonne Noms_UB_Invest de Grands programmes).
  const BAILLEUR_ADD_PREFIX = 'bailleur-ajout|';
  const bailleurAddKey = raw => BAILLEUR_ADD_PREFIX + normalize(raw);
  function withPendingGrands(ctx, entries, edits) {
    if (!ctx.withBailleur || !ctx.grands) return ctx;
    const pending = [], seen = new Set();
    entries.forEach(entry => (entry.opes || []).forEach(ope => (ope.bailleurs || []).forEach(raw => {
      const n = normalize(raw);
      if (!n || seen.has(n) || ctx.grands.byN.has(n) || edits.get(BAILLEUR_ADD_PREFIX + n) !== '1') return;
      seen.add(n);
      pending.push({ id: -(pending.length + 1), name: text(raw), n, own: [n], aliases: [], aliasText: '', aliasN: [], pending: true, tmp: 'grand:' + n });
    })));
    if (!pending.length) return ctx;
    const byN = new Map(ctx.grands.byN), byId = new Map(ctx.grands.byId);
    pending.forEach(item => { byN.set(item.n, item); byId.set(item.id, item); });
    return Object.assign({}, ctx, { grands: Object.assign({}, ctx.grands, { byN, byId }) });
  }

  function buildTable({ entries, matches, decisions, edits, ctx, now, scope }) {
    const nowSeconds = Math.floor((now || Date.now()) / 1000), editMap = edits || new Map(), decisionMap = decisions || new Map();
    const renamed = applyRenames(ctx, editMap);
    ctx = renamed.ctx;
    // Correspondances retenues (04/12/2026) : les noms que l'export donne aux programmes, structures et instances de Grist (colonne Noms_UB_Invest, déduites ou apprises de tes corrections).
    const resolved = global.ImportCorrespondances ? global.ImportCorrespondances.resolve(ctx, entries, matches, decisionMap, editMap) : null;
    if (resolved) ctx = resolved.ctx;
    ctx = withPendingGrands(ctx, entries, editMap);
    const rows = entries.map(entry => buildRow(entry, matches.get(entry.key), decisionMap.get(entry.key), editMap, ctx, nowSeconds));
    // add / mod / same / tbd / skip : l'état de chaque projet (un projet à régler garde son état). todo : les projets qui ont au moins une anomalie.
    // ok* : les projets prêts (ni écartés ni à régler), par état ; chaque projet est dans UNE seule case de : todo + later + okAdd + okMod + okSame + skip = nombre de projets
    // (30/11/2026 : « projets OK + à régler = total » ; les compteurs par état, qui comptent aussi les projets à régler, ne s'additionnent pas).
    const count = { add: 0, mod: 0, same: 0, tbd: 0, skip: 0, todo: 0, later: 0, left: 0, leftLater: 0, ecarts: 0, okAdd: 0, okMod: 0, okSame: 0 };
    const cellIndex = new Map(), lineIndex = new Map();
    rows.forEach(row => {
      count[row.state]++;
      if (row.anomalies && row.later) { count.later++; count.leftLater += row.anomalies; } // « Plus tard » : à part de « À régler », jamais écrit
      else if (row.anomalies) { count.todo++; count.left += row.anomalies; }
      else if (row.state === 'add') count.okAdd++;
      else if (row.state === 'mod') count.okMod++;
      else if (row.state === 'same') count.okSame++;
      Object.keys(row.cells).forEach(k => { const c = row.cells[k]; cellIndex.set(c.id, c); if (c.state === 'conf') count.ecarts++; });
      row.lines.forEach(line => {
        cellIndex.set(line.cell.id, line.cell); lineIndex.set(line.cell.id, { row, line });
        if (line.conflict) lineIndex.set(line.conflict.id, { row, line });
        if (line.cell.state === 'conf') count.ecarts++;
      });
    });
    const table = Object.assign({ rows, cellIndex, lineIndex, edits: editMap, projects: rows.length, ready: count.okAdd + count.okMod, renames: renamed.renames, correspondances: resolved ? resolved.info : null, ctx }, count);
    table.instance = summarizeInstances(rows);
    table.decisions = summarizeDecisions(rows);
    table.orphans = global.ImportRattachements ? global.ImportRattachements.orphanLines(ctx, editMap, rattachHelpers()) : null; // lignes « Sans dossier » : ni OPE ni parent, que l'export ne cite pas
    // Review dans les deux sens (04/12/2026) : les projets de Grist qui portent des OPE que l'export donne à un autre projet (voir import-sens-inverse-logic.js).
    table.extras = global.ImportSensInverse ? global.ImportSensInverse.extras(ctx, rows, editMap, Object.assign(rattachHelpers(), { opeKey })) : null;
    // `scope` (clés de dossiers) : « Écrire maintenant » d'un dossier du Contrôle de gestion n'écrit QUE ce dossier (Antoine, 10/12/2026 : « quand je clique sur écrire maintenant ça change aussi l'autre projet » :
    // le plan d'écriture reprenait tous les dossiers prêts du brouillon). Sans `scope`, le plan est celui de tout le tableau, comme avant.
    table.scope = scope && scope.length ? new Set(scope) : null;
    table.plan = planFromTable(table, ctx);
    // Les « Modifications » que le plan n'écrit pas passent en « Inchangés » (voir planFromTable) : un seul compte, celui de ce qui s'écrit vraiment.
    const noOp = rows.filter(row => row.noOpWhy);
    noOp.forEach(row => { row.state = 'same'; });
    if (noOp.length) { table.mod -= noOp.length; table.same += noOp.length; table.okMod -= noOp.length; table.okSame += noOp.length; table.ready -= noOp.length; table.noOp = noOp.length; }
    // Ce que « Écrire » écrit pour chaque ligne (point 21, 07/12/2026, Antoine : « J'ai une action ; je clique, je valide, je reviens à "Écrire 1 projet", sans retour ») : un projet « inchangé » dont seule la
    // description, les montants ou un rattachement s'écrit n'est pas « déjà à jour ». `row.writes` (mots) dit quoi ; `table.toWrite` compte les projets que « Écrire » touche, le même nombre pour le bouton, la fenêtre,
    // le pied de page et la barre d'un dossier ; `table.pendingSame` les range hors de « déjà à jour » (chaque projet reste compté une seule fois : todo + later + toWrite + okSame + skip = projets).
    const byEntry = writtenByEntry(table.plan, table);
    rows.forEach(row => { const item = byEntry.get(row.key); row.writes = item ? item.what : []; });
    table.pendingSame = rows.filter(row => row.writes.length && row.state === 'same' && !row.anomalies).length;
    table.okSame -= table.pendingSame;
    table.toWrite = table.ready + table.pendingSame;
    return table;
  }

  // Ce que le tableau dit des décisions d'instances : la colonne « N° décision » n'apparaît que si la table des décisions est lisible et qu'au moins une ligne a une décision à dire (une proposée, une qui attend, une déjà reliée).
  // `link` : projets à relier à une décision qui existe ; `create` : décisions à créer (une par n°, partagée par les projets qui la citent) ; `same` : déjà reliés ; `pending` : n° non proposé (plusieurs n°, séance absente…).
  function summarizeDecisions(rows) {
    const out = { shown: false, link: 0, create: 0, same: 0, pending: 0, kinds: {} };
    const creates = new Set();
    rows.forEach(row => {
      const d = row.dec, cell = row.cells.dec;
      if (!d || !cell || row.state === 'skip') return;
      if (d.number || d.pending || d.currentId) out.shown = true;
      if (d.pending) { out.pending++; out.kinds[d.pending] = (out.kinds[d.pending] || 0) + 1; }
      else if (cell.state === 'fill' || cell.state === 'add') { if (d.create) creates.add(decisionKey(d.number)); else out.link++; }
      else if (cell.state === 'same' && d.number) out.same++;
    });
    out.create = creates.size;
    return out;
  }

  // Ce que le tableau dit des instances : la colonne n'apparaît que si l'export en cite ; les séances manquantes d'une instance connue (`validated`) sont créées à « Écrire » sans validation (01/12/2026) ;
  // les instances inconnues de Grist (une par nom d'export) sont les seules à trancher : le panneau propose l'instance de Grist qui correspond, une fois pour tous les projets du même nom.
  function summarizeInstances(rows) {
    const out = { shown: false, found: 0, types: [], validated: 0 };
    const byType = new Map();
    rows.forEach(row => {
      const m = row.inst;
      if (!m || m.state === 'none' || row.state === 'skip') return;
      out.shown = true;
      if (row.cells.inst && row.cells.inst.none) return; // « Pas d'instance pour ce projet » : rien à créer ni à choisir pour lui
      if (m.state === 'found') out.found++;
      else if (m.state === 'create') out.validated++;
      else if (m.state === 'type') { if (!byType.has(m.nName)) byType.set(m.nName, { nName: m.nName, name: m.name, typeKey: m.typeKey, candidates: m.candidates, dates: new Set(), projects: [] }); const t = byType.get(m.nName); t.projects.push(row.key); t.dates.add(m.date); }
    });
    out.types = Array.from(byType.values()).map(t => Object.assign(t, { dates: Array.from(t.dates).sort() }));
    return out;
  }

  // Les cellules en anomalie qui disent la même chose que celle-ci (« CTO Innov. 2024 » sur 12 projets) : une seule correction les règle.
  function similarBad(table, id) {
    const target = table.cellIndex.get(id);
    if (!target || target.state !== 'bad' || !APPLY_ALL_KINDS.includes(target.kind) || target.raw == null) return [];
    return Array.from(table.cellIndex.values()).filter(c => c.id !== id && c.state === 'bad' && c.kind === target.kind && c.raw === target.raw);
  }

  // Écarts (cases orange) qu'un même choix « Grist » ou « export » peut régler d'un coup (01/12/2026, Antoine : « valider, valider pour toutes les valeurs similaires, valider pour toute la colonne »).
  //  - `similar` : les autres écarts de la même colonne qui disent exactement la même chose (même valeur dans Grist ET même valeur dans l'export) ;
  //  - `column`  : tous les autres écarts de la colonne ;
  //  l'un et l'autre limités aux projets affichés quand `visibleKeys` est donné : le filtre et la recherche délimitent ce que touche le choix (ce qu'on ne voit pas n'est jamais modifié).
  // Jamais : un projet « à confirmer » (le rapprochement n'est pas tranché) ou écarté, une case déjà tranchée (ce n'est plus un écart), une case rouge (elle demande une vraie valeur).
  function bulkConf(table, id, visibleKeys) {
    const target = table.cellIndex.get(id), none = { similar: [], column: [] };
    if (!target || target.state !== 'conf') return none;
    const owner = new Map();
    table.rows.forEach(row => { Object.keys(row.cells).forEach(k => owner.set(row.cells[k].id, row)); row.lines.forEach(line => owner.set(line.cell.id, row)); });
    const eligible = Array.from(table.cellIndex.values()).filter(c => {
      const row = owner.get(c.id);
      return c.id !== id && c.state === 'conf' && c.kind === target.kind && row && row.state !== 'tbd' && row.state !== 'skip';
    });
    const shown = eligible.filter(c => !visibleKeys || visibleKeys.has(owner.get(c.id).key));
    return { similar: shown.filter(c => c.g === target.g && c.alt === target.alt), column: shown };
  }
  // Pose « Grist » (`side` = 'grist' : la valeur de Grist, la case devient identique) ou « export » (la valeur de l'export remplace celle de Grist) sur ces écarts. `edits` est modifié.
  function applySide(edits, cells, side) {
    cells.forEach(c => edits.set(c.id, side === 'grist' ? c.g : c.alt));
    return cells.length;
  }

  // Pose le choix de l'utilisateur sur une cellule (et sur celles qui disent la même chose, s'il le demande). `edits` est modifié.
  function applyChoice(table, edits, id, value, all) {
    const ids = [id];
    if (all) similarBad(table, id).forEach(c => ids.push(c.id));
    ids.forEach(cellId => edits.set(cellId, value === '__none' ? null : value));
    return ids.length;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 6. Plan d'écriture (déduit du tableau : rien n'est écrit tant que l'utilisateur n'a pas validé)
  // ---------------------------------------------------------------------------------------------------------------

  // Ne garde que les colonnes que Grist accepte d'écrire : inexistantes ou calculées, elles feraient refuser toute l'action.
  // Exception : les rangs OPE 2 à 4 de Projets (Ligne_OPE_2…) n'existent peut-être pas encore, la page les crée juste avant d'écrire (plan.neededRank).
  // Les colonnes de montants de Lignes_OPE (AMOUNT_COLUMNS) sont créées de même juste avant l'écriture (plan.neededAmounts).
  const isSlotColumn = (table, col) => (table === 'Projets' && (TEXT_IDS.has(col) || isShareColumn(col) || slotRanks().some(rank => rank > 1 && (slotColumn(rank) === col || opeCommentColumn(rank) === col)))) || (table === 'Lignes_OPE' && (AMOUNT_IDS.has(col) || INFO_IDS.has(col) || col === REVERSE_COLUMN || col === BAILLEUR_COLUMN));
  // Dates de fin (07/12/2026, Antoine) : l'import ne touche QUE la fin de l'OPE (`Lignes_OPE.Date_fin_OPE`, lue dans UB Invest). `Date_de_fin_Projet` (fin opérationnelle) ne compte pas, et
  // `Date_limite_financement` est saisie dans la fiche projet (elle diffère de la fin de l'OPE, notamment en cas de renouvellement) : aucune des deux n'est écrite, jamais, quoi qu'on choisisse.
  const NEVER_WRITTEN = { Projets: ['Date_debut_Projet', 'Date_de_fin_Projet', 'Date_limite_financement'] };
  // Les rangs d'un projet sans certaines lignes OPE : { fields, before } (une colonne par rang qui en porte une, valeur d'avant gardée pour l'annulation). `existing` : mise à jour déjà prévue sur ce
  // projet, dont les valeurs priment. Seules les listes de lignes changent : le budget, l'action et les commentaires du rang ne sont pas touchés, la ligne de Lignes_OPE n'est jamais supprimée.
  function rankRemoval(owner, ligneIds, existing) {
    const fields = {}, before = {};
    slotRanks().forEach(rank => {
      const column = slotColumn(rank), base = existing && column in existing.fields ? existing.fields[column] : owner[column], list = refListIds(base);
      if (!list.some(id => ligneIds.has(id))) return;
      fields[column] = ['L', ...list.filter(id => !ligneIds.has(id))];
      before[column] = existing && column in (existing.before || {}) ? existing.before[column] : (owner[column] == null ? ['L'] : owner[column]);
    });
    return { fields, before };
  }
  // Retirer d'un projet de Grist des lignes OPE, TOUT DE SUITE (Contrôle de gestion, 10/12/2026, Antoine : « j'ai cliqué sur retirer une OPE et j'ai ce message ») : la mise à jour de Projets, sans passer par
  // le tableau d'import (un dossier d'export sans N° OPE n'y a aucune ligne, aucun « Écrire » ne l'écrirait jamais). Rend { op } (à passer à `execute`, annulable avec son lot) ou { error } (la raison exacte).
  function planRemoveOpes(ctx, projectId, ligneIds) {
    const id = Number(projectId), owner = ctx && ctx.projectById ? ctx.projectById.get(id) : null;
    if (!owner) return { error: 'Projet introuvable dans Grist : relance la comparaison.' };
    const ids = new Set((ligneIds || []).map(Number)), { fields, before } = rankRemoval(owner, ids, null);
    if (!Object.keys(fields).length) return { error: 'Cette OPE n\'est plus rangée dans ce projet : relance la comparaison.' };
    const safe = writable(ctx, 'Projets', fields), lost = Object.keys(fields).filter(col => !(col in safe));
    if (lost.length) return { error: `la colonne ${lost[0]} de Projets est une formule : le widget ne peut pas y écrire` };
    const project = (ctx.projects || []).find(item => item.id === id);
    return { op: { table: 'Projets', kind: 'update', id, fields: safe, before, label: project ? project.label : '#' + id, moved: true }, columns: Object.keys(safe) };
  }
  function writable(ctx, table, fields) {
    const out = {}, never = NEVER_WRITTEN[table] || [];
    Object.keys(fields).forEach(col => { if (!never.includes(col) && (isSlotColumn(table, col) || ctx.hasColumn(table, col)) && !ctx.isFormula(table, col)) out[col] = fields[col]; });
    return out;
  }

  // Créer un projet SEUL, sans la fenêtre de création (Contrôle de gestion, 10/12/2026, Antoine : « dans le cadre des imports, pas besoin de passer par la modale, l'outil fait les ajouts directement dans Grist, c'est
  // tout l'intérêt de l'outil d'import ») : les mêmes champs que l'import donne à un projet qu'il crée (titre complet, acronyme, programme, aucune OPE, aucune notification), prêts à écrire en UNE opération annulable avec
  // son lot. Les champs de la fenêtre projet (porteur, budget, date limite…) ne sont PAS exigés ici : le projet se complète ensuite dans sa fiche. Rend { op } ou { error } (la raison exacte, dite à l'écran).
  const CREATED_FROM_CONTROL_NOTE = 'Créé depuis le contrôle de gestion (UB Invest) : à compléter (porteur, instance, budget…).';
  function planCreateProject(ctx, spec) {
    const title = text(spec && spec.titre);
    if (!title) return { error: 'Aucun titre de projet à créer.' };
    const same = (ctx.projects || []).find(item => item.nName === normalize(title));
    if (same) return { error: `Le projet « ${same.label} » existe déjà dans Grist.`, existing: same };
    const fields = writable(ctx, 'Projets', {
      Projet: title, Acronyme: text(spec.acronyme) || defaultAcronyme(title), Programme: Number(spec.programmeId) || 0, Ligne_OPE: ['L'],
      comentaire_general_Suivi_projet: CREATED_FROM_CONTROL_NOTE, remplissage_automatique_Notifications: 0
    });
    if (!('Projet' in fields)) return { error: 'la colonne « Titre complet » de Projets n\'est pas modifiable par le widget (formule ou absente)' };
    return { op: { table: 'Projets', kind: 'add', tmp: 'projet:control:' + normalize(title), fields, label: `Projet « ${title} » créé depuis le contrôle de gestion` } };
  }

  // Montants à écrire sur une ligne OPE : seulement ce qui change par rapport à la ligne de Grist (`current`, null pour une ligne à créer). L'export
  // fait foi : une valeur différente de Grist la remplace (ces colonnes sont créées et remplies par l'import, personne ne les saisit). Les colonnes de
  // suivi (Montants au, Envoi des montants) suivent seulement quand un montant change, pour que deux envois identiques n'écrivent rien.
  function amountFields(amounts, current) {
    if (!amounts) return null;
    const fields = {}, before = {};
    AMOUNT_COLUMNS.forEach(col => {
      if (AMOUNT_META.includes(col.id) || !(col.id in amounts)) return;
      const value = amounts[col.id], was = current ? current[col.id] : null;
      const same = col.type === 'Numeric' ? toNumber(was) != null && near(toNumber(was), value)
        : col.type === 'Date' ? (toNumber(was) || 0) === value : text(was) === text(value);
      if (same) return;
      fields[col.id] = value; before[col.id] = was === undefined ? null : was;
    });
    if (!Object.keys(fields).length) return null;
    AMOUNT_META.forEach(id => {
      if (!(id in amounts)) return;
      fields[id] = amounts[id]; before[id] = current && current[id] !== undefined ? current[id] : null;
    });
    return { fields, before };
  }

  // Libellé et ligne budgétaire à écrire sur une ligne OPE : seulement ce qui diffère du texte de Grist (`current`, null pour une ligne à créer). UB Invest fait foi (référentiel) : un texte déjà saisi à la main
  // est remplacé, mais sa valeur d'avant est gardée (annulation du lot) et dite dans le récap. Une valeur absente de l'export n'efface rien.
  function infoFields(infos, current) {
    if (!infos) return null;
    const fields = {}, before = {};
    INFO_COLUMNS.forEach(col => {
      const value = text(infos[col.id]);
      if (!value) return;
      const was = current ? current[col.id] : null;
      if (text(was) === value) return;
      fields[col.id] = value; before[col.id] = was == null ? '' : was;
    });
    return Object.keys(fields).length ? { fields, before } : null;
  }

  // Ce que la ligne du tableau écrit dans Projets pour la description et le commentaire finance : { colonne: texte }, ou null quand rien ne change.
  function textFields(row) {
    const out = {};
    TEXT_COLUMNS.forEach(col => { const t = row.texts && row.texts[col.key]; if (t && t.write) out[col.id] = t.e; });
    return Object.keys(out).length ? out : null;
  }
  function planFromTable(table, ctx) {
    const phase0 = [], phase1 = [], phaseD = [], phase2 = [], skipped = [], notReady = []; // phaseD : les décisions d'instances créées (elles citent une séance créée en phase1, et les projets les citent en phase2)
    const created = new Set(); // séances et instances déjà ajoutées au plan (une séance validée vaut pour tous les projets qui la partagent)
    let neededRank = 1; // plus haut rang OPE (1 à 4) écrit par ce plan : au-delà de 1, ses colonnes de Projets sont à créer avant l'écriture
    let neededTexts = false; // le plan écrit la description ou le commentaire finance : leurs colonnes de Projets sont à créer avant l'écriture
    let neededReverse = false; // le plan écrit « Reversé à » : sa colonne de Lignes_OPE est à créer avant l'écriture
    let neededBailleur = false; // le plan écrit des bailleurs : la colonne « Bailleur » de Lignes_OPE (liste de Grands programmes) est à créer ou convertir avant l'écriture
    const bailleursInconnus = []; // financeurs de l'export absents de la table Grands programmes : non écrits
    const noteUnknown = name => { if (!bailleursInconnus.some(item => normalize(item) === normalize(name))) bailleursInconnus.push(name); };
    const gaps = new Map(); // 01/12/2026 : pour chacun, les lignes OPE et les projets ÉCRITS qui restent sans ce bailleur (le message de confirmation le chiffre)
    let neededAmounts = false; // le plan écrit des montants : leurs colonnes de Lignes_OPE sont à créer avant l'écriture
    let neededInfo = false; // le plan écrit des libellés / lignes budgétaires : leurs colonnes de Lignes_OPE sont à créer avant l'écriture
    const infoRefusees = []; // colonnes de libellé / ligne budgétaire de Lignes_OPE qui sont des FORMULES : rien n'y est écrit (dit dans le bilan, jamais en silence)
    const noteInfoRefusee = col => { if (!infoRefusees.includes(col)) infoRefusees.push(col); };
    const neededShare = new Map(); // colonnes « sans masse » de Projets que ce plan écrit et qui n'existent pas encore : { colonne -> { rank, year } }, créées avant l'écriture
    const neededChoices = []; // statuts écrits par ce plan que la liste de choix de Projets.Statut_operationnel_projet n'a pas : à y ajouter avant l'écriture
    const moves = []; // { ownerId, ligneId } : OPE prises à un autre projet
    // Les cases « sans masse » d'une ligne du tableau (la part de chaque OPE du projet), prêtes à écrire dans Projets : { column, year, rank, value, before, create }.
    const sharesOf = row => row.lines.filter(line => line.share && line.share.write).flatMap(line => line.share.cells.map(cell => Object.assign({ rank: line.share.rank }, cell)));
    // Grands programmes à AJOUTER (choix « Ajouter MESRI », 07/12/2026) : seuls ceux qu'une ligne OPE écrite par ce plan cite sont créés (phase 0, avant les lignes) ; les lignes les citent par { tmp }.
    const usedGrands = new Map(); // tmp -> grand programme à créer
    const grandRef = id => (id > 0 ? id : { tmp: ctx.grands.byId.get(id).tmp });
    const useGrands = value => { if (Array.isArray(value)) value.forEach(item => { if (item && typeof item === 'object' && item.tmp && !usedGrands.has(item.tmp)) usedGrands.set(item.tmp, Array.from(ctx.grands.byId.values()).find(g => g.tmp === item.tmp)); }); };
    const counts = { correspondances: 0, opesRetirees: 0, projetsCrees: 0, projetsLies: 0, opesCreees: 0, opesCompletees: 0, montantsEcrits: 0, libellesEcrits: 0, reversesEcrits: 0, bailleursEcrits: 0, grandsCrees: 0, seancesCreees: 0, instancesCreees: 0, instancesRattachees: 0, decisionsCreees: 0, decisionsRattachees: 0, textesEcrits: 0, partsEcrites: 0, dejaAJour: 0, misDeCote: 0, aConfirmer: 0, ecarts: table.ecarts, programmesRenommes: 0, rattaches: 0, typesQualifies: 0 };
    const scope = table.scope || null; // plan d'un seul dossier : ni renommage de programme, ni correspondance, ni rattachement d'autres dossiers
    (scope ? [] : (table.renames || [])).forEach(rename => {
      phase1.push({ table: 'Programmes', kind: 'update', id: rename.id, fields: { Programme: rename.to }, before: { Programme: rename.from }, label: `Programme « ${rename.from} » renommé « ${rename.to} »` });
      counts.programmesRenommes++;
    });
    // Correspondances retenues (04/12/2026) : une mise à jour de la colonne Noms_UB_Invest par programme, structure ou instance dont les noms changent (valeur d'avant gardée : annulable avec le lot).
    const co = scope ? null : table.correspondances;
    (co ? co.ops : []).forEach(op => { phase1.push(op); counts.correspondances++; });
    const opeRef = new Map(); // N° OPE (clé) -> id existant ou { tmp }
    const programmeId = label => { const p = ctx.programmeList.find(item => item.label === label); return p ? p.id : 0; };
    const structureId = label => { const s = ctx.structureList.find(item => item.label === label); return s ? s.id : 0; };
    // Séance à rattacher au projet (cellule « Instance rattachée » à écrire) : l'id d'une séance de Grist, ou une référence vers la séance créée par ce plan (dont l'instance, si elle est à créer, passe avant).
    const createSeance = m => {
      if (!created.has(m.tmp)) {
        if (m.newType && !created.has(m.typeTmp)) {
          phase0.push({ table: 'Instances', kind: 'add', tmp: m.typeTmp, fields: { Instances: m.name }, label: `Instance « ${m.name} »` });
          created.add(m.typeTmp); counts.instancesCreees++;
        }
        phase1.push({ table: 'Suivi_Instance', kind: 'add', tmp: m.tmp, fields: { Instance: m.newType ? { tmp: m.typeTmp } : m.type.id, date: unixOfIso(m.date), Numero: '' }, label: `Séance ${m.typeName} du ${m.date}` });
        created.add(m.tmp); counts.seancesCreees++;
      }
      return { tmp: m.tmp };
    };
    const seanceRef = row => {
      const cell = row.cells.inst, m = row.inst;
      if (!ctx.instance.on || !cell || (cell.state !== 'fill' && cell.state !== 'add') || !cell.v) return null;
      const known = ctx.instance.seanceByLabel.get(cell.v);
      if (known) return known.id;
      if (!m || m.state !== 'create' || !m.validated || cell.v !== m.label) return null;
      return createSeance(m);
    };
    // N° de décision à relier au projet : la ligne de la table des décisions d'instances qui porte ce n° (id), ou la décision CRÉÉE ici (une seule fois par n°, partagée par les projets qui la citent) sous la séance du
    // même jour que l'instance de la ligne (celle de Grist, ou la séance que ce plan crée). Rien si le n° n'est pas celui que la case propose, ou si la séance manque.
    const createdDecisions = new Map();
    const decisionRef = row => {
      const cell = row.cells.dec, d = row.dec;
      if (!d || !cell || (cell.state !== 'fill' && cell.state !== 'add') || !cell.v || decisionKey(cell.v) !== decisionKey(d.number)) return null;
      if (d.targetId) return d.targetId;
      if (!d.create || !row.inst) return null;
      const tmp = 'decision:' + decisionKey(d.number);
      if (!createdDecisions.has(tmp)) {
        const m = row.inst, seance = m.state === 'found' ? m.seance.id : (m.state === 'create' && m.validated ? createSeance(m) : null);
        if (seance == null) return null;
        phaseD.push({ table: DECISION_TABLE, kind: 'add', tmp, fields: { [DECISION_NUMBERS]: d.number, [DECISION_SEANCE]: seance }, label: `Décision ${d.number}` });
        createdDecisions.set(tmp, true); counts.decisionsCreees++;
      }
      return { tmp };
    };
    table.rows.forEach(row => {
      if (scope && !scope.has(row.key)) return;
      if (row.entry.bare) return; // un dossier SANS N° OPE n'est jamais écrit par « Écrire » : son rattachement s'écrit tout de suite (ImportHistoriquePage.linkProjectNow), le tableau ne le prête qu'au Contrôle de gestion
      const entry = row.entry;
      if (row.state === 'skip') { counts.misDeCote++; skipped.push({ entry, reason: row.decision.reason }); return; }
      if (row.state === 'tbd' || row.anomalies) { counts.aConfirmer++; notReady.push({ entry, status: row.match.status }); return; }
      let changed = false, lost = [];
      const refs = [];
      row.lines.forEach(line => {
        if (ctx.withBailleur && line.bailleur) line.bailleur.unknown.forEach(name => {
          const gk = normalize(name); // « MESRI » et « mesri » sont le même financeur
          if (!gaps.has(gk)) gaps.set(gk, { name, lignes: new Set(), projets: new Set() });
          gaps.get(gk).lignes.add(line.key); gaps.get(gk).projets.add(entry.key);
        });
        const known = opeRef.get(line.key);
        if (known !== undefined) { refs.push(known); return; }
        const sid = line.cell.v ? structureId(line.cell.v) : 0;
        const amount = ctx.withAmounts ? amountFields(line.amounts, line.ligne) : null;
        const info = ctx.withInfo ? infoFields(line.infos, line.ligne) : null; // libellé et ligne budgétaire : un réglage du contexte comme les montants (la page l'allume)
        const infoWritable = info ? writable(ctx, 'Lignes_OPE', info.fields) : {};
        if (info) Object.keys(info.fields).filter(col => !(col in infoWritable)).forEach(noteInfoRefusee);
        if (line.existingId) {
          refs.push(line.existingId); opeRef.set(line.key, line.existingId);
          let op = null, counted = false; // `counted` : la ligne est déjà comptée « complétée » (structure posée) ; la reprise du N° OPE ne la compte pas deux fois
          if (line.cell.state === 'fill' && sid) {
            const fields = writable(ctx, 'Lignes_OPE', { installe_chez: sid });
            if (Object.keys(fields).length) {
              op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields, before: { installe_chez: isEmptyRef(line.ligne.installe_chez) ? 0 : line.ligne.installe_chez }, label: `OPE ${line.ope}`, entry: entry.key };
              counts.opesCompletees++; counted = true; changed = true;
            }
          }
          // « Reversé à » : le partenaire cité par l'export sur une ligne de reversement (« Installé chez » n'est pas touchée). Le widget crée la colonne juste avant d'écrire.
          if (line.reverse && line.reverse.write) {
            const rid = structureId(line.reverse.e);
            const fields = rid ? writable(ctx, 'Lignes_OPE', { [REVERSE_COLUMN]: rid }) : {};
            if (Object.keys(fields).length) {
              if (!op) op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields: {}, before: {}, label: `OPE ${line.ope}`, entry: entry.key };
              Object.assign(op.fields, fields); op.before[REVERSE_COLUMN] = isEmptyRef(line.ligne[REVERSE_COLUMN]) ? 0 : line.ligne[REVERSE_COLUMN];
              counts.reversesEcrits++; neededReverse = true; changed = true;
            }
          }
          // Bailleur : ajouté à ceux déjà notés (RefList = ['L', ...]) ; la valeur d'avant est gardée pour l'annulation du lot.
          if (line.bailleur && line.bailleur.on) line.bailleur.unknown.forEach(noteUnknown);
          if (line.bailleur && line.bailleur.write) {
            const fields = writable(ctx, 'Lignes_OPE', { [BAILLEUR_COLUMN]: ['L', ...line.bailleur.gIds, ...line.bailleur.addIds.map(grandRef)] });
            if (BAILLEUR_COLUMN in fields) useGrands(fields[BAILLEUR_COLUMN]);
            if (Object.keys(fields).length) {
              if (!op) op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields: {}, before: {}, label: `OPE ${line.ope}`, entry: entry.key };
              Object.assign(op.fields, fields); op.before[BAILLEUR_COLUMN] = line.ligne[BAILLEUR_COLUMN] === undefined ? null : (hasBailleurNames(line.ligne[BAILLEUR_COLUMN]) ? ['L', ...line.bailleur.gIds] : line.ligne[BAILLEUR_COLUMN]);
              counts.bailleursEcrits++; neededBailleur = true; changed = true;
            }
          }
          if (amount) {
            const fields = writable(ctx, 'Lignes_OPE', amount.fields);
            if (Object.keys(fields).length) {
              if (!op) op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields: {}, before: {}, label: `OPE ${line.ope}`, entry: entry.key };
              Object.keys(fields).forEach(col => { op.fields[col] = fields[col]; op.before[col] = amount.before[col]; });
              counts.montantsEcrits++; changed = true; neededAmounts = true;
            }
          }
          if (Object.keys(infoWritable).length) {
            if (!op) op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields: {}, before: {}, label: `OPE ${line.ope}`, entry: entry.key };
            Object.keys(infoWritable).forEach(col => { op.fields[col] = infoWritable[col]; op.before[col] = info.before[col]; });
            counts.libellesEcrits++; changed = true; neededInfo = true;
          }
          // Ligne du projet SANS N° OPE (OPE 1 créée à la main) : elle reçoit celui de l'export, aucune nouvelle ligne n'est créée à côté ; la valeur d'avant (vide) est gardée pour l'annulation du lot.
          if (line.adopt) {
            const fields = writable(ctx, 'Lignes_OPE', { N_OPE: line.ope });
            if (Object.keys(fields).length) {
              if (!op) op = { table: 'Lignes_OPE', kind: 'update', id: line.existingId, fields: {}, before: {}, label: `OPE ${line.ope}`, entry: entry.key };
              if (!counted) { counts.opesCompletees++; counted = true; } // 15/12/2026 : comptée même quand des montants l'ont déjà ouverte (sinon la reprise du N° OPE n'apparaissait dans aucune tuile)
              Object.assign(op.fields, fields); op.before.N_OPE = text(line.ligne.N_OPE); changed = true;
            }
          }
          if (op) phase1.push(op);
        } else {
          const tmp = 'ope:' + line.key;
          refs.push({ tmp }); opeRef.set(line.key, { tmp });
          const bailleurIds = ctx.withBailleur && line.bailleur ? line.bailleur.eIds.map(grandRef) : [];
          if (ctx.withBailleur && line.bailleur) line.bailleur.unknown.forEach(noteUnknown);
          const fields = writable(ctx, 'Lignes_OPE', Object.assign({ N_OPE: line.ope, installe_chez: sid }, amount ? amount.fields : {}, info ? info.fields : {}, bailleurIds.length ? { [BAILLEUR_COLUMN]: ['L', ...bailleurIds] } : {}));
          if (amount && Object.keys(amount.fields).some(col => col in fields)) { counts.montantsEcrits++; neededAmounts = true; }
          if (Object.keys(infoWritable).length) { counts.libellesEcrits++; neededInfo = true; }
          if (BAILLEUR_COLUMN in fields) { counts.bailleursEcrits++; neededBailleur = true; useGrands(fields[BAILLEUR_COLUMN]); }
          phase1.push({ table: 'Lignes_OPE', kind: 'add', tmp, fields, label: `OPE ${line.ope}`, entry: entry.key });
          counts.opesCreees++; changed = true;
        }
      });
      const c = row.cells;
      if (row.state === 'add') {
        const fields = { Projet: c.name.v, Acronyme: c.acr.v || defaultAcronyme(entry.name), Programme: c.prog.v ? programmeId(c.prog.v) : 0 };
        // Chaque N° OPE du projet dans son rang : Ligne_OPE (OPE 1), Ligne_OPE_2, _3, _4. Le rang 1 est toujours écrit (liste vide au besoin).
        fields.Ligne_OPE = ['L'];
        row.lines.forEach((line, i) => { neededRank = Math.max(neededRank, line.rank); if (!fields[line.column]) fields[line.column] = ['L']; fields[line.column].push(refs[i]); });
        if (c.stat.v) fields.Statut_operationnel_projet = c.stat.v;
        if (c.stat.v && c.stat.willAdd && !neededChoices.includes(c.stat.v)) neededChoices.push(c.stat.v);
        const texts = ctx.withTexts ? textFields(row) : null;
        if (texts) { Object.assign(fields, texts); counts.textesEcrits++; neededTexts = true; }
        sharesOf(row).forEach(cell => { fields[cell.column] = cell.value; if (cell.create) neededShare.set(cell.column, { rank: cell.rank, year: cell.year }); });
        if (row.type.write) fields.Type_projet = row.type.edit;
        if (row.parentId) fields[PARENT_COLUMN] = row.parentId;
        row.lines.forEach(line => { if (line.comment.write) { fields[line.comment.column] = line.comment.final; neededRank = Math.max(neededRank, line.rank); } });
        fields.comentaire_general_Suivi_projet = row.projectComment.write ? row.projectComment.edit : CREATED_NOTE;
        { const ref = seanceRef(row); if (ref != null) { fields[SEANCE_COLUMN] = ref; counts.instancesRattachees++; } }
        { const ref = decisionRef(row); if (ref != null) { fields[DECISION_COLUMN] = ref; counts.decisionsRattachees++; } }
        // Valeur par défaut de la colonne : créerait une ligne Notifications pour chaque projet importé. 0 = aucune.
        fields.remplissage_automatique_Notifications = 0;
        phase2.push({ table: 'Projets', kind: 'add', tmp: 'projet:' + entry.key, fields: writable(ctx, 'Projets', fields), label: entry.name, entry: entry.key });
        if (sharesOf(row).length) counts.partsEcrites++;
        counts.projetsCrees++; changed = true;
      } else {
        const project = row.target, fields = {}, before = {};
        const put = (col, value, was) => { fields[col] = value; before[col] = was; };
        if (c.name.state === 'fill') put('Projet', c.name.v, project.Projet == null ? '' : project.Projet);
        if (c.acr.state === 'fill') put('Acronyme', c.acr.v, project.Acronyme == null ? '' : project.Acronyme);
        if (c.prog.state === 'fill') put('Programme', programmeId(c.prog.v), isEmptyRef(project.Programme) ? 0 : project.Programme);
        if (c.stat.state === 'fill') put('Statut_operationnel_projet', c.stat.v, project.Statut_operationnel_projet == null ? '' : project.Statut_operationnel_projet);
        if (row.type.write) put('Type_projet', row.type.edit, project.Type_projet == null ? '' : project.Type_projet);
        // Commentaires saisis dans le panneau : l'ancienne valeur est gardée pour l'annulation du lot.
        row.lines.forEach(line => { if (line.comment.write) { put(line.comment.column, line.comment.final, project[line.comment.column] == null ? '' : project[line.comment.column]); neededRank = Math.max(neededRank, line.rank); } });
        if (row.projectComment.write) put(PROJECT_COMMENT_COLUMN, row.projectComment.edit, project[PROJECT_COMMENT_COLUMN] == null ? '' : project[PROJECT_COMMENT_COLUMN]);
        // Les lignes à rattacher s'ajoutent à la liste de leur rang (jamais retirées, jamais déplacées d'un rang à l'autre).
        if (row.cells.inst && row.cells.inst.state === 'fill') { const ref = seanceRef(row); if (ref != null) { put(SEANCE_COLUMN, ref, isEmptyRef(project[SEANCE_COLUMN]) ? 0 : project[SEANCE_COLUMN]); counts.instancesRattachees++; } }
        if (row.cells.dec && row.cells.dec.state === 'fill') { const ref = decisionRef(row); if (ref != null) { put(DECISION_COLUMN, ref, isEmptyRef(project[DECISION_COLUMN]) ? 0 : project[DECISION_COLUMN]); counts.decisionsRattachees++; } }
        const toAddByColumn = new Map();
        row.lines.forEach((line, i) => {
          const ref = line.needsLink || line.isNew ? refs[i] : null;
          if (ref == null || (typeof ref !== 'object' && refListIds(project[line.column]).includes(ref))) return;
          neededRank = Math.max(neededRank, line.rank);
          pushTo(toAddByColumn, line.column, ref);
        });
        toAddByColumn.forEach((toAdd, column) => put(column, ['L', ...refListIds(project[column]), ...toAdd], project[column] == null ? ['L'] : project[column]));
        const texts = ctx.withTexts ? textFields(row) : null;
        if (texts) Object.keys(texts).forEach(col => put(col, texts[col], project[col] == null ? '' : project[col]));
        const shareCells = sharesOf(row);
        shareCells.forEach(cell => put(cell.column, cell.value, cell.before));
        const safe = writable(ctx, 'Projets', fields);
        lost = Object.keys(fields).filter(col => !(col in safe));
        row.lostCols = lost.slice(); // colonnes que ce dossier voulait écrire et que Grist n'accepte pas (formule ou absente) : le contrôle de gestion le dit au lieu de poser un choix qui ne s'écrira jamais
        Object.keys(before).forEach(col => { if (!(col in safe)) delete before[col]; });
        if (Object.keys(safe).length) {
          phase2.push({ table: 'Projets', kind: 'update', id: project.id, fields: safe, before, label: ctx.projects.find(p => p.id === project.id).label, entry: entry.key });
          // Un projet dont seule la description ou le commentaire change n'est pas « complété » : il a son propre compteur.
          // (point 17) ni l'instance rattachée (compteur et tableau « Instances rattachées »), ni les textes : « complété » = nom, acronyme, programme, statut, type, commentaires, OPE rangées.
          if (Object.keys(safe).some(col => !TEXT_IDS.has(col) && col !== SEANCE_COLUMN && col !== DECISION_COLUMN && !isShareColumn(col))) counts.projetsLies++;
          if (texts) { counts.textesEcrits++; neededTexts = true; }
          if (shareCells.some(cell => cell.column in safe)) { counts.partsEcrites++; shareCells.forEach(cell => { if (cell.create && cell.column in safe) neededShare.set(cell.column, { rank: cell.rank, year: cell.year }); }); }
          changed = true;
        }
      }
      // OPE déplacées (04/12/2026) : les lignes OPE que cette ligne de l'export prend à un autre projet (réponse « Déplacer ici » à « N° OPE déjà utilisé »), retirées de leur projet d'origine plus bas.
      row.lines.forEach(line => { if (line.conflict && line.conflict.move && line.existingId) (line.conflict.ownerIds || []).forEach(ownerId => moves.push({ ownerId: Number(ownerId), ligneId: Number(line.existingId) })); });
      // Rattachements (04/12/2026) : une mise à jour de Projets par ligne rattachée (Projet parent) ou qualifiée (Type), avec sa valeur d'avant : le lot reste annulable.
      if (row.rattach && global.ImportRattachements) {
        global.ImportRattachements.planOps(row, ctx, writable, rattachHelpers()).forEach(op => {
          phase2.push(op); changed = true;
          if (PARENT_COLUMN in op.fields) counts.rattaches++;
          if ('Type_projet' in op.fields) counts.typesQualifies++;
        });
      }
      if (!changed) {
        counts.dejaAJour++;
        // 04/12/2026 (Antoine : « modifications dit 3 mais aucun projet listé », pied « 3 à écrire » et « Rien à écrire ») : un projet classé « Modification » dont le plan n'écrit rien (colonne en formule ou
        // absente de Projets, valeur déjà rattachée…) n'est pas « à écrire » : `buildTable` le range en « Inchangé » avec la raison, pour que les compteurs et le bouton disent la même chose.
        if (row.state === 'mod') row.noOpWhy = lost.length ? `colonne non écrivable dans Projets (formule ou absente) : ${lost.join(', ')}` : 'rien à écrire (déjà identique ou déjà rattaché)';
      }
    });
    // Retrait des OPE déplacées : UNE mise à jour par projet d'origine (ses rangs Ligne_OPE, Ligne_OPE_2… sans les lignes déplacées), fusionnée avec une mise à jour déjà prévue sur ce projet, valeur d'avant
    // gardée pour l'annulation du lot. Placé après les écritures des projets qui reçoivent l'OPE : si l'une échoue, l'OPE n'est pas déjà retirée de son projet.
    if (!scope && table.extras && global.ImportSensInverse) global.ImportSensInverse.removals(table.extras).forEach(item => moves.push(item)); // retraits décidés depuis « Dans Grist, à vérifier »
    if (moves.length) {
      const byOwner = new Map();
      moves.forEach(({ ownerId, ligneId }) => { if (!byOwner.has(ownerId)) byOwner.set(ownerId, new Set()); byOwner.get(ownerId).add(ligneId); });
      byOwner.forEach((ligneIds, ownerId) => {
        const owner = ctx.projectById.get(ownerId);
        if (!owner) return;
        const existing = phase2.find(op => op.table === 'Projets' && op.kind === 'update' && Number(op.id) === ownerId);
        const { fields, before } = rankRemoval(owner, ligneIds, existing);
        const safe = writable(ctx, 'Projets', fields);
        if (!Object.keys(safe).length) return;
        Object.keys(before).forEach(col => { if (!(col in safe)) delete before[col]; });
        if (existing) { Object.assign(existing.fields, safe); existing.before = Object.assign({}, before, existing.before || {}); }
        else phase2.push({ table: 'Projets', kind: 'update', id: ownerId, fields: safe, before, label: ctx.projects.find(p => p.id === ownerId).label, entry: null, moved: true });
        counts.opesRetirees += Array.from(ligneIds).filter(id => Object.keys(safe).some(col => refListIds(owner[col]).includes(id))).length;
      });
    }
    // Grands programmes ajoutés (07/12/2026) : créés en premier (phase 0), les lignes OPE écrites les citent par { tmp } ; le nom est celui de l'export.
    const grandsAjoutes = [];
    usedGrands.forEach((item, tmp) => {
      phase0.push({ table: BAILLEUR_TABLE, kind: 'add', tmp, fields: { [ctx.grands.nameColumn]: item.name }, label: `Grand programme « ${item.name} »` });
      counts.grandsCrees++; grandsAjoutes.push(item.name);
    });
    // « Sans dossier » : les lignes que l'export ne cite pas et qu'on rattache à un projet (Projet parent), avec leur valeur d'avant pour annuler.
    if (!scope && table.orphans && global.ImportRattachements) global.ImportRattachements.orphanOps(table.orphans, ctx, writable, rattachHelpers()).forEach(op => { phase2.push(op); counts.rattaches++; });
    return { phase0, phase1, phaseD, phase2, skipped, notReady, counts, actionCount: phase0.length + phase1.length + phaseD.length + phase2.length, neededRank, neededAmounts, neededInfo, infoRefusees, neededShare: Array.from(neededShare, ([column, at]) => ({ column, rank: at.rank, year: at.year })), neededReverse, neededBailleur, grandsAjoutes, bailleursInconnus, bailleursManquants: bailleursInconnus.map(name => { const gap = gaps.get(normalize(name)); return { name, lignes: gap ? gap.lignes.size : 0, projets: gap ? gap.projets.size : 0 }; }), neededTexts, neededChoices, neededAliases: co ? co.tables : [] };
  }

  // Raccourci : le plan d'écriture directement depuis les entrées (sans tableau).
  const buildPlan = args => buildTable(args).plan;

  // ---------------------------------------------------------------------------------------------------------------
  // 7. Écriture par lots, journal, annulation
  // ---------------------------------------------------------------------------------------------------------------

  const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '');
  const resolveRefs = (fields, ids) => {
    const out = {};
    Object.keys(fields).forEach(col => {
      const value = fields[col];
      out[col] = Array.isArray(value) ? value.map(item => (item && typeof item === 'object' && item.tmp ? ids.get(item.tmp) : item))
        : value && typeof value === 'object' && value.tmp ? ids.get(value.tmp) : value; // une référence simple (Projets.Instance_ratachee) vers une ligne créée dans le même lot
    });
    return out;
  };
  const toAction = (op, ids) => {
    const fields = resolveRefs(op.fields, ids);
    return op.kind === 'add' ? ['AddRecord', op.table, null, fields] : ['UpdateRecord', op.table, op.id, fields];
  };

  // io = { apply(actions) -> Promise<retValues[]>, addJournal(rows) -> Promise, now() -> Date }
  async function execute(plan, io) {
    const when = io.now ? io.now() : new Date();
    const lot = 'LOT-' + stamp(when), horodatage = when.toISOString();
    const ids = new Map(), result = { lot, ajouts: { Lignes_OPE: [], Projets: [] }, modifs: { Lignes_OPE: [], Projets: [] }, journalise: 0, error: null };
    const listOf = (kind, table) => { if (!result[kind][table]) result[kind][table] = []; return result[kind][table]; }; // une autre table (Depenses_OPE : import du détail)
    const run = async ops => {
      for (let start = 0; start < ops.length; start += CHUNK) {
        const chunk = ops.slice(start, start + CHUNK);
        let returned;
        try { returned = await io.apply(chunk.map(op => toAction(op, ids))); }
        catch (error) { result.error = error; return false; }
        const rows = chunk.map((op, i) => {
          const id = op.kind === 'add' ? Number(returned[i]) : op.id;
          if (op.kind === 'add') { ids.set(op.tmp, id); listOf('ajouts', op.table).push(id); } else listOf('modifs', op.table).push(id);
          return { Lot: lot, Horodatage: horodatage, Table_modifiee: op.table, Ligne: id, Operation: op.kind === 'add' ? 'ajout' : 'modif', Apres: JSON.stringify(resolveRefs(op.fields, ids)), Avant: JSON.stringify(op.before || null), Annule: false };
        });
        try { await io.addJournal(rows); result.journalise += rows.length; }
        catch (error) { result.error = result.error || error; result.journalError = true; return false; }
      }
      return true;
    };
    // phase0 : les lignes dont d'autres dépendent dans le même temps (une instance créée, que la séance créée juste après référence) ; phaseD : les décisions créées (sous une séance de phase1), citées ensuite par les projets (phase2).
    if (await run(plan.phase0 || []) && await run(plan.phase1) && await run(plan.phaseD || [])) await run(plan.phase2);
    return result;
  }

  const sameValue = (a, b) => (a == null && b == null) || JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const rowMatches = (row, expected) => Object.keys(expected).every(col => sameValue(row[col], expected[col]) || (isEmptyRef(row[col]) && isEmptyRef(expected[col]) && !Array.isArray(expected[col])));

  // Annule un lot : remet les champs d'avant sur ce que l'outil a modifié, supprime ce qu'il a créé. Rien n'est touché quand la ligne
  // a changé depuis (modifiée à la main, ou encore utilisée par un autre projet) : elle est rendue dans `skipped` avec la raison.
  function planUndo(journalRows, lot, tables) {
    const rows = journalRows.filter(row => row.Lot === lot && !row.Annule).sort((a, b) => Number(b.id) - Number(a.id));
    const find = (table, id) => (tables[table] || []).find(row => Number(row.id) === Number(id));
    const actions = [], skipped = [], done = [];
    const removeProjects = new Set();
    const restoredRefs = new Map(); // projet -> colonne de rang (Ligne_OPE, Ligne_OPE_2…) -> lignes OPE qu'elle aura une fois les modifications défaites
    const restoredSeance = new Map(); // projet -> séance rattachée une fois les modifications défaites
    const restoredDecision = new Map(); // projet -> décision d'instance reliée une fois les modifications défaites
    const restoredBailleur = new Map(); // ligne OPE -> bailleurs qu'elle aura une fois les modifications défaites
    const restoredProgramme = new Map(); // projet -> programme qu'il aura une fois les modifications défaites
    const removedLignes = new Set(); // lignes OPE créées par le lot, supprimées par l'annulation
    rows.filter(r => r.Operation === 'modif').forEach(row => {
      const current = find(row.Table_modifiee, row.Ligne), after = JSON.parse(row.Apres || '{}'), before = JSON.parse(row.Avant || '{}');
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, after)) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      actions.push(['UpdateRecord', row.Table_modifiee, Number(row.Ligne), before]); done.push(row.id);
      if (row.Table_modifiee === 'Projets' && SEANCE_COLUMN in before) restoredSeance.set(Number(row.Ligne), Number(before[SEANCE_COLUMN]) || 0);
      if (row.Table_modifiee === 'Projets' && DECISION_COLUMN in before) restoredDecision.set(Number(row.Ligne), Number(before[DECISION_COLUMN]) || 0);
      if (row.Table_modifiee === 'Lignes_OPE' && BAILLEUR_COLUMN in before) restoredBailleur.set(Number(row.Ligne), bailleurIdsOf(before[BAILLEUR_COLUMN]));
      if (row.Table_modifiee === 'Projets' && 'Programme' in before) restoredProgramme.set(Number(row.Ligne), Number(before.Programme) || 0);
      if (row.Table_modifiee === 'Projets') slotRanks().forEach(rank => {
        const column = slotColumn(rank);
        if (!(column in before)) return;
        if (!restoredRefs.has(Number(row.Ligne))) restoredRefs.set(Number(row.Ligne), new Map());
        restoredRefs.get(Number(row.Ligne)).set(column, refListIds(before[column]));
      });
    });
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === 'Projets').forEach(row => {
      const current = find('Projets', row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      actions.push(['RemoveRecord', 'Projets', Number(row.Ligne)]); removeProjects.add(Number(row.Ligne)); done.push(row.id);
    });
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === 'Lignes_OPE').forEach(row => {
      const current = find('Lignes_OPE', row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      const stillUsed = (tables.Projets || []).some(project => !removeProjects.has(Number(project.id))
        && slotRanks().some(rank => {
          const column = slotColumn(rank), restored = restoredRefs.get(Number(project.id));
          return (restored && restored.has(column) ? restored.get(column) : refListIds(project[column])).includes(Number(row.Ligne));
        }));
      if (stillUsed) { skipped.push({ row, why: 'encore utilisée par un projet' }); return; }
      actions.push(['RemoveRecord', 'Lignes_OPE', Number(row.Ligne)]); removedLignes.add(Number(row.Ligne)); done.push(row.id);
    });
    // Séances créées par l'import (30/11/2026) : supprimées si personne n'y a touché, qu'aucun projet restant ne les cite, et qu'aucune donnée de la page Instances n'y est saisie ; puis les
    // instances créées avec elles, si plus aucune séance ne s'y rattache.
    const SEANCE_INPUTS = ['Commentaire', 'Heure', 'Salle', 'Option_de_salle', 'Mail_invitation_le', 'Mail_CR_le', 'Liste_des_present_es', 'listes_des_excuses'];
    const hasValue = value => !(value == null || value === '' || value === 0 || (Array.isArray(value) && refListIds(value).length === 0));
    // Décisions d'instances créées par l'import (14/12/2026) : supprimées avant leurs séances, si personne n'y a touché et qu'aucun projet restant ne les cite (une fois les liens d'avant remis).
    const removedDecisions = new Set();
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === DECISION_TABLE).forEach(row => {
      const current = find(DECISION_TABLE, row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      const stillUsed = (tables.Projets || []).some(project => !removeProjects.has(Number(project.id))
        && (restoredDecision.has(Number(project.id)) ? restoredDecision.get(Number(project.id)) : refIdOf(project[DECISION_COLUMN])) === Number(row.Ligne));
      if (stillUsed) { skipped.push({ row, why: 'encore utilisée par un projet' }); return; }
      actions.push(['RemoveRecord', DECISION_TABLE, Number(row.Ligne)]); removedDecisions.add(Number(row.Ligne)); done.push(row.id);
    });
    const removedSeances = new Set();
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === 'Suivi_Instance').forEach(row => {
      const current = find('Suivi_Instance', row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      if (SEANCE_INPUTS.some(col => hasValue(current[col]))) { skipped.push({ row, why: 'séance déjà utilisée dans la page Instances' }); return; }
      const stillUsed = (tables.Projets || []).some(project => !removeProjects.has(Number(project.id))
        && (restoredSeance.has(Number(project.id)) ? restoredSeance.get(Number(project.id)) : Number(project[SEANCE_COLUMN]) || 0) === Number(row.Ligne));
      if (stillUsed) { skipped.push({ row, why: 'encore utilisée par un projet' }); return; }
      if ((tables[DECISION_TABLE] || []).some(decision => !removedDecisions.has(Number(decision.id)) && refIdOf(decision[DECISION_SEANCE]) === Number(row.Ligne))) { skipped.push({ row, why: 'encore utilisée par une décision' }); return; }
      actions.push(['RemoveRecord', 'Suivi_Instance', Number(row.Ligne)]); removedSeances.add(Number(row.Ligne)); done.push(row.id);
    });
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === 'Instances').forEach(row => {
      const current = find('Instances', row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      const stillUsed = (tables.Suivi_Instance || []).some(seance => !removedSeances.has(Number(seance.id)) && Number(seance.Instance) === Number(row.Ligne));
      if (stillUsed) { skipped.push({ row, why: 'encore utilisée par une séance' }); return; }
      actions.push(['RemoveRecord', 'Instances', Number(row.Ligne)]); done.push(row.id);
    });
    // Grands programmes ajoutés par le lot (07/12/2026, « Ajouter MESRI aux Grands programmes ») : supprimés si personne n'y a touché et qu'aucune ligne OPE restante ne le cite (une fois les bailleurs d'avant remis).
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === BAILLEUR_TABLE).forEach(row => {
      const current = find(BAILLEUR_TABLE, row.Ligne), id = Number(row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      const stillUsed = (tables.Lignes_OPE || []).some(ligne => !removedLignes.has(Number(ligne.id)) && (restoredBailleur.has(Number(ligne.id)) ? restoredBailleur.get(Number(ligne.id)) : bailleurIdsOf(ligne[BAILLEUR_COLUMN])).includes(id))
        || (tables.Instance_Points || []).some(point => bailleurIdsOf(point.Grands_programmes).includes(id));
      if (stillUsed) { skipped.push({ row, why: 'encore utilisé par une ligne OPE' }); return; }
      actions.push(['RemoveRecord', BAILLEUR_TABLE, id]); done.push(row.id);
    });
    // Programmes ajoutés par le lot (07/12/2026, Contrôle de gestion : « Ajouter « SPARK » à la table Programmes ») : supprimés si personne n'y a touché et qu'aucun projet restant n'y est rangé (une fois les programmes d'avant remis).
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === 'Programmes').forEach(row => {
      const current = find('Programmes', row.Ligne), id = Number(row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      const stillUsed = (tables.Projets || []).some(project => !removeProjects.has(Number(project.id)) && (restoredProgramme.has(Number(project.id)) ? restoredProgramme.get(Number(project.id)) : (Number(project.Programme) || 0)) === id);
      if (stillUsed) { skipped.push({ row, why: 'encore utilisé par un projet' }); return; }
      actions.push(['RemoveRecord', 'Programmes', id]); done.push(row.id);
    });
    // Lignes ajoutées dans une autre table (détail des dépenses) : supprimées si personne n'y a touché depuis.
    rows.filter(r => r.Operation === 'ajout' && r.Table_modifiee === DETAIL_TABLE).forEach(row => {
      const current = find(DETAIL_TABLE, row.Ligne);
      if (!current) { skipped.push({ row, why: 'ligne disparue' }); return; }
      if (!rowMatches(current, JSON.parse(row.Apres || '{}'))) { skipped.push({ row, why: 'modifiée depuis l\'import' }); return; }
      actions.push(['RemoveRecord', DETAIL_TABLE, Number(row.Ligne)]); done.push(row.id);
    });
    return { actions, skipped, done };
  }

  // Ce que l'annulation d'un lot peut faire (30/11/2026 : « Confirmer l'annulation » restait grisé sans un mot quand il n'y avait plus rien à défaire).
  //  - 'undo' : des actions sont prévues ;
  //  - 'close' : rien à défaire parce que les lignes écrites n'existent plus (supprimées à la main) ou que le fichier n'a plus de lignes : le lot peut être
  //    clos, c'est-à-dire marqué annulé au journal, sans toucher à Projets ni Lignes_OPE (`ids` = lignes du journal à marquer) ;
  //  - 'blocked' : des lignes existent encore mais ont changé depuis (ou servent à un autre projet) : l'outil n'y touche pas ;
  //  - 'empty' : rien dans le journal.
  function undoMode(plan, kind) {
    if (plan.actions.length) return { mode: 'undo', ids: [] };
    if (kind === 'chargement') return plan.done.length ? { mode: 'close', ids: plan.done.slice() } : { mode: 'empty', ids: [] };
    if (!plan.skipped.length) return { mode: 'empty', ids: [] };
    if (plan.skipped.every(item => item.why === 'ligne disparue')) return { mode: 'close', ids: plan.skipped.map(item => item.row.id) };
    return { mode: 'blocked', ids: [] };
  }

  // Annuler un chargement de fichier : retire les lignes de Import_Financements ajoutées par ce chargement (même Exporte_le).
  // Les projets déjà écrits à partir d'elles ne sont pas défaits : ils ont leur propre lot.
  function planUnload(journalRows, lot, sourceRows) {
    const row = (journalRows || []).find(r => r.Lot === lot && r.Operation === 'chargement' && !r.Annule);
    if (!row) return { actions: [], skipped: [], done: [] };
    let info = {};
    try { info = JSON.parse(row.Apres || '{}'); } catch (err) { info = {}; }
    const stamp = Number(info.exporte_le);
    const ids = stamp ? (sourceRows || []).filter(r => Number(r.Exporte_le) === stamp).map(r => Number(r.id)) : [];
    return { actions: ids.map(id => ['RemoveRecord', SOURCE_TABLE, id]), skipped: [], done: [row.id] };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Lots d'import (Import_Lots) : une ligne par envoi, A valider → Valide (puis Remplace) ou Annule. Fonctions pures : la page applique.
  // ---------------------------------------------------------------------------------------------------------------

  // Identifiant d'un lot : date et heure UTC, à la seconde (« 2026-11-18T12:45:30Z »), comme le script d'envoi.
  function lotIdOf(date) { return new Date(date).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  // Date d'un identifiant de lot (secondes Unix) : « 2026-11-24T14:05:30Z », ou l'ancien format du script « 2026-11-24 14:05:30 » ; null sinon.
  function lotSeconds(lot) {
    const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})Z?$/.exec(text(lot));
    if (!match) return null;
    const [y, m, d, hh, mm, ss] = match.slice(1).map(Number), stamp = Date.UTC(y, m - 1, d, hh, mm, ss);
    return Number.isFinite(stamp) ? stamp / 1000 : null;
  }

  // Champs de la ligne Import_Lots d'un fichier chargé par le widget (statut « A valider » : rien n'est écrit ailleurs avant validation).
  function newLotFields({ lot, type, source, fichier, recuLe, lignes }) {
    return { Lot: lot, Type: type || LOT_TYPE_ONESHOT, Source: source || 'Fichier', Fichier: fichier || '', Recu_le: recuLe == null ? null : recuLe, Lignes: lignes || 0, Statut: 'A valider' };
  }

  // Lignes de Import_Financements sans Lot (chargements d'avant les lots) : rattachées à UN lot « Reprise unique » (Valide si des écritures
  // existent déjà au journal, sinon A valider). Renvoie null quand tout porte déjà un Lot. Idempotent : le lot existant n'est pas recréé.
  // Un chargement d'avant les lots est « déjà écrit » quand le journal a touché la moitié au moins de ses projets (lignes de Projets ajoutées ou
  // modifiées, hors écritures annulées). Avant le 30/11/2026, UNE seule écriture au journal suffisait : le test d'un fichier d'une ligne (18/11) marquait
  // « Validé » les 257 lignes chargées le 24/11, qui n'étaient écrites nulle part, et la file d'attente ne pouvait plus les voir (Antoine).
  function legacyWritten(legacyRows, journalRows) {
    const projects = new Set((legacyRows || []).map(row => normalize(row.Projet)).filter(Boolean));
    const touched = new Set((journalRows || []).filter(row => (row.Operation === 'ajout' || row.Operation === 'modif') && !row.Annule && row.Table_modifiee === 'Projets').map(row => Number(row.Ligne)));
    return touched.size >= Math.max(1, Math.ceil(projects.size / 2));
  }
  const LEGACY_NOTE = 'Chargement antérieur aux lots';
  // Répare les lots d'avant la correction : un lot « Chargement antérieur aux lots » marqué Valide sans jamais avoir été validé par « Écrire » (ni
  // lot du journal, ni date de validation) alors que presque rien de ses projets n'est écrit repasse à valider. Un lot réellement écrit n'est pas touché.
  function planLegacyRepair(sourceRows, lotRows, journalRows) {
    const actions = [], lots = [];
    (lotRows || []).filter(row => row.Statut === 'Valide' && text(row.Note) === LEGACY_NOTE && !text(row.Lot_journal) && !row.Valide_le).forEach(row => {
      const lines = (sourceRows || []).filter(line => text(line.Lot) === text(row.Lot));
      if (!lines.length || legacyWritten(lines, journalRows)) return;
      actions.push(['UpdateRecord', LOTS_TABLE, Number(row.id), { Statut: 'A valider', Note: LEGACY_NOTE + ' (remis à valider : presque rien n\'en était écrit)' }]);
      lots.push(row.Lot);
    });
    return { actions, lots };
  }

  function planLegacyLot(sourceRows, lotRows, journalRows, now) {
    const legacy = (sourceRows || []).filter(row => !text(row.Lot));
    if (!legacy.length) return null;
    const stamps = legacy.map(row => Number(row.Exporte_le)).filter(n => n > 0);
    const lot = lotIdOf(stamps.length ? Math.min(...stamps) * 1000 : (now || new Date()));
    const written = legacyWritten(legacy, journalRows);
    const exists = (lotRows || []).some(row => row.Lot === lot);
    return { lot, ids: legacy.map(row => Number(row.id)), create: exists ? null : Object.assign(newLotFields({ lot, recuLe: stamps.length ? Math.min(...stamps) : null, lignes: legacy.length }), { Statut: written ? 'Valide' : 'A valider', Note: LEGACY_NOTE }) };
  }

  // Validation (après écriture réussie) des lots à valider dont des lignes sont dans le tableau (reprise unique ou envoi du script) : photo du
  // contrôle, lien vers le lot du journal, et les lots validés d'avant passent en Remplace. Un envoi plus ancien encore à valider, dont plus aucune
  // ligne ne compte (le plus récent remplace tout), passe en Remplace lui aussi : il n'y a plus rien à y relire.
  function planLotValidation(lotRows, { lots, counts, journalLot, now }) {
    const rows = lotRows || [], inTable = new Set(lots || []);
    const todo = rows.filter(row => inTable.has(row.Lot) && row.Statut === 'A valider');
    if (!todo.length) return [];
    const newest = todo.map(row => String(row.Lot)).sort().pop();
    const before = rows.filter(row => row.Statut === 'Valide' && !inTable.has(row.Lot)).sort((a, b) => String(b.Lot).localeCompare(String(a.Lot)));
    const previous = before.length ? before[0].Lot : '';
    const stale = rows.filter(row => row.Statut === 'A valider' && !inTable.has(row.Lot) && String(row.Lot) < newest);
    const seconds = Math.floor((now ? new Date(now) : new Date()).getTime() / 1000);
    const c = counts || {};
    return before.map(row => ['UpdateRecord', LOTS_TABLE, Number(row.id), { Statut: 'Remplace' }])
      .concat(stale.map(row => ['UpdateRecord', LOTS_TABLE, Number(row.id), { Statut: 'Remplace', Note: 'Remplacé par l\'envoi ' + newest + ' avant sa validation' }]))
      .concat(todo.map(row => ['UpdateRecord', LOTS_TABLE, Number(row.id), {
        Statut: 'Valide', Compare_a: previous, Ajoutees: c.add || 0, Modifiees: c.mod || 0, Inchangees: c.same || 0, Absentes: c.gone || 0, Anomalies: c.left || 0, Valide_le: seconds, Lot_journal: journalLot || ''
      }]));
  }

  // Annulation : le lot du fichier chargé (par son Lot) ou les lots écrits (par leur Lot_journal) passent en Annule, avec le motif.
  function planLotCancel(lotRows, { lot, journalLot, note }) {
    return (lotRows || []).filter(row => row.Statut !== 'Annule' && ((lot && row.Lot === lot) || (journalLot && row.Lot_journal === journalLot)))
      .map(row => ['UpdateRecord', LOTS_TABLE, Number(row.id), { Statut: 'Annule', Note: note || '' }]);
  }

  function summarizeLots(journalRows) {
    const lots = new Map();
    (journalRows || []).forEach(row => {
      if (!lots.has(row.Lot)) lots.set(row.Lot, { lot: row.Lot, horodatage: row.Horodatage, ajouts: 0, modifs: 0, annules: 0, total: 0, kind: 'ecriture', info: null });
      const lot = lots.get(row.Lot);
      lot.total++;
      if (row.Operation === 'chargement') { lot.kind = 'chargement'; try { lot.info = JSON.parse(row.Apres || '{}'); } catch (err) { lot.info = {}; } }
      if (row.Annule) lot.annules++;
      else if (row.Operation === 'chargement') { /* compté à part */ }
      else if (row.Operation === 'ajout') lot.ajouts++; else lot.modifs++;
    });
    return Array.from(lots.values()).sort((a, b) => String(b.horodatage).localeCompare(String(a.horodatage)));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 8. Contrôle des totaux : consommé de l'export = somme du détail des dépenses (Depenses_OPE, export FD02)
  // ---------------------------------------------------------------------------------------------------------------

  function checkTotals(lines, entries, depenses) {
    if (!depenses || !depenses.length) return { available: false, rows: [], projects: [], gaps: 0, total: null };
    const detail = new Map();
    depenses.forEach(row => {
      const k = opeKey(row.Code_operation);
      if (!k) return;
      const d = detail.get(k) || { ae: 0, cp: 0, n: 0 };
      d.ae += toNumber(row.AE_consomme) || 0; d.cp += toNumber(row.CP_consomme) || 0; d.n++;
      detail.set(k, d);
    });
    const exported = new Map();
    lines.forEach(line => {
      const k = opeKey(line.N_OPE);
      const e = exported.get(k) || { ope: text(line.N_OPE), ae: 0, cp: 0, project: text(line.Projet) };
      e.ae += toNumber(line.Consomme_AE) || 0; e.cp += toNumber(line.Consomme_CP) || 0;
      exported.set(k, e);
    });
    const compare = (exportAE, exportCP, d) => {
      if (!d) return { status: 'sans-detail', diffAE: exportAE, diffCP: exportCP };
      const diffAE = exportAE - d.ae, diffCP = exportCP - d.cp;
      return { status: near(diffAE, 0, 0.5) && near(diffCP, 0, 0.5) ? 'ok' : 'ecart', diffAE, diffCP };
    };
    const rows = Array.from(exported, ([k, e]) => {
      const d = detail.get(k);
      return Object.assign({ ope: e.ope, project: e.project, exportAE: e.ae, exportCP: e.cp, detailAE: d ? d.ae : 0, detailCP: d ? d.cp : 0 }, compare(e.ae, e.cp, d));
    }).sort((a, b) => a.ope.localeCompare(b.ope, 'fr'));
    const projects = entries.map(entry => {
      const keys = entry.opes.map(o => o.key);
      const exportAE = sum(keys, k => exported.get(k)?.ae), exportCP = sum(keys, k => exported.get(k)?.cp);
      const detailAE = sum(keys, k => detail.get(k)?.ae), detailCP = sum(keys, k => detail.get(k)?.cp);
      const withDetail = keys.some(k => detail.has(k));
      return Object.assign({ key: entry.key, name: entry.name, exportAE, exportCP, detailAE, detailCP }, compare(exportAE, exportCP, withDetail ? { ae: detailAE, cp: detailCP } : null));
    });
    const extra = Array.from(detail.keys()).filter(k => !exported.has(k));
    const totalExport = { ae: sum(rows, r => r.exportAE), cp: sum(rows, r => r.exportCP) };
    const totalDetail = { ae: sum(rows, r => r.detailAE), cp: sum(rows, r => r.detailCP) };
    const gaps = rows.filter(r => r.status !== 'ok').length;
    return { available: true, rows, projects, extra, gaps, projectGaps: projects.filter(p => p.status !== 'ok').length, total: { export: totalExport, detail: totalDetail, diffAE: totalExport.ae - totalDetail.ae, diffCP: totalExport.cp - totalDetail.cp } };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Bilan d'une écriture (30/11/2026, Antoine : « je n'ai pas de bilan… que quand ça reload ça me fasse un feedback des ajouts, réussite, échec, soucis en plus »).
  // Construit APRÈS la relecture de Grist : pour chaque projet écrit, le tableau relu doit le montrer « déjà à jour » (rien d'autre à écrire, aucune anomalie, montants
  // retrouvés dans Lignes_OPE) ; sinon la cause est dite. Les projets devenus « à régler » sans avoir été écrits (et qui ne l'étaient pas avant) sont listés à part.
  // Pur et sérialisable (JSON) : la page le garde dans le navigateur pour le montrer encore après un rechargement.
  // ---------------------------------------------------------------------------------------------------------------
  const CELL_LABEL = { name: 'titre complet', acr: 'acronyme', prog: 'programme', start: 'début', end: 'fin de l\'OPE', stat: 'statut' };
  const amountOnly = fields => Object.keys(fields || {}).filter(col => AMOUNT_IDS.has(col) && !AMOUNT_META.includes(col));
  const amountLabel = col => (AMOUNT_COLUMNS.find(item => item.id === col) || { label: col }).label;

  // Pourquoi un projet du tableau est « à régler » ou n'est pas « déjà à jour » : les causes, en une phrase.
  function rowCause(row) {
    if (!row) return 'projet introuvable dans le tableau relu';
    const causes = [];
    if (row.state === 'tbd') causes.push((row.match.status === 'conflict' ? 'à trancher : ' : 'à confirmer : ') + (row.match.reason || 'rapprochement avec un projet de Grist'));
    Object.keys(row.cells).forEach(k => { const c = row.cells[k]; if (c.state === 'bad') causes.push(`${CELL_LABEL[k] || k}${c.raw == null || c.raw === '' ? '' : ' « ' + c.raw + ' »'} : ${c.err}`); });
    row.lines.forEach(line => {
      if (line.conflict && !line.conflict.resolved) causes.push(`N° OPE ${line.ope} déjà dans « ${line.conflict.owner} »`);
      else if (line.state === 'bad') causes.push(`structure de ${line.ope}${line.cell.raw == null || line.cell.raw === '' ? '' : ' « ' + line.cell.raw + ' »'} : ${line.cell.err}`);
    });
    if (row.cells.inst && row.cells.inst.toSettle) causes.push(`instance « ${row.inst.name} » à rattacher ou à écarter`);
    const bailleurs = row.lines.filter(line => line.bailleur && line.bailleur.write).map(line => `bailleur de ${line.ope} (${line.bailleur.add.join(', ')}) non noté sur la ligne OPE`);
    if (!causes.length && bailleurs.length) causes.push(...bailleurs);
    if (!causes.length && row.state === 'add') causes.push('ce projet n\'est pas retrouvé dans Grist après l\'écriture (il serait créé à nouveau)');
    if (!causes.length && row.state !== 'same') causes.push('encore des écritures à faire');
    return causes.join(' ; ');
  }

  // Ce qui reste à trancher dans un projet (07/12/2026, Antoine : « j'ai modifié la colonne projet en mettant "prendre l'import", mais ça ne me proposait pas d'écrire : ça laisse "rien à écrire" » : l'instance,
  // restée orange, était la seule case à régler, mais rien ne le disait) : une entrée par case rouge ou orange, avec la case à ouvrir (`id`, null pour les rattachements) et un libellé court (la colonne).
  // Même règle que `row.anomalies` (un projet à régler a au moins une entrée, un projet sans souci n'en a aucune).
  const OPEN_LABEL = { name: NAME_LABEL, acr: ACRONYM_LABEL, prog: 'Programme', start: 'Début', end: 'Fin OPE', stat: 'Statut', inst: 'Instance', dec: 'N° décision' };
  function unsettled(row) {
    if (!row || row.state === 'skip') return [];
    if (row.state === 'tbd') return [{ id: row.key + '|status', label: 'Projet de Grist', kind: 'status' }];
    const out = [];
    Object.keys(row.cells).forEach(k => {
      const c = row.cells[k];
      if (c && (c.state === 'bad' || c.state === 'conf' || (k === 'inst' && c.toSettle))) out.push({ id: c.id, label: OPEN_LABEL[k] || k, kind: k });
    });
    const severalLines = row.lines.length > 1;
    row.lines.forEach(line => {
      if (line.state !== 'bad' && line.state !== 'conf') return;
      const owner = !!(line.conflict && !line.conflict.resolved);
      out.push({ id: line.id, label: (owner ? 'N° OPE' : 'Structure') + (severalLines ? ' ' + line.ope : ''), kind: owner ? 'ope' : 'structure' });
    });
    if (row.rattach && row.rattach.todo) out.push({ id: null, label: 'Rattachements', kind: 'rattach' });
    return out;
  }

  // Ce que le plan écrit, projet par projet (clé de l'export) : action sur le projet, lignes OPE créées / complétées, montants par N° OPE.
  // Ce que « Écrire » écrit pour une ligne, en mots (point 21, 07/12/2026) : « Description UB Invest », « montants », « programme »… Une ligne sans rien dans cette liste n'est touchée par aucune action.
  const PROJECT_FIELD_LABEL = { Projet: 'titre complet', Acronyme: 'acronyme', Programme: 'programme', Statut_operationnel_projet: 'statut', Type_projet: 'type', [SEANCE_COLUMN]: 'instance rattachée', [PARENT_COLUMN]: 'projet parent', [PROJECT_COMMENT_COLUMN]: 'commentaire du projet' };
  function opLabels(op) {
    if (op.table === 'Projets') {
      if (op.kind === 'add') return ['nouveau projet'];
      const labels = Object.keys(op.fields || {}).map(col => {
        const text = TEXT_COLUMNS.find(item => item.id === col);
        if (text) return text.label;
        if (PROJECT_FIELD_LABEL[col]) return PROJECT_FIELD_LABEL[col];
        if (slotRanks().some(rank => slotColumn(rank) === col)) return 'lignes OPE rangées';
        if (slotRanks().some(rank => opeCommentColumn(rank) === col)) return 'commentaire de ligne OPE';
        if (isShareColumn(col)) return 'budget du projet (sans masse)';
        return col.replace(/_/g, ' ');
      });
      return labels.length ? labels : ['projet'];
    }
    if (op.table === 'Lignes_OPE') {
      if (op.kind === 'add') return ['ligne OPE créée'];
      const out = [], fields = Object.keys(op.fields || {});
      if (amountOnly(op.fields).length) out.push('montants');
      if (fields.some(col => INFO_IDS.has(col))) out.push('libellé et ligne budgétaire');
      if (fields.includes(BAILLEUR_COLUMN)) out.push('bailleur');
      if (fields.includes(REVERSE_COLUMN)) out.push('reversé à');
      if (fields.some(col => !AMOUNT_IDS.has(col) && !INFO_IDS.has(col) && col !== BAILLEUR_COLUMN && col !== REVERSE_COLUMN)) out.push('ligne OPE');
      return out.length ? out : ['ligne OPE'];
    }
    return [op.table];
  }
  function writtenByEntry(plan, table) {
    const names = new Map(table.rows.map(row => [row.key, row.entry.name]));
    const byKey = new Map();
    plan.phase1.concat(plan.phase2).forEach(op => {
      if (!op.entry) return;
      if (!byKey.has(op.entry)) byKey.set(op.entry, { key: op.entry, name: names.get(op.entry) || op.entry, projet: '', opesCreees: 0, opesCompletees: 0, montants: [], what: [] });
      const item = byKey.get(op.entry);
      opLabels(op).forEach(label => { if (!item.what.includes(label)) item.what.push(label); });
      if (op.table === 'Projets') item.projet = op.kind === 'add' ? 'créé' : 'complété';
      else if (op.table === 'Lignes_OPE') {
        if (op.kind === 'add') item.opesCreees++; else item.opesCompletees++;
        const cols = amountOnly(op.fields);
        if (cols.length) item.montants.push({ ope: String(op.label || '').replace(/^OPE /, ''), valeurs: cols.map(col => [amountLabel(col), op.fields[col]]) });
      }
    });
    return byKey;
  }

  function buildBilan({ plan, tableBefore, tableAfter, result, error, at }) {
    const written = result ? writtenByEntry(plan, tableBefore) : new Map(); // sans résultat d'écriture (échec avant d'écrire), rien n'a été écrit
    const failure = result && result.error ? result.error : error;
    const isRed = row => row.state !== 'skip' && (row.state === 'tbd' || !!row.anomalies);
    const redBefore = new Set(tableBefore.rows.filter(isRed).map(row => row.key));
    const after = new Map(tableAfter.rows.map(row => [row.key, row]));
    const count = list => (list ? list.length : 0);
    const made = result ? {
      projetsCrees: count(result.ajouts.Projets), projetsCompletes: count(result.modifs.Projets), opesCreees: count(result.ajouts.Lignes_OPE), opesCompletees: count(result.modifs.Lignes_OPE),
      montantsOpes: Array.from(written.values()).reduce((n, item) => n + item.montants.length, 0), reversesEcrits: plan.counts.reversesEcrits, bailleursEcrits: plan.counts.bailleursEcrits || 0, grandsCrees: plan.counts.grandsCrees || 0, grandsAjoutes: plan.grandsAjoutes || [], seancesCreees: plan.counts.seancesCreees || 0, decisionsCreees: plan.counts.decisionsCreees || 0, decisionsRattachees: plan.counts.decisionsRattachees || 0, instancesRattachees: plan.counts.instancesRattachees || 0, textesEcrits: plan.counts.textesEcrits
    } : null;
    const items = [], problems = [];
    let clean = 0, montantsVerifies = 0, montantsAbsents = 0;
    written.forEach(item => {
      const row = after.get(item.key);
      const pending = row ? row.lines.map(line => ({ ope: line.ope, fields: amountFields(line.amounts, line.ligne) })).filter(x => x.fields && amountOnly(x.fields.fields).length) : [];
      // Libellé / ligne budgétaire relus depuis Grist : un texte qu'UB Invest donne et que la ligne OPE n'a pas gardé (colonne refusée, droits) = un problème dit, jamais un « à jour » silencieux.
      const infoLeft = row && tableAfter.ctx && tableAfter.ctx.withInfo ? row.lines.filter(line => { const info = infoFields(line.infos, line.ligne); return !!info && Object.keys(writable(tableAfter.ctx, 'Lignes_OPE', info.fields)).length > 0; }).map(line => line.ope) : [];
      const wanted = item.montants.length;
      montantsVerifies += Math.max(0, wanted - pending.length); montantsAbsents += Math.min(wanted, pending.length);
      // Relu depuis Grist : « à jour » = plus rien à lui écrire (point 21 : une description écrite que Grist n'a pas gardée revenait « déjà à jour » alors que « Écrire » la proposait encore).
      const left = row && row.writes ? row.writes : [];
      const fine = !!row && row.state === 'same' && !row.anomalies && !pending.length && !infoLeft.length && !left.length;
      if (fine) clean++;
      else {
        const why = row && (row.state !== 'same' || row.anomalies) ? rowCause(row)
          : pending.length ? `montants de ${pending.map(x => x.ope).join(', ')} absents de Lignes_OPE après l'écriture`
            : infoLeft.length ? `libellé ou ligne budgétaire de ${infoLeft.join(', ')} absents de Lignes_OPE après l'écriture`
              : `écrit, mais Grist n'a pas gardé : ${left.join(', ')}`;
        problems.push({ kind: 'ecrit', name: item.name, cause: why });
      }
      items.push({ name: item.name, projet: item.projet, opesCreees: item.opesCreees, opesCompletees: item.opesCompletees, montants: item.montants, ok: fine });
    });
    // Devenus « à régler » sans avoir été écrits, alors qu'ils ne l'étaient pas avant l'écriture.
    tableAfter.rows.filter(row => isRed(row) && !redBefore.has(row.key) && !written.has(row.key)).forEach(row => problems.push({ kind: 'nouveau', name: row.entry.name, cause: rowCause(row) }));
    return {
      v: 1, at: at || new Date().toISOString(), lot: result ? result.lot : '', error: failure ? String(failure.message || failure) : '', journalError: !!(result && result.journalError), made,
      written: written.size, clean, montants: { ecrits: Array.from(written.values()).reduce((n, item) => n + item.montants.length, 0), verifies: montantsVerifies, absents: montantsAbsents },
      problems, left: tableAfter.todo, total: tableAfter.projects, items: items.slice(0, 400), itemsCut: Math.max(0, items.length - 400)
    };
  }

  global.ImportHistoriqueLogic = {
    rowCause, unsettled, writtenByEntry, buildBilan, amountFields,
    SOURCE_TABLE, DETAIL_TABLE, JOURNAL_TABLE, JOURNAL_COLUMNS, SOURCE_COLUMNS, parseDecisions, decisionKind, DECISION_KINDS, LOTS_TABLE, LOTS_COLUMNS, LOT_TYPE_ONESHOT, YEAR_COLUMNS, STATUS_CLOSED, STATUS_RUNNING, proposeStatus, CREATED_NOTE, CHECKS, CHUNK,
    RANK_MODES, DEFAULT_RANK_MODE, slotColumn, placeOpes, orderOpes, TYPE_LABELS, typeTag, isDerivedType, typeOptionLabel, DEFAULT_TYPE_CHOICES, PARENT_COLUMN, guessParent, PROJECT_COMMENT_COLUMN, opeCommentColumn, opeCommentKey, projectCommentKey,
    defaultAcronyme, legacyAcronyme, isCutAcronyme, titleReplaceable, ALIAS_COLUMN, LINK_COLUMN, linkColumnDef, linksOf, KIND_LABEL, NAME_LABEL, ACRONYM_LABEL, SEANCE_COLUMN, DECISION_TABLE, DECISION_COLUMN, DECISION_NUMBERS, DECISION_SEANCE, decisionTokens, seanceDateOf, SEANCE_NEW_PREFIX, INSTANCE_TYPE_PREFIX, noInstanceKey, laterKey, perDecision, isoOfExport, instanceOfLines, instancePairs, instanceFor, matchSeance, buildInstanceContext, normalize, opeKey, noOpeNumber, dice, refListIds, defaultAcronyme, lineKeyOf, isoOfUnix, unixOfIso,
    latestVersions, checkLines, groupProjects, buildContext, matchEntry, matchAll, matchLabel, effectiveDecision,
    isGenericAcronym, buildTable, similarBad, bulkConf, applySide, applyChoice, applyRenames, renameProgramme, exportProgrammeOf, renameKey, RENAME_PREFIX, planFromTable, buildPlan,
    writable, rankRemoval, planRemoveOpes, planCreateProject, CREATED_FROM_CONTROL_NOTE, NEVER_WRITTEN, AMOUNT_COLUMNS, AMOUNT_META, INFO_COLUMNS, INFO_IDS, infoFields, infoOfOpe, CP_COLUMN, TEXT_COLUMNS, REVERSE_COLUMN, reverseColumnDef, BAILLEUR_COLUMN, BAILLEUR_TABLE, BAILLEUR_ADD_PREFIX, bailleurAddKey, bailleurIdsOf, bailleurColumnDef, isReversementLine, commentOfOpe, commentOfProject, aggregateOpe, lotSeconds, convertCell,
    execute, planUndo, planUnload, undoMode, lotIdOf, newLotFields, planLegacyLot, planLegacyRepair, legacyWritten, planLotValidation, planLotCancel, summarizeLots, checkTotals, readExport
  };
})(window);
