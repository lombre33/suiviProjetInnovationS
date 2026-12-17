'use strict';
/**
 * Jeux de données du « parcours » (tests/run-parcours.js) : le VRAI index.html, le simulateur de Grist des tests, et des données qui ressemblent
 * au vrai document, y compris ce que les fixtures des suites n'ont jamais : noms de 150 caractères, accents, `&` et `<`, références vers des lignes
 * supprimées, cellules vides (0, null, '', ['L']), nombres écrits en texte, cellules en erreur ['E', …], projets sans programme ni acronyme.
 *
 *   build(base, 'realiste')  : ~40 projets, une décision d'instance par ligne, un export UB Invest avec des écarts, des séances, des OPE de tous les types ;
 *   build(base, 'hostile')   : le même jeu, auquel on ajoute des projets et des lignes aux valeurs piégées (voir hostile()) ;
 *   build(base, 'vide')      : toutes les tables présentes mais vides (premier lancement du widget) ;
 *   build(base, 'sans-notifications') : le jeu réaliste dans un document dont la table Notifications a été supprimée (Antoine, 08/12/2026) : la table n'existe plus,
 *                              la formule Statut_Macro, qui la lit, est en erreur (['E', 'NameError']) pour tous les projets « En attente des dispo des fonds » ;
 *                              s'y ajoutent un statut vide, un statut masqué (['C']) et des statuts d'un projet terminé : aucun ne doit disparaître du Kanban.
 *
 * Données fictives, déterministes (PRNG à graine fixe) : deux lancements = le même jeu.
 */
const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lignes -> colonnes (format de fetchTable) ; une colonne absente d'une ligne vaut null.
function columnar(rows) {
  const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
  const out = { id: rows.map(r => r.id) };
  cols.forEach(c => { out[c] = rows.map(r => (r[c] === undefined ? null : r[c])); });
  return out;
}

const LONG_TITLE = 'Plateforme mutualisée d\'ingénierie biomédicale et de valorisation des données de santé issues des cohortes régionales du Sud-Ouest, volet transfert vers les entreprises innovantes';
const LONG_ACRONYM = 'BIOMED-SUD-OUEST-VALOR-2026';
const NASTY_TITLE = 'Projet <b>gras</b> & "guillemets" d\'Éloïse — 100 % « test » ; (parenthèses) [crochets] {accolades}';

function build(base, profile, options) {
  const F = JSON.parse(JSON.stringify(base));
  const rand = rng(20261207);
  const pick = list => list[Math.floor(rand() * list.length)];

  F.Programmes = columnar([{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'Soutien à l\'Accélération des Transferts' }, { id: 3, Programme: 'ORPH' }, { id: 4, Programme: 'Acculturation et formation des personnels' }]);
  F.Grands_Programmes = columnar([{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }, { id: 3, Nom: 'MESRI' }]);
  F.Etablissements = columnar([{ id: 1, Acronyme: 'UBX', Nom_complet: 'Université de Bordeaux' }, { id: 2, Acronyme: 'CNRS', Nom_complet: 'Centre National de la Recherche Scientifique' },
    { id: 3, Acronyme: 'INSERM', Nom_complet: 'Institut National de la Santé et de la Recherche Médicale' }]);
  F.Structures = columnar([
    { id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un', Etablissement_Tutuelle_gestionaire: 1, Toutes_les_tutelles: ['L', 1, 2] },
    { id: 2, Acronyme: 'DIR1', Nom_Complet: 'Direction générale de la recherche et de la valorisation', Etablissement_Tutuelle_gestionaire: 1, Toutes_les_tutelles: ['L', 1] },
    { id: 3, Acronyme: 'DIESE', Nom_Complet: 'DIESE', Etablissement_Tutuelle_gestionaire: 1, Toutes_les_tutelles: ['L', 1] },
    { id: 4, Acronyme: 'UMR-5000', Nom_Complet: 'Unité mixte de recherche en neurosciences cognitives et comportementales', Etablissement_Tutuelle_gestionaire: 2, Toutes_les_tutelles: ['L', 2, 3] }
  ]);
  F.Postes2 = columnar([
    { id: 1, Titre: 'Responsable innovation', Precisions_Poste: 'Pôle valorisation', Structure2: 1, Employeur_tutelle: 1, Direction_du_service: 2, ID2: 1, Nom_du_poste: 'Responsable innovation  Pôle valorisation - LAB1 - DIR1 - UBX 1' },
    { id: 2, Titre: 'Vice-président recherche', Precisions_Poste: '', Structure2: 2, Employeur_tutelle: 1, Direction_du_service: 2, ID2: 2, Nom_du_poste: 'Vice-président recherche   - DIR1 - UBX 2' },
    { id: 3, Titre: 'Chargé de mission', Precisions_Poste: '', Structure2: 4, Employeur_tutelle: 2, Direction_du_service: 0, ID2: 3, Nom_du_poste: 'Chargé de mission   - UMR-5000 - CNRS 3' }
  ]);
  const people = [['MARTIN', 'Alice', 1], ['DURAND', 'Bob', 2], ['LEFEBVRE-DESCHAMPS', 'Marie-Hélène', 3], ['O\'BRIEN', 'Seán', 1], ['ÉTIENNE', 'Zoé', 0]];
  F.Annuaire = columnar(people.map(([NOM, Prenom, Poste2], i) => ({ id: i + 1, NOM, Prenom, Email: `${Prenom}.${NOM}@example.org`.toLowerCase().replace(/[^a-z0-9.@-]/g, ''), Telephone: '0600000' + (100 + i), Poste2,
    nom_et_Prenom: `${Prenom} ${NOM}`, Type: ['L', 'Porteur'] })));
  F.Instances = columnar([{ id: 1, Instances: 'CTO Innovation' }, { id: 2, Instances: 'CTO FARE' }, { id: 3, Instances: 'Comité innovation' }]);
  F.Suivi_Instance = columnar([
    { id: 1, Instance: 1, Numero: 14, Nom: 'CTO Innovation#14 - 2026-12-06', date: UTC(2026, 12, 6), Heure: '09:00', Salle: 'Salle A', Duree_min: 120 },
    { id: 2, Instance: 1, Numero: 15, Nom: 'CTO Innovation#15 - 2027-01-10', date: UTC(2027, 1, 10), Heure: '10:45', Salle: 'Salle A' },
    { id: 3, Instance: 3, Numero: 6, Nom: 'Comité innovation#6 - 2026-12-18', date: UTC(2026, 12, 18), Heure: '14:00', Salle: 'Salle B' },
    { id: 4, Instance: 2, Numero: 2, Nom: 'CTO FARE#2 - 2024-06-01', date: UTC(2024, 6, 1) }
  ]);
  F.Instance_Points = columnar([
    { id: 1, Seance: 1, Ordre: 1, Titre: 'Atelier numérique', Projet: 1, Duree: 15 },
    { id: 2, Seance: 1, Ordre: 2, Titre: LONG_TITLE, Projet: 3, Duree: 20 },
    { id: 3, Seance: 1, Ordre: 3, Titre: 'Sous-point', Projet: 3, Duree: 5, Parent: 2 },
    { id: 4, Seance: 3, Ordre: 1, Titre: 'Point sans projet', Projet: 0, Duree: 10 }
  ]);

  // Projets : 36 « normaux » (statuts variés, une OPE chacun) + 4 réattributions/prolongations (Projet parent).
  const STATUTS = ['en cours', 'en cours', 'terminé', 'En attente des dispo des fonds', 'Suposé cloturé sans information sur ...'];
  const MACRO = ['1) Information projet saisies', '2) Notification_relecture', '3) Prette pour CTO', '4) complète', '5) envoyée pour signature VP', '6) Signée', 'En cours', 'En retard'];
  const projets = [];
  const lignes = [];
  const N = (options && options.projects) || 36;   // 36 : le jeu des parcours ; 300 : l'échelle du vrai document (tests/perf/bench-finance.js)
  for (let i = 0; i < N; i++) {
    const id = i + 1;
    const long = i % 9 === 0;
    const acr = long ? LONG_ACRONYM : `PRJ${String(id).padStart(2, '0')}`;
    const att = 60000 + 15000 * (i % 7);
    projets.push({
      id, Acronyme: acr, Projet: long ? LONG_TITLE : `Projet numéro ${id} — thème ${pick(['santé', 'sols', 'climat', 'données', 'matériaux'])}`,
      Programme: 1 + (i % 3), Porteur_1: 1 + (i % 5), Porteur_2: i % 4 === 0 ? 2 : 0, Porteur_3: 0, Accompagnateur: 2, VP_porteur_signataire_notif: 0,
      Instance_ratachee: 1 + (i % 3), Type_projet: 'Projet', Statut_operationnel_projet: STATUTS[i % STATUTS.length], Statut_Macro: MACRO[i % MACRO.length],
      Conventions_statut: ['1) Convention en redaction', '2) Convention en relecture', '3) Convention en signature', '4) Convention signée de toutes les parties'][i % 4],
      Convention_de_reversement: i % 3 === 0, Statut_Financier: 'Finance_En Attente Gestionnaire', Statut_installation_fonds: ['1) En attente DR', '2) Ouverture demandée à la DF', '3) Installé', ''][i % 4],
      Date_debut_Projet: UTC(2024, 1 + (i % 12), 1), Date_de_fin_Projet: UTC(2027, 1 + (i % 12), 28), Date_limite_financement: UTC(2027, 6, 30),
      c2024_M10_Fonctionnement: Math.round(att * .1), c2025_M10_Fonctionnement: Math.round(att * .2), c2025_M30_Personnel: Math.round(att * .3), c2026_M20_Investissement: Math.round(att * .2), c2026_M30_Personnel: Math.round(att * .2),
      Montant_attribue_Total: att, Total_Fonctionnement: Math.round(att * .3), Total_investissement: Math.round(att * .2), Total_Personnel: Math.round(att * .5),
      Ligne_OPE: ['L', id], Description_rapide_projet: i % 5 === 0 ? '' : 'Description rapide du projet ' + id, Partenaire_s_convention_reversement: ['L'], next_step_responsable: ['L'],
      Convention_montant_partenaire_1: 0, Convention_montant_partenaire_2: 0, Bailleur: ''
    });
    lignes.push({
      id, N_OPE: `OPE-2024-${String(id).padStart(4, '0')}`, installe_chez: 1 + (i % 4), Type_ligne_OPE: ['Projet', 'RH', 'Reversement'][i % 3], Bailleur: ['L', i % 7 === 4 ? 2 : 1], Montant_attribue: att,
      Attribue_2024: Math.round(att * .3), Attribue_2025: Math.round(att * .4), Attribue_2026: Math.round(att * .3),
      Consomme_AE: Math.round(att * (0.3 + 0.08 * (i % 6))), totalCPConsomme: Math.round(att * (0.2 + 0.06 * (i % 6))), Disponible_AE: Math.round(att * .4), Disponible_CP: Math.round(att * .55),
      Date_maj_conso: UTC(2026, 12, 4), Date_fin_OPE: UTC(2027, 6, 30), Date_ouverture_OPE: UTC(2024, 1 + (i % 12), 1)
    });
  }
  // 4 lignes qui poursuivent un dossier (réattribution, prolongation) : même nom que le parent, Type_projet et Projet parent.
  [['Reattribution', 3], ['Prolongation', 5], ['Reattribution', 3], ['Prolongation', 9]].forEach(([type, parent], k) => {
    const id = N + 1 + k, p = projets[parent - 1];
    projets.push(Object.assign({}, p, { id, Type_projet: type, Projet_Parent_le_cas_echeant_: parent, Ligne_OPE: ['L', id], Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2026, 1 + k, 1) }));
    lignes.push({ id, N_OPE: `OPE-2026-${String(id).padStart(4, '0')}`, installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 40000, Attribue_2026: 40000, Consomme_AE: 5000, totalCPConsomme: 2000, Disponible_AE: 35000, Disponible_CP: 38000, Date_maj_conso: UTC(2026, 12, 4) });
  });

  if (profile === 'hostile') hostile(projets, lignes, F);
  const stressRows = profile === 'vide' ? [] : stress(projets, lignes);

  if (profile === 'sans-notifications') sansNotifications(projets);

  F.Projets = columnar(projets);
  F.Lignes_OPE = columnar(lignes);
  F.Notifications = columnar(projets.slice(0, 20).map((p, i) => ({ id: i + 1, Projet: p.id, notifications_Statut: MACRO[i % 6] })));
  if (profile === 'sans-notifications') delete F.Notifications;   // la table n'existe plus : fetchTable('Notifications') échoue

  // Dépenses (import BO) : quatre lignes par OPE.
  const dep = [];
  lignes.slice(0, 20).forEach((l, i) => { for (let k = 0; k < 4; k++) dep.push({ id: dep.length + 1, Exercice: 2024 + (k % 3), Code_operation: l.N_OPE, CRB: 'CRB', SO: 'SO', Nature_depense: ['M10', 'M20', 'M30'][k % 3], AE_consomme: 4000 + 500 * i + 700 * k, CP_consomme: 2000 + 300 * i + 100 * k }); });
  F.Depenses_OPE = columnar(dep);

  // Export UB Invest : un lot, avec des écarts de toute nature (nom différent, montant différent, OPE inconnue, financeur inconnu, programme inconnu, même nom à deux années).
  // Les identifiants UB Invest (le script les envoie depuis le 15/12/2026 : lien « ↗ » du Contrôle de gestion vers le financement) : une fiche par nom de projet, un financement par ligne de l'envoi.
  const ubFiches = new Map(), ubFiche = name => { if (!ubFiches.has(name)) ubFiches.set(name, 21000 + ubFiches.size); return ubFiches.get(name); };
  const exp = (id, projet, ope, fin, extra) => Object.assign({ id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: fin || 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    ID_programme: 139, ID_projet: ubFiche(projet), ID_financement: 50000 + id,
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Montant_attribue: 100000, Part_du_projet: 1, Consomme_AE: 40000, Consomme_CP: 20000, Disponible_AE: 60000, Disponible_CP: 80000,
    Statuts: 'En cours', N_decision: '20240601_1', Structure: 'LAB1', Etablissement: 'UBX', Exporte_le: UTC(2026, 11, 30) }, extra);
  const rows = [];
  projets.slice(0, Math.max(1, Math.round(N * 30 / 36))).forEach((p, i) => rows.push(exp(rows.length + 1, p.Projet, lignes[i].N_OPE, 'InnovationS', { Programme: F.Programmes.Programme[(p.Programme || 1) - 1] || 'FARE', Montant_attribue: lignes[i].Montant_attribue + (i % 8 === 3 ? 5000 : 0), Attribue_2024: lignes[i].Attribue_2024, Attribue_2025: lignes[i].Attribue_2025, Attribue_2026: lignes[i].Attribue_2026 })));
  rows.push(exp(rows.length + 1, projets[0].Projet, lignes[0].N_OPE, 'IdEx', { Montant_attribue: 40000 }));
  rows.push(exp(rows.length + 1, 'Projet Nouveau Epsilon', 'OPE-2026-NEW', 'InnovationS', { Programme: 'Programmation inconnue', Montant_attribue: 75000 }));
  rows.push(exp(rows.length + 1, projets[3].Projet, 'OPE-2024-0099', 'MESRI', { Montant_attribue: 60000 }));
  rows.push(exp(rows.length + 1, 'Programmation 2026', 'OPE-2026-P26', 'InnovationS', { Montant_attribue: 30000 }));
  rows.push(exp(rows.length + 1, 'Programmation 2027', 'OPE-2027-P27', 'InnovationS', { Montant_attribue: 30000 }));
  stressRows.forEach(item => rows.push(exp(rows.length + 1, item.projet, item.ope, item.fin || 'InnovationS', Object.assign({ Montant_attribue: item.att }, item.extra))));
  // Un envoi RÉEL donne, sur chaque ligne d'une OPE, le consommé et le disponible de l'OPE (le même sur toutes ses lignes) : ceux que l'import écrit ensuite sur la ligne OPE. Le jeu les aligne sur la ligne OPE
  // de même N° OPE (audit C1 « bis » : le Contrôle lit le consommé dans le dernier envoi ; un jeu où l'envoi dit 40 000 partout inventerait des écarts que le vrai document n'a pas).
  const ligneByOpe = new Map(lignes.map(item => [item.N_OPE, item]));
  rows.forEach(row => {
    const ligne = ligneByOpe.get(row.N_OPE);
    if (ligne) Object.assign(row, { Consomme_AE: ligne.Consomme_AE, Consomme_CP: ligne.totalCPConsomme, Disponible_AE: ligne.Disponible_AE, Disponible_CP: ligne.Disponible_CP });
  });
  F.Import_Financements = columnar(rows);
  F.Import_Lots = columnar([{ id: 1, Lot: '2026-11-30T09:00:00Z', Type: 'Macro', Source: 'Script', Statut: 'Valide', Lignes: rows.length }]);
  F.Import_Brouillon = { id: [] };
  F.Import_Journal = { id: [] };
  F.Historique_Suppressions = { id: [] };

  if (profile === 'vide') {
    ['Projets', 'Lignes_OPE', 'Notifications', 'Depenses_OPE', 'Import_Financements', 'Import_Lots', 'Suivi_Instance', 'Instance_Points', 'Annuaire', 'Postes2', 'Structures', 'Programmes', 'Etablissements', 'Grands_Programmes', 'Instances']
      .forEach(name => { const t = F[name] || { id: [] }; Object.keys(t).forEach(k => { t[k] = []; }); F[name] = t; });
  }
  return F;
}

// Le jeu « Antoine, 08/12/2026 » : ce que les fixtures n'avaient jamais contenu et que l'écran contrôle de gestion a montré cassé (OPE partagée par 11 projets, noms longs, acronymes coupés).
//  - une OPE portée par 11 projets de Grist (la ligne OPE porte le total de l'OPE : 72 382), dont l'un est cité par un dossier d'export en deux lignes (4 000 + 4 000) et a un acronyme différent du
//    nom de l'export (« Fab Lab Coh@bit Emploi Etudiant » / « Fab Lab Coh@bit ») ; les 10 autres ont des noms et des acronymes très longs ;
//  - un dossier dont le nom d'export fait 120 caractères et dont l'acronyme de Grist est la coupe à 40 caractères que l'import écrivait (« nom coupé ») ;
//  - un dossier dont l'acronyme de 52 caractères est celui de l'export (rien à dire : ni coupé ni différent).
// Retourne les lignes d'export à ajouter ; ajoute les projets et les lignes OPE qui vont avec. Appelé pour tous les profils non vides, hostile compris.
function stress(projets, lignes) {
  const nextProject = () => projets.length + 1, nextLigne = () => lignes.length + 1;
  const base = { Programme: 1, Porteur_1: 1, Statut_operationnel_projet: 'en cours', Statut_Macro: 'En cours', Type_projet: 'Projet', Instance_ratachee: 0, Partenaire_s_convention_reversement: ['L'], next_step_responsable: ['L'],
    Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) };
  const out = [];
  const shared = nextLigne();
  lignes.push({ id: shared, N_OPE: 'OPE-2024-0609', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 72382, Attribue_2024: 30000, Attribue_2025: 42382 });
  projets.push(Object.assign({ id: nextProject(), Acronyme: 'Fab Lab Coh@bit Emploi Etudiant', Projet: 'Fab Lab Coh@bit', Ligne_OPE: ['L', shared], c2025_M10_Fonctionnement: 8000 }, base));
  for (let k = 2; k <= 11; k++) {
    projets.push(Object.assign({ id: nextProject(), Acronyme: `PARTAGE-REGIONAL-ACCOMPAGNEMENT-EMPLOI-ETUDIANT-${String(k).padStart(2, '0')}`, Projet: `${LONG_TITLE} (déclinaison ${k})`, Ligne_OPE: ['L', shared], c2025_M10_Fonctionnement: 6000 }, base));
  }
  out.push({ projet: 'Fab Lab Coh@bit', ope: 'OPE-2024-0609', att: 4000, extra: { Ligne_budgetaire: 'CRB / SO' } });
  out.push({ projet: 'Fab Lab Coh@bit', ope: 'OPE-2024-0609', att: 4000, extra: { Ligne_budgetaire: 'CRB / FO' } });
  const FULL = '2025_INSTITUT EVERING_Création de portraits de la recherche et valorisation des travaux des doctorantes et doctorants du site bordelais';
  const cutLigne = nextLigne();
  lignes.push({ id: cutLigne, N_OPE: 'OPE-2025-CUT', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 5000 });
  projets.push(Object.assign({ id: nextProject(), Acronyme: FULL.slice(0, 40).trim(), Projet: FULL, Ligne_OPE: ['L', cutLigne], c2025_M10_Fonctionnement: 5000 }, base));
  out.push({ projet: FULL, ope: 'OPE-2025-CUT', att: 5000 });
  const LONG_ACR = 'ACCOMPAGNEMENT-REGIONAL-DES-PORTEURS-DE-PROJET-INNOVANTS';
  const longLigne = nextLigne();
  lignes.push({ id: longLigne, N_OPE: 'OPE-2025-LONGACR', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 7000 });
  projets.push(Object.assign({ id: nextProject(), Acronyme: LONG_ACR, Projet: LONG_ACR, Ligne_OPE: ['L', longLigne], c2025_M10_Fonctionnement: 7000 }, base));
  out.push({ projet: LONG_ACR, ope: 'OPE-2025-LONGACR', att: 7000 });
  // Le programme « Acculturation et formation des personnels » (Antoine, 08/12/2026, 09:05 : « dans UB Invest 4 projets, la vue en montre 3, sans message ») : quatre projets dans UB Invest, dont un SANS aucune ligne de
  // financement (N° OPE vide : le script d'export lui garde une ligne) au nom qui finit par « . » et qui est contenu dans le nom d'un autre. Plus un dossier IdEx seul : masqué par le filtre Financeur (InnovationS) tant qu'on ne choisit pas « Les deux ».
  const ACC = 'Acculturation et formation des personnels';
  [['Chargés de projets', 'Chargés de projets - formation des personnels à l\'innovation', 'OPE-ACC-1'], ['Innovation Managériale', 'Innovation Managériale', 'OPE-ACC-2'], ['Programmation 2024-2025', 'Programmation 2024-2025 - formation innovation', 'OPE-ACC-3']].forEach(([acr, title, ope]) => {
    const ligne = nextLigne();
    lignes.push({ id: ligne, N_OPE: ope, installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 10000 });
    projets.push(Object.assign({ id: nextProject(), Acronyme: acr, Projet: title, Programme: 4, Ligne_OPE: ['L', ligne], c2025_M10_Fonctionnement: 10000 }, base, { Programme: 4 }));
    out.push({ projet: title, ope, att: 10000, extra: { Programme: ACC } });
  });
  out.push({ projet: 'formation des personnels à l\'innovation .', ope: '', att: null, extra: { Programme: ACC, Financeur: '', Ligne_budgetaire: '', Montant_attribue: null } });
  out.push({ projet: 'Projet IdEx seul', ope: 'OPE-IDEX-SEUL', att: 20000, fin: 'IdEx', extra: { Programme: ACC } });
  // Le panneau « Rapprochement avec UB Invest » d'Antoine (08/12/2026, 10:05 : « y a juste le pâté sur le 3e screen ») : une cinquantaine de projets au budget SAISI mais sans aucun N° OPE, qui faisaient une seule ligne de texte.
  // Ils doivent former une sous-liste (une ligne par projet, cinq visibles puis « Voir les N autres »), jamais un bloc de références à la suite (règle `liste-projets` de audit-dom.js).
  for (let k = 1; k <= 50; k++) {
    projets.push(Object.assign({ id: nextProject(), Acronyme: `SANS-OPE-${String(k).padStart(2, '0')}`, Projet: `Projet sans N° OPE numéro ${k}`, Ligne_OPE: ['L'], c2026_M10_Fonctionnement: 1500 + 700 * k }, base));
  }
  return out;
}

// Document sans la table Notifications : ce que la formule Statut_Macro (Notifications.lookupRecords…) rend alors, projet par projet.
function sansNotifications(projets) {
  const FORMULA_ERROR = ['E', 'NameError', "name 'Notifications' is not defined"];
  projets.forEach(p => {
    delete p.remplissage_automatique_Notifications;
    delete p.Notifications_notifications_Statut;
    // Seule la branche « En attente des dispo des fonds » lit Notifications : les autres statuts passent tels quels, sans erreur.
    if (p.Statut_operationnel_projet === 'En attente des dispo des fonds') p.Statut_Macro = FORMULA_ERROR;
  });
  const add = extra => projets.push(Object.assign({ id: projets.length + 1, Projet: 'Cas ' + (projets.length + 1), Acronyme: 'CAS' + (projets.length + 1), Programme: 1, Porteur_1: 1, Type_projet: 'Projet', Ligne_OPE: ['L'],
    Partenaire_s_convention_reversement: ['L'], next_step_responsable: ['L'], Instance_ratachee: 0, Conventions_statut: '', Convention_de_reversement: false }, extra));
  add({ Acronyme: 'ENATTENTE', Statut_operationnel_projet: 'En attente des dispo des fonds', Statut_Macro: FORMULA_ERROR });
  add({ Acronyme: 'MACROVIDE', Statut_operationnel_projet: 'En cours', Statut_Macro: '' });
  add({ Acronyme: 'MACROERREUR-ENCOURS', Statut_operationnel_projet: 'En cours', Statut_Macro: FORMULA_ERROR });
  add({ Acronyme: 'MACROMASQUE', Statut_operationnel_projet: 'En attente des dispo des fonds', Statut_Macro: ['C'] });
  add({ Acronyme: 'TERMINE', Statut_operationnel_projet: 'terminé', Statut_Macro: 'terminé' });
  add({ Acronyme: 'CONVENTION-ERREUR', Statut_operationnel_projet: 'En attente des dispo des fonds', Statut_Macro: FORMULA_ERROR, Convention_de_reversement: true, Conventions_statut: '2) Convention en relecture' });
}

// Le piège : ce que le vrai Grist a déjà renvoyé, ou pourrait renvoyer, et que les fixtures n'ont jamais contenu.
function hostile(projets, lignes, F) {
  const next = () => projets.length + 1;
  const add = (extra, ligne) => {
    const id = next();
    projets.push(Object.assign({ id, Projet: 'Piège ' + id, Acronyme: 'PIEGE' + id, Programme: 1, Porteur_1: 1, Statut_operationnel_projet: 'en cours', Statut_Macro: 'En cours', Type_projet: 'Projet', Ligne_OPE: ['L'],
      Instance_ratachee: 0, Partenaire_s_convention_reversement: ['L'], next_step_responsable: ['L'] }, extra));
    if (ligne) lignes.push(Object.assign({ id: lignes.length + 1, N_OPE: 'OPE-PIEGE-' + id, installe_chez: 1, Montant_attribue: 1000 }, ligne));
    return id;
  };
  add({ Projet: NASTY_TITLE, Acronyme: NASTY_TITLE.slice(0, 20), Ligne_OPE: ['L', lignes.length + 1] }, { N_OPE: 'OPE-<b>X</b>&Y' });
  add({ Projet: LONG_TITLE.repeat(2), Acronyme: LONG_ACRONYM.repeat(2) });
  add({ Acronyme: '', Projet: '' });                                              // ni nom ni titre
  add({ Acronyme: '   ', Projet: 'Titre seul, espaces en guise d\'acronyme' });
  add({ Programme: 999, Porteur_1: 999, Porteur_2: 998, Accompagnateur: 997, Instance_ratachee: 996 });   // références vers des lignes supprimées
  add({ Programme: 0, Porteur_1: 0, Accompagnateur: 0 });                         // aucune référence
  add({ Ligne_OPE: ['L', 9999] });                                               // OPE supprimée
  add({ Ligne_OPE: null, Programme: null, Porteur_1: null });                      // cellules nulles
  add({ Ligne_OPE: ['L', 1, 1, 1] });                                            // la même OPE trois fois
  add({ Statut_Macro: '', Statut_operationnel_projet: '', Conventions_statut: '', Statut_installation_fonds: '' });
  add({ Statut_Macro: 'Un statut que personne ne connaît', Statut_operationnel_projet: 'Valeur inconnue', Conventions_statut: '9) ???' });
  add({ Montant_attribue_Total: ['E', 'ZeroDivisionError'], Total_Fonctionnement: ['E', 'NameError'], c2026_M10_Fonctionnement: ['E', 'TypeError'] });   // formules en erreur
  add({ Montant_attribue_Total: '12 000 €', c2026_M10_Fonctionnement: '1 500,50', c2026_M30_Personnel: 'n/a' });                                 // texte dans une colonne numérique
  add({ c2026_M10_Fonctionnement: -5000, c2025_M30_Personnel: 1e12, c2024_M10_Fonctionnement: 0.1 + 0.2 });                                      // négatif, énorme, flottant
  add({ Date_debut_Projet: 'pas une date', Date_de_fin_Projet: UTC(1900, 1, 1), Date_limite_financement: UTC(2999, 12, 31) });               // dates invalides, très anciennes, lointaines
  add({ Date_debut_Projet: UTC(2027, 1, 1), Date_de_fin_Projet: UTC(2025, 1, 1) });                                                         // fin avant début
  add({ Type_projet: 'Reattribution', Projet_Parent_le_cas_echeant_: 999 });                                                               // parent supprimé
  const self = add({ Type_projet: 'Prolongation' });
  projets[projets.length - 1].Projet_Parent_le_cas_echeant_ = self;                                                                        // projet parent de lui-même
  add({ Type_projet: 'Prolongation', Projet_Parent_le_cas_echeant_: self });                                                               // chaîne
  add({ Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 2, 3, 999], Convention_montant_partenaire_1: 'abc', Convention_montant_partenaire_2: -1 });
  add({ Acronyme: 'PRJ01', Projet: 'Doublon exact du projet 1' });                                                                           // doublon d'acronyme
  add({ Acronyme: 'DOUBLON', Projet: 'Premier doublon', Ligne_OPE: ['L', 1] }); add({ Acronyme: 'DOUBLON', Projet: 'Premier doublon', Ligne_OPE: ['L', 1] });
  // Lignes OPE piégées : sans numéro, numéro en double, montants texte, dates absentes, consommé supérieur à l'attribué, bailleur supprimé.
  lignes.push({ id: lignes.length + 1, N_OPE: '', installe_chez: 0, Montant_attribue: 0 });
  lignes.push({ id: lignes.length + 1, N_OPE: lignes[0].N_OPE, installe_chez: 999, Montant_attribue: 'beaucoup' });
  lignes.push({ id: lignes.length + 1, N_OPE: 'OPE-NEGATIF', installe_chez: 1, Montant_attribue: -1000, Consomme_AE: 5e6, totalCPConsomme: 7e6, Disponible_AE: -3, Disponible_CP: null, Bailleur: ['L', 999], Type_ligne_OPE: 'Type inconnu' });
  lignes.push({ id: lignes.length + 1, N_OPE: 'OPE-ERREUR', installe_chez: 1, Montant_attribue: ['E', 'ZeroDivisionError'], Consomme_AE: ['C'], totalCPConsomme: ['E', 'X'] });
}

module.exports = { build, columnar, UTC, LONG_TITLE, LONG_ACRONYM, NASTY_TITLE, stress };
