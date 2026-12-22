/**
 * Non-regression suite: page « par instance » (js/pages/instances-logic.js, instances-data.js, page-instances.js).
 *
 * Jeu de données (reconstruit à chaque test par setup()) : instance « CTO Innovation » (id 1, 3 h, toutes les étapes,
 * relecteurs Alice et Bob) avec 2 séances — n°13 (id 1, passée) et n°14 (id 2, 23/11/2026 09:30, salle Condorcet) —,
 * instance « Comité innovation » (id 2, Etapes_actives vide : 4 étapes par défaut) avec la séance n°22 (id 3) et une
 * instance « COPIL » (id 3, séance id 4) que la page ne présente pas (seules CTO Innovation et Comité innovation le sont). « Aujourd'hui » vaut 09/11/2026 (_setToday), donc la
 * séance affichée par défaut est la prochaine, n°14. Séance n°14 : 3 points (09:30 Approbation 10 min, 09:40 INNOVX
 * 30 min avec Alice et Chloé, 10:10 Notifications 25 min avec les projets NOTIFY et CONVENTIX) ; invités Alice
 * (viendra, écrite), Bob (à confirmer), Chloé (ajoutée sur un point, dispo 09:30–09:50 donc en conflit sur le point
 * de 09:40–10:10). Projets : INNOVX (10, notification « 1) »), NOTIFY (11, « 5) »), CONVENTIX (12, « 6) Signée »).
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
  // Création automatique des tables/colonnes suspendue en production (07/12/2026, voir instances-data.js) : les tests de la création l'activent ; suite-instances-schema-gel.js vérifie le gel.
  window.InstancesData.config.autoSchema = true;
  const TODAY = '2026-11-09';
  const gd = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000);

  // Colonnes -> tableau de lignes (objets) -> table colonne par colonne, comme fetchTable.
  function mk(rows, columns) {
    const cols = columns || Array.from(rows.reduce((set, r) => { Object.keys(r).forEach(k => set.add(k)); return set; }, new Set(['id'])));
    const table = {};
    cols.forEach(c => { table[c] = rows.map(r => (r[c] === undefined ? null : r[c])); });
    return table;
  }

  function dataset() {
    const heure = (iso, t) => L.parisToEpoch(iso, t);
    return {
      Instances: [
        { id: 1, Instances: 'CTO Innovation', Heure_debut: '09:30', Duree_min: 180, Etapes_actives: null, Relecteurs_CR: ['L', 1, 2], Invites_permanents: ['L', 1, 2], Modele_invitation: 'Invitation CTO', Modele_CR: '' },
        { id: 2, Instances: 'Comité innovation', Heure_debut: '09:00', Duree_min: 120, Etapes_actives: null, Relecteurs_CR: ['L', 2], Invites_permanents: ['L', 2], Modele_invitation: '', Modele_CR: '' },
        { id: 3, Instances: 'COPIL', Heure_debut: '14:00', Duree_min: 90, Etapes_actives: null, Relecteurs_CR: ['L'], Invites_permanents: ['L'], Modele_invitation: '', Modele_CR: '' }
      ],
      Suivi_Instance: [
        { id: 1, Nom: 'CTO Innovation#13', Instance: 1, Numero: '13', date: gd('2026-10-19'), Heure: heure('2026-10-19', '09:30'), Salle: 1, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null },
        { id: 2, Nom: 'CTO Innovation#14', Instance: 1, Numero: '14', date: gd('2026-11-23'), Heure: heure('2026-11-23', '09:30'), Salle: 1, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null },
        { id: 3, Nom: 'Comité innovation#22', Instance: 2, Numero: '22', date: gd('2026-11-30'), Heure: heure('2026-11-30', '09:00'), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null },
        { id: 4, Nom: 'COPIL#5', Instance: 3, Numero: '5', date: gd('2026-12-07'), Heure: heure('2026-12-07', '14:00'), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null }
      ],
      Lieux: [{ id: 1, Nom: 'Salle Condorcet', Capacite: 40 }, { id: 2, Nom: 'Salle Pasteur', Capacite: 25 }],
      Instance_Points: [
        { id: 1, Seance: 2, Ordre: 1, Titre: 'Approbation du compte rendu', Nature: 'Validation', Duree_min: 10, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' },
        { id: 2, Seance: 2, Ordre: 2, Titre: 'INNOVX — jalon', Nature: 'Discussion', Duree_min: 30, Projets: ['L', 10], Invites: ['L', 1, 3], Presentateurs: ['L', 1], Lien_type: 'Fichier GFS', Lien: 'GFS-001' },
        { id: 3, Seance: 2, Ordre: 3, Titre: 'Notifications prêtes', Nature: 'Validation', Duree_min: 25, Projets: ['L', 11, 12], Invites: ['L'], Presentateurs: ['L', 1, 2], Lien_type: '', Lien: '' },
        { id: 4, Seance: 1, Ordre: 1, Titre: 'Ancien point (séance 13)', Nature: 'Information', Duree_min: 15, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }
      ],
      Instance_Invites: [
        { id: 1, Seance: 2, Personne: 1, Origine: 'Liste permanente', Ecrit_le: gd('2026-11-02'), Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'Viendra', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' },
        { id: 2, Seance: 2, Personne: 2, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'À confirmer', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' },
        { id: 3, Seance: 2, Personne: 3, Origine: 'Ajouté sur un point', Ecrit_le: null, Passage_envoye_le: gd('2026-11-09'), Passage_envoye_heure: '09:40', Reponse: 'À confirmer', Dispo_de: '09:30', Dispo_a: '09:50', Commentaire: 'Part tôt', Appel: '' },
        { id: 4, Seance: 1, Personne: 1, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'Viendra', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' }
      ],
      Instance_Relectures: [],
      Instance_Validations: [],
      Export_VP: [],
      GFS_Fichiers: [
        { id: 1, Identifiant: 'GFS-001', Nom: 'INNOVX - dossier.pdf', Type: 'pdf', Contenu: ['L', 77], SupprimeLe: null },
        { id: 2, Identifiant: 'GFS-CR', Nom: 'CR CTO n°13.pdf', Type: 'pdf', Contenu: ['L', 78], SupprimeLe: null },
        { id: 3, Identifiant: 'GFS-DEL', Nom: 'Supprimé.pdf', Type: 'pdf', Contenu: ['L', 79], SupprimeLe: 1760000000 }
      ]
    };
  }
  // Table « Composition instances » : une ligne par membre (Instance = Instances, Personne = Annuaire). Les personnes 1 et 4 siègent au CTO.
  const COMPOSITION = () => [
    { id: 1, Instance: 1, Personne: 1 }, { id: 2, Instance: 1, Personne: 4 }, { id: 3, Instance: 2, Personne: 3 }, { id: 4, Instance: 3, Personne: 2 }
  ];
  const EMPTY_COLUMNS = {
    Instance_Relectures: ['id', 'Seance', 'Personne', 'Statut', 'Relu_le'],
    Instance_Validations: ['id', 'Seance', 'Etape', 'Date', 'Par'],
    Export_VP: ['id', 'Seance', 'Projet', 'A_envoyer', 'Mis_a_dispo_le', 'Mis_a_dispo_par', 'Signee', 'Signee_le']
  };

  // opts.rows(data) : retouche le jeu de données avant installation ; opts.noPrefs : saute le chargement des préférences.
  async function setup(opts) {
    opts = opts || {};
    // Le message du bas d'un test précédent ne doit pas passer pour celui de ce test (et son clic n'annule rien de ce test).
    const toastEl = document.getElementById('toast'); if (toastEl) { toastEl.textContent = ''; toastEl.onclick = null; toastEl.classList.add('hidden'); }
    if (window.CoreUndo) window.CoreUndo.wire(); // comme dans l'appli : un clic / une touche = un geste de la pile Ctrl+Z
    window.InstancesPage._reset();
    window.InstancesPage._setToday(TODAY);
    const tables = await window.CoreGrist.loadAllTables();
    tables.Annuaire.push({ id: 3, NOM: 'Petit', Prenom: 'Chloé', nom_et_Prenom: 'Chloé Petit', Email: 'chloe@example.org', Poste2: 0 });
    tables.Annuaire.push({ id: 4, NOM: 'Roy', Prenom: 'Dana', nom_et_Prenom: 'Dana Roy', Email: '', Poste2: 0 });
    (opts.people || []).forEach(person => tables.Annuaire.push(person));
    if (opts.tables) opts.tables(tables);
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    const data = dataset();
    if (opts.rows) opts.rows(data);
    Object.keys(data).forEach(name => {
      if (opts.skip && opts.skip.indexOf(name) >= 0) return;
      window.__mockSetTable(name, mk(data[name], data[name].length ? undefined : EMPTY_COLUMNS[name]));
    });
    if (!opts.noPrefs) await window.loadInstancesUserPreferences();
    await window.InstancesPage.open();
  }

  // Pour les captures d'écran de revue (hors tests) : installe le même jeu de données que les tests.
  window.__instancesTestSetup = setup;

  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const bySel = (act, attrs) => `[data-act="${act}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join('');
  function click(act, attrs) {
    const el = q(bySel(act, attrs));
    if (!el) throw new Error(`Bouton introuvable : ${act} ${JSON.stringify(attrs || {})}`);
    fireMouse(el, 'click');
  }
  const step = key => click('step', { v: key });
  function change(chg, attrs, value) {
    const el = q(`[data-chg="${chg}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join(''));
    if (!el) throw new Error(`Champ introuvable : ${chg}`);
    setValue(el, value); // champ date jj/mm/aaaa : setValue accepte l'ISO (la frappe réelle est couverte par suite-date-input.js)
    fire(el, 'change');
  }
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  // Dernière écriture des présentateurs d'un point (choisir un présentateur hors liste par défaut écrit aussi l'invité et son lien au point).
  const lastPres = id => { const list = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === id && 'Presentateurs' in c.fields); return list.length ? list[list.length - 1].fields.Presentateurs : null; };
  const lastFields = (type, table, id) => { const list = calls(type, table).filter(c => id == null || c.id === id); return list.length ? list[list.length - 1].fields : null; };
  const waitCall = (type, table, id, label) => waitFor(() => lastFields(type, table, id), label || `écriture ${type} ${table}`);
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const point = id => q(`.in-pt[data-pt="${id}"]`);
  // Les tests ne chargent aucun CSS et gardent #app-dom masqué (voir tests/index.html). Pour vérifier une mise en page réelle
  // (titre jamais coupé, initiales, corbeille décollée de la bordure), on injecte css/instances.css et on affiche le conteneur
  // le temps du test, puis on remet tout comme avant.
  async function withLayout(fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:2000px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden'); // la page Instances est celle qu'on regarde (sinon « plein cadre » ne s'applique pas)
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }
  const settleResize = () => { window.dispatchEvent(new Event('resize')); return new Promise(r => setTimeout(r, 220)); };

  // -------------------------------------------------------------------------------------------------
  describe('Instances — règles pures (instances-logic.js)', function () {
    it('heure tapée à la main : 10:50, 10h50, 10.50, 1050, 930, 9h, 9 sont lues ; le reste est refusé (01/12/2026)', function () {
      const ok = { '10:50': '10:50', '10h50': '10:50', '10H50': '10:50', ' 10 h 50 ': '10:50', '10.50': '10:50', '1050': '10:50', '930': '09:30', '0930': '09:30', '9:05': '09:05', '09:05': '09:05', '9h': '09:00', '9': '09:00', '14': '14:00', '0:00': '00:00', '23:59': '23:59' };
      Object.keys(ok).forEach(k => assertEqual(L.parseClock(k), ok[k], 'lue : « ' + k + ' »'));
      ['', '  ', 'abc', '24:00', '25', '10:60', '10:75', '9h5', '10:5', '9382', '10:50:30h', '-9:30', null, undefined].forEach(k => assertEqual(L.parseClock(k), null, 'refusée : « ' + k + ' »'));
    });

    it('heure de Paris : lecture et écriture de Suivi_Instance.Heure, y compris autour du changement d\'heure', function () {
      assertEqual(L.parisToEpoch('2026-11-23', '09:30'), Date.UTC(2026, 10, 23, 8, 30) / 1000, 'hiver = UTC+1');
      assertEqual(L.parisToEpoch('2026-07-14', '14:00'), Date.UTC(2026, 6, 14, 12, 0) / 1000, 'été = UTC+2');
      assertDeepEqual(L.parisParts(L.parisToEpoch('2026-11-23', '09:30')), { date: '2026-11-23', time: '09:30' });
      ['2026-03-29', '2026-03-28', '2026-10-25'].forEach(day => {
        ['00:30', '09:30', '23:45'].forEach(time => {
          assertDeepEqual(L.parisParts(L.parisToEpoch(day, time)), { date: day, time }, `aller-retour ${day} ${time}`);
        });
      });
      assertEqual(L.parisToEpoch('', '09:30'), null);
      assertEqual(L.parisParts(0), null);
    });

    it('composition des instances : la table est retrouvée par son nom, quelle que soit la casse ou la ponctuation', function () {
      assertEqual(L.findCompositionTable(['Projets', 'COMPOSITION_INSTANCES', 'Instances']), 'COMPOSITION_INSTANCES');
      assertEqual(L.findCompositionTable(['Composition_instances']), 'Composition_instances');
      assertEqual(L.findCompositionTable(['CompositionInstances', 'Instances']), 'CompositionInstances');
      assertEqual(L.findCompositionTable(['Composition_des_instances', 'Instances']), 'Composition_des_instances');
      assertEqual(L.findCompositionTable(['Composition']), 'Composition');
      assertEqual(L.findCompositionTable(['Instances', 'Projets', 'Annuaire']), null, 'aucune table de composition');
      assertEqual(L.findCompositionTable([]), null);
    });

    it('composition des instances : colonnes « instance » et « personne » retrouvées par leurs valeurs (références, textes, e-mails, listes)', function () {
      const ctx = {
        instances: [{ id: 1, nom: 'CTO Innovation' }, { id: 2, nom: 'Comité innovation' }],
        people: [{ id: 1, name: 'Alice Martin', email: 'alice@x.org' }, { id: 2, name: 'Bob Durand', email: 'bob@x.org' }, { id: 30, name: 'Chloé Petit', email: '' }]
      };
      // références de ligne
      let r = L.detectComposition([{ id: 1, Instance: 1, Membre: 30 }, { id: 2, Instance: 1, Membre: 2 }, { id: 3, Instance: 2, Membre: 1 }], ctx);
      assertTrue(r.ok);
      assertEqual(r.instanceCol, 'Instance');
      assertEqual(r.personCol, 'Membre');
      assertDeepEqual(r.byInstance, { 1: [30, 2], 2: [1] });
      assertEqual(r.resolved, 3);
      // textes : nom de l'instance (casse/accents ignorés, avec un suffixe) et nom ou e-mail de la personne
      r = L.detectComposition([{ id: 1, Instance: 'cto innovation', Personne: 'ALICE MARTIN' }, { id: 2, Instance: 'Comite Innovation', Personne: 'bob@x.org' }, { id: 3, Instance: 'CTO Innovation 2026', Personne: 'Chloé Petit' }, { id: 4, Instance: 'COPIL', Personne: 'Alice Martin' }], ctx);
      assertTrue(r.ok);
      assertDeepEqual(r.byInstance, { 1: [1, 30], 2: [2] });
      assertEqual(r.unresolved, 1, 'COPIL n\'est pas une instance connue : ligne ignorée');
      // liste de personnes sur une ligne
      r = L.detectComposition([{ id: 1, Instance: 1, Personnes: ['L', 1, 2] }, { id: 2, Instance: 2, Personnes: ['L', 30] }], ctx);
      assertTrue(r.ok);
      assertDeepEqual(r.byInstance, { 1: [1, 2], 2: [30] });
      // colonne d'instance qui est une liste d'instances (une personne siège dans plusieurs)
      r = L.detectComposition([{ id: 1, Instances: ['L', 1, 2], Membre: 1 }], ctx);
      assertDeepEqual(r.byInstance, { 1: [1], 2: [1] });
      // le nom de la colonne départage deux colonnes numériques ambiguës (ids communs aux deux tables)
      r = L.detectComposition([{ id: 1, Truc: 1, Instance: 2 }, { id: 2, Truc: 2, Instance: 1 }], ctx);
      assertEqual(r.instanceCol, 'Instance');
      assertEqual(r.personCol, 'Truc');
      assertDeepEqual(r.byInstance, { 2: [1], 1: [2] });
      // sans doublon
      r = L.detectComposition([{ id: 1, Instance: 1, Membre: 1 }, { id: 2, Instance: 1, Membre: 1 }], ctx);
      assertDeepEqual(r.byInstance, { 1: [1] });
      // diagnostics
      assertEqual(L.detectComposition([], ctx).ok, false);
      assertIncludes(L.detectComposition([], ctx).reason, 'vide');
      r = L.detectComposition([{ id: 1, Libelle: 'abc', Autre: 'def' }], ctx);
      assertEqual(r.ok, false);
      assertIncludes(r.reason, 'instance');
      assertDeepEqual(r.columns, ['Libelle', 'Autre']);
      r = L.detectComposition([{ id: 1, Instance: 1, Libelle: 'abc' }], ctx);
      assertEqual(r.ok, false);
      assertIncludes(r.reason, 'personne');
    });

    it('composition des instances : une colonne n\'est lue comme « instance » que selon son TYPE (jamais un numéro de ligne d\'une autre table), sinon le COPIL se retrouvait avec les invités du Comité', function () {
      const ctx = {
        instances: [{ id: 1, nom: 'CTO Innovation' }, { id: 2, nom: 'Comité innovation' }, { id: 3, nom: 'COPIL' }],
        people: [{ id: 1, name: 'Alice Martin', email: '' }, { id: 2, name: 'Bob Durand', email: '' }, { id: 4, name: 'Dana Roy', email: '' }]
      };
      const types = { Instance: 'Ref:Types_instance', Membre: 'Ref:Annuaire' };
      // Les numéros de Types_instance (1 = COPIL, 2 = CTO, 3 = Comité) n'ont aucun rapport avec ceux de Instances (1 = CTO, 2 = Comité, 3 = COPIL).
      const rows = [{ id: 1, Instance: 1, Membre: 2 }, { id: 2, Instance: 2, Membre: 1 }, { id: 3, Instance: 2, Membre: 4 }, { id: 4, Instance: 3, Membre: 4 }];
      let r = L.detectComposition(rows, Object.assign({ types, refNames: { Types_instance: { 1: 'COPIL', 2: 'CTO Innovation', 3: 'Comité innovation' } } }, ctx));
      assertTrue(r.ok);
      assertDeepEqual(r.byInstance, { 3: [2], 1: [1, 4], 2: [4] }, 'chaque ligne rejoint l\'instance NOMMÉE dans l\'autre table (COPIL : Bob ; CTO : Alice, Dana ; Comité : Dana)');
      assertEqual(r.instanceType, 'Ref:Types_instance');
      assertDeepEqual(r.perInstance.map(x => x.nom + ' ' + x.n), ['CTO Innovation 2', 'Comité innovation 1', 'COPIL 1'], 'le décompte par instance sert au contrôle visuel');
      // table visée illisible : la colonne est écartée, AUCUN invité n'est deviné à partir de numéros sans rapport
      r = L.detectComposition(rows, Object.assign({ types }, ctx));
      assertFalse(r.ok);
      assertDeepEqual(r.byInstance, {});
      assertIncludes(r.reason, 'instance');
      // référence vers la table Instances elle-même : les numéros sont ceux de Instances
      r = L.detectComposition(rows, Object.assign({ types: { Instance: 'Ref:Instances', Membre: 'Ref:Annuaire' } }, ctx));
      assertDeepEqual(r.byInstance, { 1: [2], 2: [1, 4], 3: [4] });
      // un nombre ordinaire (rang, ordre…) n'est jamais une instance, même s'il vaut 1, 2 ou 3 ; l'instance est lue par son nom
      r = L.detectComposition([{ id: 1, Rang: 2, Nom_instance: 'COPIL', Membre: 2 }, { id: 2, Rang: 1, Nom_instance: 'Comité innovation', Membre: 4 }],
        Object.assign({ types: { Rang: 'Int', Nom_instance: 'Text', Membre: 'Ref:Annuaire' } }, ctx));
      assertEqual(r.instanceCol, 'Nom_instance');
      assertDeepEqual(r.byInstance, { 3: [2], 2: [4] });
      // sans métadonnées : un numéro n'est admis que dans une colonne dont le nom évoque l'instance
      r = L.detectComposition([{ id: 1, Rang: 2, Membre: 1 }, { id: 2, Rang: 1, Membre: 2 }], ctx);
      assertFalse(r.ok, 'une colonne « Rang » n\'est pas une instance');
      // texte : nom exact, ou l\'UNIQUE instance nommée dans le texte ; deux instances nommées = ambigu, donc ignoré
      r = L.detectComposition([{ id: 1, Instance: 'COPIL', Membre: 2 }, { id: 2, Instance: 'Comité innovation', Membre: 4 }, { id: 3, Instance: 'COPIL du comité innovation', Membre: 1 }, { id: 4, Instance: 'CTO Innovation 2026', Membre: 1 }], ctx);
      assertDeepEqual(r.byInstance, { 3: [2], 2: [4], 1: [1] }, '« COPIL du comité innovation » nomme deux instances : ni l\'une ni l\'autre');
      assertEqual(r.unresolved, 1);
    });

    it('créneaux de l\'ordre du jour et conflits de disponibilité', function () {
      const sched = L.schedule([{ id: 1, duree: 10, invites: [] }, { id: 2, duree: 30, invites: [7, 8] }], 9 * 60 + 30);
      assertEqual(L.hhmm(sched[1].start), '09:40');
      assertEqual(L.hhmm(sched[1].end), '10:10');
      const guests = { 7: { reponse: 'viendra', dispoDe: '', dispoA: '09:50', personneId: 1 }, 8: { reponse: 'excuse', dispoDe: '', dispoA: '', personneId: 2 } };
      const conf = L.computeConflicts(sched, guests, id => 'P' + id);
      assertDeepEqual(Object.keys(conf), ['2']);
      assertEqual(conf[2].length, 2);
      assertIncludes(conf[2][0], 'disponible …–09:50');
      assertIncludes(conf[2][1], 'excusé(e)');
      assertEqual(L.firstStartOf(sched, 7), '09:40');
      assertEqual(L.firstStartOf(sched, 99), '');
    });

    it('sous-points : ils se découpent dans la durée du point tant qu\'un reste vide ; tous renseignés, le point prend leur total', function () {
      const sub = (id, duree, invites) => ({ id, duree, invites: invites || [], projets: [], titre: 's' + id });
      const pts = d => [{ id: 1, duree: 15, invites: [], subs: d }, { id: 2, duree: 10, invites: [], subs: [] }];
      const START = 9 * 60 + 30;
      // un seul sous-point renseigné (5 min) : le point garde ses 15 min, les deux autres restent vides
      let r = L.scheduleWithSubs(pts([sub(11, 5), sub(12, 0), sub(13, 0)]), START);
      assertEqual(L.hhmm(r.top[0].end), '09:45', 'le point garde sa durée');
      assertEqual(L.hhmm(r.top[1].start), '09:45', 'le point suivant ne bouge pas');
      assertDeepEqual(r.top[0].subRows.map(x => L.hhmm(x.start) + '-' + L.hhmm(x.end)), ['09:30-09:35', '09:35-09:35', '09:35-09:35'], 'le premier sous-point commence avec le point, les suivants s\'enchaînent');
      assertFalse(r.top[0].subAll);
      assertEqual(r.top[0].subOver, 0);
      assertDeepEqual(r.all.map(x => x.p.id), [1, 11, 12, 13, 2], 'ordre de lecture à plat : point, ses sous-points, point suivant');
      // tous renseignés : le point prend le total (35 min), et le suivant se décale
      r = L.scheduleWithSubs(pts([sub(11, 5), sub(12, 10), sub(13, 20)]), START);
      assertTrue(r.top[0].subAll);
      assertEqual(L.hhmm(r.top[0].end), '10:05', 'le point prend le total des sous-points');
      assertEqual(L.hhmm(r.top[1].start), '10:05');
      assertEqual(r.top[0].subOver, 0, 'plus de dépassement quand le point prend le total');
      // total plus petit que la durée saisie : le point prend quand même le total
      r = L.scheduleWithSubs(pts([sub(11, 5), sub(12, 5)]), START);
      assertEqual(L.hhmm(r.top[0].end), '09:40');
      // sous-points renseignés qui dépassent la durée du point alors que l'un reste vide : alerte, le point ne bouge pas
      r = L.scheduleWithSubs(pts([sub(11, 10), sub(12, 10), sub(13, 0)]), START);
      assertEqual(r.top[0].subOver, 5);
      assertEqual(L.hhmm(r.top[0].end), '09:45');
      // un sous-point vidé : le point retrouve la durée qu'on lui avait donnée (jamais écrasée)
      r = L.scheduleWithSubs(pts([sub(11, 5), sub(12, 0)]), START);
      assertEqual(L.dureeOf({ duree: 15, subs: [sub(11, 5), sub(12, 0)] }), 15);
      assertEqual(L.dureeOf({ duree: 15, subs: [sub(11, 5), sub(12, 7)] }), 12);
      assertEqual(L.dureeOf({ duree: 15, subs: [] }), 15, 'sans sous-point : la durée du point');
      // invité sur un sous-point : son premier horaire est celui du sous-point
      const g = L.scheduleWithSubs([{ id: 1, duree: 30, invites: [], subs: [sub(11, 10, [9]), sub(12, 10, [8])] }], START);
      assertEqual(L.firstStartOf(g.all, 8), '09:40');
      assertEqual(L.firstStartOf(g.all, 9), '09:30');
      // conditions de l'étape : le titre et la durée du point sont exigés, sa durée peut venir de ses sous-points
      const cond = points => L.stepConditions('odj', { seance: { points, heure: '09:30' }, sched: L.scheduleWithSubs(points, START).top, conflicts: {}, endMin: START + 90, guests: [], relectures: {}, projectIds: [], projectVp: {} });
      assertTrue(cond([{ id: 1, titre: 'A', duree: 0, invites: [], projets: [], subs: [sub(11, 10), sub(12, 5)] }]).find(c => /titre et une durée/.test(c.text)).ok, 'durée venue des sous-points');
      assertFalse(cond([{ id: 1, titre: 'A', duree: 0, invites: [], projets: [], subs: [sub(11, 10), sub(12, 0)] }]).find(c => /titre et une durée/.test(c.text)).ok, 'un sous-point vide : le point reste à 0');
      assertFalse(cond([{ id: 1, titre: 'A', duree: 15, invites: [], projets: [], subs: [sub(11, 10), sub(12, 10), sub(13, 0)] }]).find(c => /sous-points durent plus/.test(c.text)).ok, 'alerte de dépassement');
    });

    it('grade du poste : seuls VP et directeur.trice d\'établissement ressortent ; les invités spécifiques passent par VP puis directeur.trice', function () {
      assertEqual(L.gradeKind('VP'), 'vp');
      assertEqual(L.gradeKind(' vp '), 'vp');
      assertEqual(L.gradeKind('Vice-président recherche'), 'vp');
      assertEqual(L.gradeKind('Directeur.trice etablissement'), 'dir');
      assertEqual(L.gradeKind('Directeur.trice établissement'), 'dir', 'accents ignorés');
      ['Agent', 'Direction service', 'assitant.e', '', null, undefined, 'Directeur de service'].forEach(g => assertEqual(L.gradeKind(g), '', 'pas de couleur : ' + g));
      const guests = [
        { id: 1, origine: 'permanent', k: 'vp' }, { id: 2, origine: 'point', k: '' }, { id: 3, origine: 'point', k: 'dir' },
        { id: 4, origine: 'point', k: 'vp' }, { id: 5, origine: 'point', k: '' }, { id: 6, origine: 'permanent', k: '' }
      ];
      const name = g => 'P' + g.id, kind = g => g.k;
      assertDeepEqual(L.sortGuests(guests, '', name, kind).map(g => g.id), [4, 3, 2, 5, 1, 6], 'spécifiques d\'abord : VP, directeur.trice, autres (ordre d\'origine) ; puis les permanents inchangés');
      assertDeepEqual(L.sortGuests(guests, '', name).map(g => g.id), [2, 3, 4, 5, 1, 6], 'sans grade connu : comme avant');
      assertDeepEqual(L.sortGuests(guests, 'nom:desc', name, kind).map(g => g.id), [5, 4, 3, 2, 6, 1], 'un tri choisi par clic s\'applique dans chaque liste : les spécifiques restent à part, en tête');
    });

    it('horaire de passage : aucun / à envoyer / envoyé / modifié depuis l\'envoi', function () {
      assertEqual(L.horaireState({ passageLe: '' }, ''), 'none');
      assertEqual(L.horaireState({ passageLe: '2026-11-01', passageHeure: '09:40' }, ''), 'sent');
      assertEqual(L.horaireState({ passageLe: '' }, '09:40'), 'todo');
      assertEqual(L.horaireState({ passageLe: '2026-11-01', passageHeure: '09:40' }, '09:40'), 'sent');
      assertEqual(L.horaireState({ passageLe: '2026-11-01', passageHeure: '09:40' }, '09:50'), 'stale');
    });

    it('statut VP d\'une notification : non mise à disposition / en attente / signée (Export_VP ou statut Grist)', function () {
      assertEqual(L.vpState(undefined, 3).key, 'none');
      assertEqual(L.vpState({ aEnvoyer: false }, 3).key, 'none');
      const wait = L.vpState({ aEnvoyer: true, le: '2026-11-02', signee: false }, 3);
      assertEqual(wait.key, 'wait');
      assertEqual(wait.label, 'En attente de signature');
      const signed = L.vpState({ aEnvoyer: true, le: '2026-11-02', signee: true, signeeLe: '2026-11-05' }, 3);
      assertEqual(signed.label, 'Signée le 05/11');
      assertEqual(L.vpState(undefined, 6).key, 'signed', 'statut Grist « 6) Signée » sans ligne Export_VP');
    });

    it('conditions d\'une étape : bloquantes ou simples alertes', function () {
      const seance = { heure: '09:30', points: [], v0: null, crPdf: [], mailInvitationLe: '', mailCrLe: '' };
      const ctx = { seance, cfg: { duree: 180, relecteurs: [1, 2] }, sched: [], conflicts: {}, guests: [], relectures: { 1: { statut: 'valide' }, 2: { statut: 'modifs' } }, validations: {}, endMin: 12 * 60 + 30, personName: id => 'Prénom N' + id, projectIds: [], projectVp: {} };
      const odj = L.stepConditions('odj', ctx);
      assertFalse(odj[0].ok, 'au moins un point');
      assertFalse(!!odj[0].warn);
      const cr = L.stepConditions('cr', ctx);
      assertFalse(cr[0].ok, 'V0 à rédiger');
      assertFalse(cr[1].ok, 'un relecteur n\'a pas validé');
      assertTrue(cr[2].warn && !cr[2].ok, 'une demande de modification est une alerte');
      assertTrue(cr[3].warn && !cr[3].ok, 'le PDF pas encore exporté est une simple alerte');
      assertIncludes(cr[3].text, 'PDF du compte rendu pas encore exporté');
      ctx.seance.crPdf = [90];
      assertTrue(L.stepConditions('cr', ctx)[3].ok, 'PDF exporté dans CR_PDF');
      assertEqual(L.isValid('invitation', ctx), false);
      ctx.seance.mailInvitationLe = '2026-11-12';
      assertTrue(L.isValid('invitation', ctx), 'une date d\'envoi renseignée vaut validation');
      assertEqual(L.validatedInfo('invitation', ctx), 'Envoyé le 12/11/2026');
    });
  });

  describe('Instances — instances présentées et séances (règles pures)', function () {
    it('seules CTO Innovation et Comité innovation sont reconnues (casse, accents et ponctuation ignorés)', function () {
      assertTrue(!!L.instanceRule('CTO Innovation'));
      assertTrue(!!L.instanceRule('cto  INNOVATION'));
      assertTrue(!!L.instanceRule('Comité innovation'));
      assertTrue(!!L.instanceRule('COMITE INNOVATION'));
      assertTrue(!!L.instanceRule('Comité Innovation 2026'));
      ['CTO FARE', 'COPIL', 'COT', 'CTO', 'Comité de pilotage', '', null].forEach(name => assertEqual(L.instanceRule(name), null, String(name)));
      assertDeepEqual(L.instanceRule('Comité innovation').steps, ['odj', 'invites', 'invitation', 'cr'], 'ni envoi du CR ni notifications');
      assertEqual(L.instanceRule('CTO Innovation').steps.length, 7, 'toutes les étapes, la Cellule op (01/12/2026) comprise');
      assertDeepEqual(L.STEPS.map(s => s.key), ['odj', 'invites', 'cellule', 'invitation', 'cr', 'crmail', 'notifs'], 'Invités juste après l\'ordre du jour, puis la Cellule op (Antoine, 07/12/2026)');
    });

    it('séances : la prochaine et la dernière épinglées, puis « à venir » (la plus proche d\'abord) et « passées » (la plus récente d\'abord)', function () {
      const se = (id, date) => ({ id, date });
      const list = [se(1, '2026-08-31'), se(2, '2026-09-21'), se(3, '2026-10-19'), se(4, '2026-11-23'), se(5, '2026-12-21'), se(6, '2027-01-18'), se(7, '')];
      const g = L.groupSeances(list, '2026-11-09');
      assertEqual(g.next.id, 4, 'la plus proche à partir d\'aujourd\'hui');
      assertEqual(g.last.id, 3, 'la plus récente avant aujourd\'hui');
      assertDeepEqual(g.upcoming.map(x => x.id), [5, 6, 7], 'à venir : dates croissantes, sans date à la fin, sans la prochaine');
      assertDeepEqual(g.past.map(x => x.id), [2, 1], 'passées : la plus récente d\'abord, sans la dernière');
      assertEqual(L.groupSeances(list, '2026-11-23').next.id, 4, 'une séance aujourd\'hui est la prochaine');
      assertEqual(L.groupSeances(list, '2026-11-24').next.id, 5);
      const none = L.groupSeances([se(1, '2026-01-01')], '2026-11-09');
      assertEqual(none.next, null);
      assertEqual(none.last.id, 1);
      assertDeepEqual(L.groupSeances([], '2026-11-09'), { next: null, last: null, upcoming: [], past: [] });
    });
  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — données Grist (instances-data.js)', function () {
    it('première ouverture : crée les 5 tables et les colonnes manquantes, sans jamais écrire les colonnes formule', async function () {
      window.InstancesPage._reset();
      window.__mockSetTable('Instances', mk([{ id: 1, Instances: 'CTO' }]));
      window.__mockSetTable('Suivi_Instance', mk([], ['id', 'Nom', 'Instance', 'Numero', 'date', 'Heure', 'Salle']));
      await window.CoreGrist.loadAllTables();
      await window.InstancesPage.open();
      const created = window.__TEST_CALLS__.filter(c => c.type === 'AddTable').map(c => c.table);
      assertDeepEqual(created, ['Instance_Invites', 'Instance_Points', 'Instance_Relectures', 'Instance_Validations', 'Export_VP']);
      const exportCols = window.__TEST_CALLS__.find(c => c.type === 'AddTable' && c.table === 'Export_VP').colDefs;
      ['Instance', 'Date_instance', 'Acronyme', 'Porteur', 'Labo_porteur', 'Montant'].forEach(id => {
        const col = exportCols.find(c => c.id === id);
        assertTrue(!!col && col.isFormula === true && !!col.formula, `${id} doit être une colonne formule`);
      });
      ['PDF_notification', 'PDF_signe'].forEach(id => assertEqual(exportCols.find(c => c.id === id).type, 'Attachments'));
      assertEqual(exportCols.find(c => c.id === 'Signee_le').type, 'DateTime:Europe/Paris');
      const addedInstances = window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' && c.table === 'Instances').map(c => c.colId);
      assertDeepEqual(addedInstances, ['Heure_debut', 'Duree_min', 'Etapes_actives', 'Relecteurs_CR', 'Invites_permanents', 'Modele_invitation', 'Modele_invitation_specifique', 'Modele_CR', 'Modele_notification', 'Modele_courrier_notification']);
      const addedSeance = window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' && c.table === 'Suivi_Instance').map(c => c.colId);
      assertDeepEqual(addedSeance, ['Mail_invitation_le', 'CR_V0_le', 'CR_V0_par', 'CR_PDF', 'Mail_CR_le', 'Duree_min', 'Commentaire_cellule_op']);
      assertEqual(window.__TEST_CALLS__.find(c => c.type === 'AddColumn' && c.table === 'Suivi_Instance' && c.colId === 'CR_PDF').colInfo.type, 'Attachments', 'la version PDF du compte rendu est une colonne de pièces jointes');
      assertIncludes(text('.in-band'), 'Aucune séance pour cette instance');
    });

    it('Instance_Points déjà créée avant « Présenté par » et les sous-points : les colonnes Presentateurs (RefList vers Annuaire) et Parent (Ref vers Instance_Points) sont ajoutées, avec leur description', async function () {
      window.InstancesPage._reset();
      const data = dataset();
      Object.keys(data).forEach(name => window.__mockSetTable(name, mk(data[name], data[name].length ? undefined : EMPTY_COLUMNS[name])));
      window.__mockSetTable('Instance_Points', mk([{ id: 1, Seance: 2, Ordre: 1, Titre: 'Ancien', Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }]));
      await window.CoreGrist.loadAllTables();
      await window.InstancesPage.open();
      const added = window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' && c.table === 'Instance_Points');
      assertDeepEqual(added.map(c => c.colId), ['Presentateurs', 'Parent', 'Lie_a', 'Notes', 'En_option', 'Notes_cellule_op'], 'Lie_a : le lien posé à la main vers un point d\'une autre séance, Notes : les notes à la main sur un point, En_option : le point en option, sans horaire (03/12/2026, voir suite-instances-options.js), Notes_cellule_op : les commentaires de la cellule op (01/12/2026, voir suite-instances-links.js, suite-instances-notes.js et suite-instances-cellule.js)');
      assertEqual(added[0].colInfo.type, 'RefList:Annuaire');
      assertEqual(added[1].colInfo.type, 'Ref:Instance_Points', 'Parent : un sous-point pointe vers son point');
      assertEqual(added[2].colInfo.type, 'Ref:Instance_Points', 'Lie_a : une référence, jamais du texte');
      assertDeepEqual(window.InstancesPage.state.model.seanceById[2].points[0].subs, [], 'ancien point : aucun sous-point');
      assertDeepEqual(window.InstancesPage.state.model.seanceById[2].points[0].presentateurs, [], 'ancien point : aucun présentateur');
      const col = window.InstancesData.NEW_TABLES.find(t => t.id === 'Instance_Points').cols.find(c => c.id === 'Presentateurs');
      assertTrue(!!col.description, 'la colonne porte une description (bulle d\'aide)');
    });

    it('modèle : séances triées par date décroissante, points par Ordre, valeurs par défaut quand les colonnes sont vides', async function () {
      await setup();
      const model = window.InstancesPage.state.model;
      assertDeepEqual(model.instances.map(i => i.nom), ['CTO Innovation', 'Comité innovation'], 'seules ces deux instances, les plus complètes d\'abord (COPIL est écartée)');
      assertEqual(model.instancesFiltered, true);
      assertEqual(model.seanceById[4], undefined, 'les séances d\'une instance écartée ne sont pas chargées');
      const cto = model.instById[1];
      assertDeepEqual(cto.seances.map(s => s.num), ['14', '13']);
      assertDeepEqual(cto.seances[0].points.map(p => p.id), [1, 2, 3]);
      assertEqual(cto.seances[0].heure, '09:30');
      assertEqual(cto.cfg.steps.length, 7, 'Etapes_actives vide : toutes les étapes');
      assertDeepEqual(model.instById[2].cfg.steps, ['odj', 'invites', 'invitation', 'cr'], 'Comité innovation : ni envoi du CR ni notifications par défaut');
      assertDeepEqual(cto.cfg.relecteurs, [1, 2]);
      assertEqual(model.seanceById[2].guests.find(g => g.id === 3).origine, 'point');
      assertEqual(model.seanceById[2].guests.find(g => g.id === 1).reponse, 'viendra');
      assertEqual(model.gfs.length, 2, 'le fichier GFS supprimé est écarté');
      assertEqual(model.lieux[0].sub, '40 places');
    });

    it('un paramétrage enregistré l\'emporte sur les étapes par défaut du Comité innovation', async function () {
      await setup({ rows: d => { d.Instances[1].Etapes_actives = ['L', 'Ordre du jour', 'Invités', 'Compte rendu', 'Notifications liées']; } });
      assertDeepEqual(window.InstancesPage.state.model.instById[2].cfg.steps, ['odj', 'invites', 'cr', 'notifs']);
    });

    it('aucune instance ne porte l\'un des deux noms : tout est gardé plutôt qu\'une page vide', async function () {
      await setup({ rows: d => { d.Instances[0].Instances = 'CTO'; d.Instances[1].Instances = 'COT'; } });
      const model = window.InstancesPage.state.model;
      assertEqual(model.instancesFiltered, false);
      assertDeepEqual(model.instances.map(i => i.nom), ['COPIL', 'COT', 'CTO']);
      assertTrue(text('.in-inst-badge').length > 0);
    });

    it('une écriture qui échoue recharge l\'écran et le signale (aucune erreur silencieuse)', async function () {
      await setup();
      step('odj');
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async () => { throw new Error('droits insuffisants'); };
      try {
        click('pt-nat', { id: 3, v: 'information' });
        await waitFor(() => document.getElementById('toast').textContent.includes('Enregistrement impossible'), 'message d\'échec');
        assertIncludes(document.getElementById('toast').textContent, 'droits insuffisants');
      } finally {
        window.grist.docApi.applyUserActions = original;
      }
      await waitFor(() => point(3) && point(3).querySelector('.in-seg-i .in-on.in-validation'), 'rechargement : la nature d\'origine revient');
    });
  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — bandeau, séances et vue d\'ensemble', function () {
    it('affiche la prochaine séance par défaut, l\'heure de fin et la salle (table Lieux)', async function () {
      await setup();
      assertEqual(text('.in-inst-badge'), 'CTO Innovation');
      assertIncludes(text('.in-band .in-sel'), 'n°14 · 23/11/2026');
      assertIncludes(text('.in-band .in-sel'), 'à venir');
      assertEqual(text('.in-band [data-act="menu"][data-v="heure"]'), '09:30', 'heure de début');
      assertEqual(text('.in-band [data-act="menu"][data-v="fin"]'), '12:30', 'heure de fin : un bouton à elle (09:30 + 3 h)');
      assertIncludes(root().textContent, 'Salle Condorcet');
      assertEqual(qa('.in-chip').length, 8, 'puce « vue d\'ensemble » + 7 étapes');
      assertEqual(qa('.in-chip.in-off').length, 0, 'le CTO Innovation suit les 7 étapes');
      assertEqual(text('.in-chip.in-macro'), '0/7');
    });

    it('Comité innovation : « Envoi du CR » et « Notifications » grisées en haut, absentes de la frise, compteur sur 4 étapes', async function () {
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_instance: '2', Inst_etape: 'macro', Inst_seances: '{}' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      assertEqual(text('.in-inst-badge'), 'Comité innovation');
      assertEqual(qa('.in-chip').length, 8, 'les 7 étapes restent visibles + la vue d\'ensemble');
      const off = qa('.in-chip.in-off');
      assertDeepEqual(off.map(c => c.textContent.replace(/[–\s]+/g, ' ').trim()), ['Cellule op', 'Envoi CR', 'Notifs'], 'la Cellule op n\'est pas proposée d\'office au Comité (activable dans le paramétrage)');
      assertTrue(off.every(c => c.tagName !== 'BUTTON' && !c.hasAttribute('data-act') && c.getAttribute('aria-disabled') === 'true'), 'grisées et sans action');
      assertIncludes(off[0].title, 'non suivie par cette instance');
      assertDeepEqual(qa('.in-chip:not(.in-off):not(.in-macro)').map(c => c.textContent.replace(/\s+/g, ' ').trim().replace(/^[\d]+\s*/, '')), ['ODJ', 'Invités', 'Invitation', 'CR'], 'les puces actives sont numérotées de 1 à 4');
      assertEqual(text('.in-chip.in-macro'), '0/4');
      assertEqual(qa('.in-thread .in-ms').length, 5, 'rail complet par défaut : les 4 étapes suivies + le jalon « Timing envoyé »');
      assertDeepEqual(qa('.in-thread .in-msl').map(e => e.textContent.trim()), ['ODJ validé', 'Présence invités confirmée', "Mail d'invitation", 'Timing envoyé aux invités', 'Compte rendu']);
      assertFalse(root().textContent.includes('Notifications liées'));
    });

    it('vue d\'ensemble : 4 carrés, tuiles ODJ et invités, UN seul rail complet (8 jalons : étapes 1 à 7 + timing), sans sélecteur de variante', async function () {
      await setup();
      const kpis = qa('.in-ksq').map(k => k.textContent.replace(/\s+/g, ' ').trim());
      assertEqual(kpis.length, 4);
      assertIncludes(kpis[0], '3');
      assertIncludes(kpis[0], 'invités');
      assertIncludes(kpis[1], '1/3');
      assertIncludes(kpis[1], 'horaires de passage 1/2');
      assertEqual(qa('.in-tile').length, 2);
      assertIncludes(text('.in-tile .in-alert-pill'), '1', 'le conflit de Chloé alerte sur la tuile ODJ');
      assertEqual(qa('.in-thread .in-ms').length, 8, 'étapes 1 à 7 + « Timing envoyé aux invités »');
      assertDeepEqual(qa('.in-thread .in-msn').map(e => e.textContent.trim()).filter(Boolean), ['1', '2', '3', '4', '5', '6', '7'], 'les numéros restent ceux des étapes (le jalon timing n\'en porte pas)');
      // 17/12/2026 (audit M9, choix d'Antoine : « C · Rail complet ») : la « Proposition de vue A / B / C » n'existe plus, ni à l'écran ni dans les préférences.
      assertEqual(qa('[data-act="vue"]').length, 0, 'aucun bouton de choix de variante');
      assertFalse(/Proposition de vue|Fil horizontal|Fil vertical/.test(text('.in-root') || document.body.textContent), 'plus aucun mot de la proposition de vue');
      assertEqual(qa('.in-dash.in-va, .in-dash.in-vb').length, 0, 'plus de variante A ni B dans le rendu');
      click('step', { v: 'invites' });
      await waitFor(() => (lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_etape === 'invites', 'l\'étape est retenue');
      assertFalse('Inst_vue_ensemble' in (lastFields('UpdateRecord', 'Preferences_Widget') || {}), 'la variante n\'est plus écrite dans les préférences');
    });

    it('vue d\'ensemble : le code n\'a plus de variante A / B (balayage de la page et de sa feuille de style)', async function () {
      const js = await (await fetch('../js/pages/page-instances.js', { cache: 'no-store' })).text(), css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
      assertFalse(/Proposition de vue|VARIANTS|DEFAULT_VUE|S\.prefs\.vue\b|Inst_vue_ensemble/.test(js.replace(/\/\/[^\n]*/g, '')), 'plus de sélecteur ni de préférence de variante dans page-instances.js');
      assertFalse(/\.in-dash\.in-v[ab]\b|\.in-vswitch/.test(css), 'plus de règle des variantes A / B dans instances.css');
    });

    it('rail : les jalons 1 et 2 s\'appellent « ODJ validé » et « Présence invités confirmée », avec leur état et leurs compteurs', async function () {
      await setup();
      const ms = key => qa('.in-thread .in-ms').find(b => b.getAttribute('data-v') === key || b.dataset.v === key);
      const rail = () => qa('.in-thread .in-ms').map(b => ({ t: b.querySelector('.in-msl').textContent.trim(), v: b.querySelector('.in-msv').textContent.trim(), sub: b.querySelector('.in-mss').textContent.trim(), done: b.classList.contains('in-done') }));
      let r = rail();
      assertEqual(r[0].t, 'ODJ validé');
      assertFalse(r[0].done, 'ODJ pas encore validé');
      assertIncludes(r[0].v, '3 points');
      assertEqual(r[1].t, 'Présence invités confirmée', 'le jalon des invités vient juste après l\'ODJ');
      assertEqual(r[2].t, 'Cellule op', 'puis celui de la Cellule op');
      assertEqual(r[1].v, '1/3 confirmés', 'Alice a répondu (viendra) ; Bob et Chloé restent à confirmer');
      assertIncludes(r[1].sub, '1 viendra');
      assertIncludes(r[1].sub, '2 à confirmer');
      assertFalse(r[1].done);
      // un jalon d'étape ouvre toujours son étape
      click('step', { v: 'invites' });
      assertIncludes(text('.in-panel h2'), 'Invités');
      assertTrue(qa('.in-alert-pill').some(p => /pas encore répondu/.test(p.title)), 'l\'étape Invités signale les invités sans réponse (alerte non bloquante)');
      // Souple : les réponses manquantes n'empêchent pas de valider
      assertFalse(q('[data-act="validate"]').disabled, 'on peut valider la présence même si des réponses manquent');
      click('validate');
      await waitFor(() => calls('AddRecord', 'Instance_Validations').length === 1, 'étape Invités validée');
      click('step', { v: 'macro' });
      r = rail();
      assertTrue(r[1].done, 'Présence invités confirmée validée');
    });

    it('rail : jalon « Timing envoyé aux invités » (horaires de passage), sans numéro, qui ouvre l\'étape Invités', async function () {
      await setup();
      const timing = () => qa('.in-thread .in-ms').find(b => /Timing envoyé/.test(b.textContent));
      assertTrue(!!timing(), 'le jalon est dans le rail');
      assertEqual(timing().querySelector('.in-msn').textContent.trim(), '', 'pas de numéro : ce n\'est pas une étape');
      assertTrue(!!timing().querySelector('.in-msn svg'), 'une horloge à la place du numéro');
      assertEqual(timing().querySelector('.in-msv').textContent.trim(), '1/2 envoyés', 'Alice est la seule à avoir son horaire à jour (Chloé : horaire modifié ou envoyé à une autre heure)');
      assertFalse(timing().classList.contains('in-done'));
      assertEqual(timing().getAttribute('data-act'), 'step');
      assertEqual(timing().dataset.v, 'invites', 'le clic ouvre l\'étape où se trouvent les boutons horaires');
      click('step', { v: 'invites' });
      assertIncludes(text('.in-panel h2'), 'Invités');
    });

    it('rail : le jalon timing passe au vert quand tous les horaires de passage sont envoyés, et signale ceux à renvoyer', async function () {
      await setup({ rows: d => { d.Instance_Invites.find(g => g.id === 3).Passage_envoye_heure = '09:00'; } }); // Chloé : horaire envoyé, puis l'ordre du jour a changé
      const timing = () => qa('.in-thread .in-ms').find(b => /Timing envoyé/.test(b.textContent));
      assertEqual(timing().querySelector('.in-msv').textContent.trim(), '0/2 envoyés');
      assertIncludes(timing().querySelector('.in-mss').textContent, '1 à renvoyer');
      assertTrue(!!timing().querySelector('.in-wdot'), 'pastille d\'alerte : un horaire est à renvoyer');
      click('step', { v: 'invites' });
      click('g-hor', { id: 1 });
      click('g-hor', { id: 3 });
      // Chloé a déjà « envoyé le » ce jour-là : seule son heure change, la date n'est pas réécrite (22/12/2026, écrire seulement ce qui change).
      await waitFor(() => calls('UpdateRecord', 'Instance_Invites').filter(c => 'Passage_envoye_le' in c.fields || 'Passage_envoye_heure' in c.fields).length === 2, 'horaires envoyés');
      click('step', { v: 'macro' });
      assertEqual(timing().querySelector('.in-msv').textContent.trim(), '2/2 envoyés');
      assertTrue(timing().classList.contains('in-done'), 'tous les horaires sont envoyés : jalon fait');
      assertFalse(!!timing().querySelector('.in-wdot'));
    });

    it('changer de séance ouvre la vue d\'ensemble de cette séance et retient le choix par utilisateur', async function () {
      await setup();
      click('menu', { v: 'seance' });
      assertEqual(qa('.in-menu .in-mi').length, 3, 'deux séances + « Nouvelle séance »');
      assertDeepEqual(qa('.in-menu .in-mi').slice(0, 2).map(b => b.textContent.replace(/\s+/g, ' ').trim().replace(/\s*\d\/\d$/, '')), ['n°14 · 23/11/2026Prochaine', 'n°13 · 19/10/2026Dernière'], 'la prochaine puis la dernière, épinglées');
      click('seance-pick', { id: 1 });
      assertIncludes(text('.in-band .in-sel'), 'n°13 · 19/10/2026');
      assertIncludes(text('.in-band .in-sel'), 'passée');
      await waitFor(() => (lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_seances === '{"1":1}', 'séance retenue');
    });

    it('menu des séances : prochaine et dernière épinglées en haut, puis « À venir » et « Passées » séparées', async function () {
      const extra = (id, num, iso) => ({ id, Nom: 'CTO Innovation#' + num, Instance: 1, Numero: String(num), date: gd(iso), Heure: L.parisToEpoch(iso, '09:30'), Salle: 1, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null });
      await setup({ rows: d => { d.Suivi_Instance.push(extra(5, 12, '2026-09-21'), extra(6, 11, '2026-08-31'), extra(7, 15, '2026-12-21'), extra(8, 16, '2027-01-18')); } });
      click('menu', { v: 'seance' });
      const menu = q('.in-menu');
      const labels = Array.from(menu.children).map(el => el.classList.contains('in-mi-sep') ? '---' : (el.classList.contains('in-mh') ? '[' + el.textContent.trim() + ']' : el.textContent.replace(/\s+/g, ' ').trim().replace(/\s*\d\/\d$/, '')));
      assertDeepEqual(labels, [
        'n°14 · 23/11/2026Prochaine', 'n°13 · 19/10/2026Dernière', '---',
        '[À venir]', 'n°15 · 21/12/2026', 'n°16 · 18/01/2027',
        '[Passées]', 'n°12 · 21/09/2026', 'n°11 · 31/08/2026',
        '---', 'Nouvelle séance'
      ]);
      assertEqual(qa('.in-menu .in-mi .in-ic').length, 3, 'une punaise pour chaque séance épinglée (2) + le « + » de « Nouvelle séance »');
      assertTrue(qa('.in-menu .in-mi')[0].classList.contains('in-on'), 'la séance affichée est repérée');
      click('seance-pick', { id: 6 });
      assertIncludes(text('.in-band .in-sel'), 'n°11 · 31/08/2026');
      assertIncludes(text('.in-band .in-sel'), 'passée');
      click('menu', { v: 'seance' });
      assertEqual(qa('.in-menu .in-mi')[0].textContent.includes('n°14'), true, 'la prochaine reste en haut quelle que soit la séance affichée');
    });

    it('les préférences enregistrées sont rejouées : instance Comité innovation, étape et vue', async function () {
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_instance: '2', Inst_etape: 'invites', Inst_vue_ensemble: 'B', Inst_seances: '{}' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      assertEqual(text('.in-inst-badge'), 'Comité innovation');
      assertEqual(qa('.in-chip:not(.in-off)').length, 5, 'Comité innovation : 4 étapes suivies + vue d\'ensemble');
      assertIncludes(text('.in-panel h2'), 'Invités');
    });

    it('heure de début, date et salle de la séance s\'écrivent dans Suivi_Instance (heure de Paris)', async function () {
      await setup();
      click('menu', { v: 'heure' });
      click('time-pick', { s: 'heure', v: '10:15' });
      let fields = await waitCall('UpdateRecord', 'Suivi_Instance', 2);
      assertEqual(fields.Heure, L.parisToEpoch('2026-11-23', '10:15'));
      assertIncludes(text('.in-band .in-tp'), '10:15');
      click('menu', { v: 'heure' });
      change('seance-date', null, '2026-11-24');
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2).date === gd('2026-11-24'), 'date de la séance');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Heure, L.parisToEpoch('2026-11-24', '10:15'), 'l\'heure suit la nouvelle date');
      click('menu', { v: 'salle' });
      click('salle-pick', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Salle, 2);
      assertIncludes(root().textContent, 'Salle Pasteur');
    });

    it('heure de début tapée à la main (01/12/2026) : n\'importe quelle heure, écrite comme le choix dans la grille ; l\'heure par défaut reste pré-remplie', async function () {
      await setup({ rows: d => { d.Suivi_Instance.find(r => r.id === 2).Heure = null; } });
      assertIncludes(text('.in-tp'), '09:30', 'heure par défaut de l\'instance tant que rien n\'est saisi');
      click('menu', { v: 'heure' });
      const field = () => q('.in-menu.in-tgrid input[data-chg="seance-heure"]');
      assertTrue(!!field(), 'champ « Heure exacte » dans le menu de l\'heure');
      assertEqual(field().value, '09:30', 'pré-rempli avec l\'heure par défaut');
      assertEqual(field().getAttribute('aria-label'), 'Heure de début exacte, par exemple 10:50');
      change('seance-heure', null, '10h50');
      let w = await waitCall('UpdateRecord', 'Suivi_Instance', 2);
      assertEqual(w.Heure, L.parisToEpoch('2026-11-23', '10:50'), 'une heure qui n\'est pas un quart d\'heure : écrite dans Suivi_Instance.Heure (heure de Paris)');
      assertFalse(!!q('.in-menu.in-tgrid'), 'le menu se ferme');
      await waitFor(() => text('.in-tp').indexOf('10:50') >= 0, 'le bandeau suit');
      step('odj');
      assertEqual(text('.in-pt[data-pt="1"] .in-ptime'), '10:50–11:00', 'les points repartent de l\'heure saisie');
      click('menu', { v: 'heure' });
      assertEqual(field().value, '10:50', 'le champ reprend l\'heure de la séance');
      // heure illisible : rien n\'est écrit, un message, le menu reste ouvert avec l\'heure d\'avant
      window.__TEST_CALLS__.length = 0;
      change('seance-heure', null, '25h99');
      await new Promise(r => setTimeout(r, 80));
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, 0, 'rien d\'écrit');
      assertIncludes(document.getElementById('toast').textContent, 'Heure non reconnue');
      assertTrue(!!field() && field().value === '10:50', 'menu ouvert, heure d\'avant');
      // heure déjà enregistrée : pas de réécriture
      change('seance-heure', null, '10:50');
      await new Promise(r => setTimeout(r, 80));
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, 0, 'même heure : aucune écriture');
      assertFalse(!!q('.in-menu.in-tgrid'));
      // la grille de quarts d\'heure continue de fonctionner
      click('menu', { v: 'heure' });
      click('time-pick', { s: 'heure', v: '09:15' });
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2).Heure === L.parisToEpoch('2026-11-23', '09:15'), 'quart d\'heure choisi dans la grille');
    });

    it('heure de début tapée sans date de séance : pas d\'écriture, un message', async function () {
      await setup({ rows: d => { d.Suivi_Instance.filter(x => x.Instance === 1).forEach(r => { r.Heure = null; r.date = null; }); } });
      click('menu', { v: 'heure' });
      window.__TEST_CALLS__.length = 0;
      change('seance-heure', null, '10:50');
      await new Promise(r => setTimeout(r, 80));
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, 0);
      assertIncludes(document.getElementById('toast').textContent, 'date de la séance');
    });

    it('nouvelle séance : Suivi_Instance (+28 jours, numéro suivant, heure habituelle) et invités permanents repris', async function () {
      await setup();
      click('menu', { v: 'seance' });
      click('seance-new');
      const added = await waitCall('AddRecord', 'Suivi_Instance');
      assertEqual(added.Instance, 1);
      assertEqual(added.Numero, '15');
      assertEqual(added.date, gd('2026-12-21'));
      assertEqual(added.Heure, L.parisToEpoch('2026-12-21', '09:30'));
      assertEqual(added.Salle, 1);
      await waitFor(() => calls('AddRecord', 'Instance_Invites').length === 2, 'invités permanents');
      const newGuests = calls('AddRecord', 'Instance_Invites');
      assertDeepEqual(newGuests.map(c => c.fields.Personne), [1, 2]);
      assertTrue(newGuests.every(c => c.fields.Seance === 5 && c.fields.Origine === 'Liste permanente'));
      await waitFor(() => text('.in-band .in-sel').includes('n°15'), 'nouvelle séance affichée');
      assertIncludes(text('.in-panel h2'), 'Ordre du jour');
    });

    it('nouvelle séance : les invités par défaut = liste permanente + composition de l\'instance (table Composition instances), sans doublon', async function () {
      await setup({ rows: d => { d.COMPOSITION_INSTANCES = COMPOSITION(); } });
      click('menu', { v: 'seance' });
      click('seance-new');
      await waitCall('AddRecord', 'Suivi_Instance');
      await waitFor(() => calls('AddRecord', 'Instance_Invites').length === 3, 'invités par défaut');
      assertDeepEqual(calls('AddRecord', 'Instance_Invites').map(c => c.fields.Personne), [1, 2, 4], 'Alice et Bob (permanents), Dana (composition) ; Alice une seule fois');
      assertTrue(calls('AddRecord', 'Instance_Invites').every(c => c.fields.Origine === 'Liste permanente'));
    });

    it('nouvelle séance : la composition lue par une référence vers une AUTRE table donne ses invités à la bonne instance (pas à celle dont les numéros coïncident)', async function () {
      const meta = (tables, cols) => {
        window.__mockSetTable('_grist_Tables', { id: tables.map((_, i) => i + 1), tableId: tables });
        window.__mockSetTable('_grist_Tables_column', { id: cols.map((_, i) => i + 1), parentId: cols.map(c => tables.indexOf(c.table) + 1), colId: cols.map(c => c.col), type: cols.map(c => c.type), description: cols.map(() => '') });
        return window.CoreGrist.loadColumnDescriptions();
      };
      await meta(['COMPOSITION_INSTANCES', 'Types_instance'], [
        { table: 'COMPOSITION_INSTANCES', col: 'Instance', type: 'Ref:Types_instance' }, { table: 'COMPOSITION_INSTANCES', col: 'Personne', type: 'Ref:Annuaire' }, { table: 'Types_instance', col: 'Nom', type: 'Text' }
      ]);
      try {
        // Types_instance : 1 = COPIL, 2 = CTO Innovation, 3 = Comité innovation (autres numéros que la table Instances)
        await setup({ rows: d => {
          d.Types_instance = [{ id: 1, Nom: 'COPIL' }, { id: 2, Nom: 'CTO Innovation' }, { id: 3, Nom: 'Comité innovation' }];
          d.COMPOSITION_INSTANCES = [{ id: 1, Instance: 1, Personne: 2 }, { id: 2, Instance: 2, Personne: 1 }, { id: 3, Instance: 2, Personne: 4 }, { id: 4, Instance: 3, Personne: 3 }];
        } });
        click('menu', { v: 'seance' });
        click('seance-new');
        await waitCall('AddRecord', 'Suivi_Instance');
        await waitFor(() => calls('AddRecord', 'Instance_Invites').length === 3, 'invités par défaut du CTO');
        assertDeepEqual(calls('AddRecord', 'Instance_Invites').map(c => c.fields.Personne), [1, 2, 4], 'CTO : Alice et Bob (permanents) + Dana (composition du CTO, pas celle du COPIL)');
        // et le paramétrage montre le contrôle : colonnes, types, nombre de personnes par instance
        click('settings-open');
        await waitFor(() => !!q('.in-dlg'), 'paramétrage');
        const block = qa('.in-dlg .in-fgrp').find(g => g.textContent.includes('Composition de l\'instance'));
        assertIncludes(block.textContent, 'Ref:Types_instance');
        assertIncludes(block.textContent, 'Personnes par instance : CTO Innovation 2 · Comité innovation 1 · COPIL 1');
      } finally {
        await meta([], []); // ne pas laisser ces métadonnées aux autres suites
      }
    });

    it('barre de navigation : « Instances » est un simple bouton (plus de menu déroulant), il ouvre la page', async function () {
      window.InstancesPage._reset();
      window.InstancesPage._setToday(TODAY);
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      const data = dataset();
      Object.keys(data).forEach(name => window.__mockSetTable(name, mk(data[name], data[name].length ? undefined : EMPTY_COLUMNS[name])));
      const btn = document.getElementById('btn-instances');
      assertTrue(!!btn, 'bouton « Instances » dans la barre');
      assertFalse(btn.hasAttribute('aria-haspopup'), 'plus de menu déroulant');
      assertFalse(btn.textContent.includes('▾'), 'plus de flèche de menu');
      assertEqual(document.getElementById('instances-menu'), null, 'le menu de la barre n\'existe plus');
      fireMouse(btn, 'click');
      await waitFor(() => !!q('.in-instsw'), 'la page se charge au clic');
      assertEqual(text('.in-inst-badge'), 'CTO Innovation');
    });

    it('bandeau : le choix d\'instance est dans la page, un bouton par instance principale (CTO Innovation, Comité innovation), l\'instance choisie en bleu', async function () {
      await setup();
      const group = q('.in-band .in-instsw');
      assertTrue(!!group, 'les boutons d\'instance sont dans le bandeau (même ligne que l\'ancien badge)');
      assertEqual(group.getAttribute('role'), 'radiogroup');
      const radios = qa('.in-instsw [role="radio"]');
      assertDeepEqual(radios.map(r => r.textContent.trim()), ['CTO Innovation', 'Comité innovation', 'Récap'], 'COPIL n\'est pas proposée pour l\'instant ; « Récap » (30/11/2026) est le 3e segment');
      assertDeepEqual(radios.map(r => r.getAttribute('aria-checked')), ['true', 'false', 'false']);
      assertTrue(radios[0].classList.contains('in-inst-badge'), 'l\'instance affichée est le badge bleu');
      assertDeepEqual(radios.map(r => r.tabIndex), [0, -1, -1], 'un seul arrêt de tabulation dans le groupe');
      assertTrue(!!q('.in-instsw [data-act="menu"][data-v="inst"]'), 'icône « Autres instances »');
      assertEqual(q('.in-instsw [data-act="menu"]').getAttribute('aria-label'), 'Autres instances');
      // un clic sur l'autre bouton change d'instance (et la retient par utilisateur)
      click('inst-pick', { id: 2 });
      assertEqual(text('.in-inst-badge'), 'Comité innovation');
      assertDeepEqual(qa('.in-instsw [role="radio"]').map(r => r.getAttribute('aria-checked')), ['false', 'true', 'false']);
      assertEqual(qa('.in-chip.in-off').length, 3, 'les étapes du Comité : Cellule op, Envoi du CR et Notifications grisées');
      await waitFor(() => String((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_instance) === '2', 'instance retenue');
      click('inst-pick', { id: 1 });
      assertEqual(text('.in-inst-badge'), 'CTO Innovation');
      assertEqual(qa('.in-chip.in-off').length, 0);
    });

    it('bandeau : les flèches gauche/droite passent d\'une instance à l\'autre (boutons radio) et gardent le focus', async function () {
      await withLayout(async () => { // page affichée : un bouton d'une page masquée ne prend pas le focus
        await setup();
        const on = () => q('.in-instsw [aria-checked="true"]');
        on().focus();
        fireKey(on(), 'ArrowRight');
        assertEqual(text('.in-inst-badge'), 'Comité innovation');
        assertTrue(document.activeElement === on(), 'le focus suit l\'instance choisie');
        fireKey(on(), 'ArrowRight');
        assertEqual(text('.in-inst-badge'), 'Récap', 'après les deux instances, le segment « Récap » (voir suite-instances-recap.js)');
        assertTrue(document.activeElement === on());
        fireKey(on(), 'ArrowRight');
        assertEqual(text('.in-inst-badge'), 'CTO Innovation', 'en boucle');
        assertTrue(document.activeElement === on());
        fireKey(on(), 'ArrowLeft');
        assertEqual(text('.in-inst-badge'), 'Récap', 'en boucle vers l\'arrière');
        fireKey(on(), 'ArrowLeft');
        assertEqual(text('.in-inst-badge'), 'Comité innovation');
      });
    });

    it('bandeau : l\'icône « Autres instances » ouvre un menu (vide pour l\'instant : COPIL et COT viendront), Échap le referme', async function () {
      await setup();
      assertEqual(qa('[data-inst-menu]').length, 0);
      click('menu', { v: 'inst' });
      assertTrue(!!q('[data-inst-menu]'), 'menu ouvert');
      assertIncludes(text('[data-inst-menu]'), 'COPIL et COT viendront plus tard');
      assertEqual(q('.in-instsw [data-act="menu"]').getAttribute('aria-expanded'), 'true');
      fireKey(q('.in-instsw [data-act="menu"]'), 'Escape');
      assertEqual(qa('[data-inst-menu]').length, 0, 'Échap referme le menu');
    });

    it('bandeau : sans instance principale reconnue, les deux premières font les boutons et les suivantes sont derrière l\'icône ; la choisie prend la place d\'un bouton', async function () {
      await setup({ rows: d => { d.Instances[0].Instances = 'CTO'; d.Instances[1].Instances = 'COT'; } });
      assertDeepEqual(qa('.in-instsw [role="radio"]').map(r => r.textContent.trim()), ['COPIL', 'COT', 'Récap'], 'les deux premières (ordre alphabétique), puis « Récap »');
      click('menu', { v: 'inst' });
      assertDeepEqual(qa('[data-inst-menu] .in-mi').map(b => b.firstChild.textContent), ['CTO']);
      click('inst-pick', { id: 1 }); // « CTO », hors des deux boutons
      assertEqual(text('.in-inst-badge'), 'CTO');
      assertEqual(qa('.in-instsw [role="radio"]').length, 4, 'l\'instance choisie s\'ajoute aux deux boutons (et à « Récap »)');
      assertEqual(qa('[data-inst-menu]').length, 0, 'le menu se referme');
    });

    it('bandeau sans séance : le choix d\'instance reste disponible', async function () {
      await setup({ rows: d => { d.Suivi_Instance = d.Suivi_Instance.filter(r => r.Instance !== 2); } });
      click('inst-pick', { id: 2 });
      assertIncludes(text('.in-band'), 'Aucune séance pour cette instance');
      assertEqual(text('.in-inst-badge'), 'Comité innovation');
      assertEqual(qa('.in-instsw [role="radio"]').length, 3, 'les deux instances et « Récap »');
      click('inst-pick', { id: 1 }); // et on peut revenir à l'autre instance, bandeau sans séance compris
      assertEqual(text('.in-inst-badge'), 'CTO Innovation');
      click('inst-pick', { id: 2 });
      click('menu', { v: 'inst' });
      assertTrue(!!q('[data-inst-menu]'), 'l\'icône « Autres instances » répond aussi sans séance');
    });

    it('table Instances introuvable : message clair plutôt qu\'une page vide', async function () {
      window.InstancesPage._reset();
      await window.CoreGrist.loadAllTables();
      await window.InstancesPage.open();
      assertIncludes(text('.in-loading'), 'Page Instances indisponible');
    });
  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — étape Ordre du jour', function () {
    it('affiche les créneaux calculés depuis l\'heure de début et signale le conflit de Chloé', async function () {
      await setup();
      step('odj');
      assertEqual(qa('.in-pt').length, 3, 'seuls les points de la séance affichée');
      assertEqual(text('.in-pt[data-pt="1"] .in-ptime'), '09:30–09:40');
      assertEqual(text('.in-pt[data-pt="2"] .in-ptime'), '09:40–10:10');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '10:10–10:35');
      assertTrue(point(2).classList.contains('in-flag'), 'point 2 en conflit');
      assertFalse(point(1).classList.contains('in-flag'));
      assertEqual(text('.in-toolbar .in-total'), '3 points · 1 h 05 · fin 10:35');
    });

    it('CTO : deux heures de début au choix (9h00 ou 10h45) dans le bandeau, écrites dans Suivi_Instance.Heure ; rien pour les autres instances', async function () {
      await setup({ rows: d => { d.Suivi_Instance.find(r => r.id === 2).Heure = null; } }); // colonne heure vide (cas le plus courant)
      const seg = () => q('.in-seg[aria-label="Heure de début de la séance"]');
      const labels = () => Array.from(seg().querySelectorAll('button')).map(b => b.textContent);
      assertDeepEqual(labels(), ['9h00', '10h45'], 'les deux heures du CTO');
      assertEqual(seg().querySelectorAll('.in-on').length, 0, 'colonne vide : aucune heure mise en valeur (l\'heure affichée est la valeur par défaut)');
      assertIncludes(text('.in-tp'), '09:30', 'heure par défaut de l\'instance en attendant');
      click('time-pick', { s: 'heure', v: '10:45' });
      const w = await waitCall('UpdateRecord', 'Suivi_Instance', 2);
      assertEqual(w.Heure, L.parisToEpoch('2026-11-23', '10:45'), 'écrit dans la colonne heure de la séance (même date)');
      await waitFor(() => seg().querySelector('.in-on') && seg().querySelector('.in-on').textContent === '10h45', 'heure choisie mise en valeur');
      assertEqual(seg().querySelector('.in-on').getAttribute('aria-pressed'), 'true');
      assertIncludes(text('.in-tp'), '10:45', 'le bandeau suit');
      step('odj');
      assertEqual(text('.in-pt[data-pt="1"] .in-ptime'), '10:45–10:55', 'les points repartent de la nouvelle heure');
      click('time-pick', { s: 'heure', v: '09:00' });
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2).Heure === L.parisToEpoch('2026-11-23', '09:00'), 'retour à 9h00');
      await waitFor(() => seg().querySelector('.in-on') && seg().querySelector('.in-on').textContent === '9h00', 'bascule sur 9h00');
      // sans date de séance : pas d'écriture, un message
      await setup({ rows: d => { d.Suivi_Instance.filter(x => x.Instance === 1).forEach(r => { r.Heure = null; r.date = null; }); } }); // séances du CTO sans date
      window.__TEST_CALLS__.length = 0;
      click('time-pick', { s: 'heure', v: '10:45' });
      await new Promise(r => setTimeout(r, 80));
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, 0, 'sans date, aucune heure n\'est écrite : ' + JSON.stringify(calls('UpdateRecord', 'Suivi_Instance')));
      // Comité innovation : pas de choix imposé
      window.InstancesPage.state.prefs.instanceId = 2;
      window.InstancesPage.render();
      assertFalse(!!seg(), 'pas de choix d\'heure pour les autres instances');
      window.InstancesPage.state.prefs.instanceId = null;
    });

    it('ajouter, renommer, changer la durée (les heures suivantes se recalculent) et supprimer un point', async function () {
      await setup();
      step('odj');
      click('pt-add');
      const added = await waitCall('AddRecord', 'Instance_Points');
      assertEqual(added.Seance, 2);
      assertEqual(added.Ordre, 4);
      assertEqual(added.Duree_min, 15);
      assertDeepEqual(added.Projets, ['L']);
      assertDeepEqual(added.Presentateurs, ['L'], 'aucun présentateur au départ');
      await waitFor(() => qa('.in-pt').length === 4, 'quatrième point affiché');

      const row = point(1);
      change('pt-titre', { id: 1 }, 'Approbation du CR n°13');
      assertTrue(row.isConnected, 'le rendu est repoussé : un clic qui suit la saisie ne doit pas tomber dans le vide');
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Titre, 'Approbation du CR n°13');
      await waitFor(() => !row.isConnected, 'rendu après la saisie');

      change('pt-duree', { id: 1 }, '20');
      await waitFor(() => text('.in-pt[data-pt="2"] .in-ptime') === '09:50–10:20', 'heures recalculées');
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Duree_min, 20);

      click('pt-del', { id: 3 });
      assertEqual(calls('RemoveRecord', 'Instance_Points').length, 1);
      assertEqual(calls('RemoveRecord', 'Instance_Points')[0].id, 3);
      assertEqual(qa('.in-pt').length, 3);
    });

    it('nature du point : trois états exclusifs', async function () {
      await setup();
      step('odj');
      click('pt-nat', { id: 3, v: 'information' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Nature, 'Information');
      assertTrue(!!point(3).querySelector('.in-seg-i .in-on.in-information'));
      assertFalse(!!point(3).querySelector('.in-seg-i .in-on.in-validation'));
    });

    it('monter / descendre un point réécrit uniquement les Ordre qui changent', async function () {
      await setup();
      step('odj');
      click('pt-down', { id: 1 });
      const updates = calls('UpdateRecord', 'Instance_Points').map(c => [c.id, c.fields.Ordre]).sort((a, b) => a[0] - b[0]);
      assertDeepEqual(updates, [[1, 2], [2, 1]], 'le point 3 garde son rang : pas d\'écriture inutile');
      assertEqual(qa('.in-pt .in-ptitle')[0].value, 'INNOVX — jalon', 'le point 2 passe en tête');
      assertEqual(text('.in-pt:nth-child(1) .in-ptime'), '09:30–10:00');
    });

    // ---- Sous-points (Antoine 10/11 : « replié par défaut », durée dans le parent, parent = total quand tous sont remplis) ----
    const SUBS_ROWS = d => {
      const base = { Seance: 2, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' };
      d.Instance_Points.push(
        Object.assign({ id: 21, Parent: 3, Ordre: 1, Titre: 'Premier sous-point', Nature: 'Information', Duree_min: 10 }, base),
        Object.assign({ id: 22, Parent: 3, Ordre: 2, Titre: '', Nature: 'Discussion', Duree_min: 0 }, base)
      );
    };

    it('sous-points : repliés par défaut (le nombre se lit sur le bouton), le bouton les déplie avec les mêmes propriétés qu\'un point', async function () {
      await setup({ rows: SUBS_ROWS });
      step('odj');
      assertEqual(qa('.in-pt').length, 3, 'repliés : seuls les points de l\'ordre du jour sont affichés');
      assertEqual(text('.in-pt[data-pt="3"] .in-subtog .in-subn'), '2', 'le nombre de sous-points sur le bouton');
      assertFalse(!!point(1).querySelector('.in-subn'), 'pas de nombre sans sous-point');
      assertEqual(point(3).querySelector('.in-subtog').getAttribute('aria-expanded'), 'false');
      click('sub-toggle', { id: 3 });
      assertEqual(qa('.in-pt').length, 5);
      assertEqual(qa('.in-pt.in-sub').length, 2);
      const sub = point(21);
      ['.in-ptitle', '.in-seg-i', '.in-pdur input', '.in-g-proj', '.in-g-pres', '.in-g-inv', '.in-g-doc', '.in-ptrash', '.in-ptime'].forEach(sel => assertTrue(!!sub.querySelector(sel), 'même propriété que le point : ' + sel));
      assertEqual(sub.querySelector('.in-ptitle').value, 'Premier sous-point');
      assertTrue(!!sub.querySelector('.in-seg-i .in-on.in-information'));
      assertEqual(text('.in-pt[data-pt="21"] .in-ptime'), '10:10–10:20', 'le premier sous-point commence avec son point');
      assertEqual(text('.in-pt[data-pt="22"] .in-ptime'), '10:20', 'sous-point encore vide : seulement son début');
      assertEqual(point(3).querySelector('.in-subtog').getAttribute('aria-expanded'), 'true');
      assertEqual(qa('.in-pt .in-ptitle').map(e => e.value).slice(2, 5).join('|'), 'Notifications prêtes|Premier sous-point|', 'sous-points juste sous leur point');
      assertTrue(!!point(21).querySelector('[data-drag]'), 'un sous-point se glisse aussi (03/12/2026 : pour changer son ordre, ou en faire un point), les flèches restent');
      click('sub-toggle', { id: 3 });
      assertEqual(qa('.in-pt').length, 3, 'replié de nouveau');
    });

    it('sous-points : le point garde sa durée tant qu\'un sous-point est vide, puis prend le total quand tous sont remplis (sa durée saisie n\'est jamais écrasée)', async function () {
      await setup({ rows: SUBS_ROWS });
      step('odj');
      click('sub-toggle', { id: 3 });
      const dur = id => point(id).querySelector('.in-pdur input');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '10:10–10:35', 'sous-point 22 vide : le point garde ses 25 min');
      assertEqual(dur(3).value, '25');
      assertFalse(dur(3).disabled);
      // le second sous-point est renseigné (5 min) : tous remplis, le point prend 10 + 5 = 15 min
      change('pt-duree', { id: 22 }, '5');
      await waitFor(() => text('.in-pt[data-pt="3"] .in-ptime') === '10:10–10:25', 'le point prend le total');
      assertEqual(dur(3).value, '15');
      assertTrue(dur(3).disabled, 'durée du point = total : champ grisé');
      assertEqual(text('.in-pt[data-pt="22"] .in-ptime'), '10:20–10:25');
      assertFalse(!!calls('UpdateRecord', 'Instance_Points').find(c => c.id === 3 && c.fields.Duree_min !== undefined), 'la durée saisie du point n\'est pas réécrite');
      assertIncludes(text('.in-subbar'), 'Le point prend le total des sous-points : 15 min');
      // le total remonte aussi dans la ligne « durée de l'instance »
      assertEqual(text('.in-toolbar .in-total'), '3 points · 55 min · fin 10:25');
      // un sous-point vidé : le point retrouve ses 25 min
      change('pt-duree', { id: 22 }, '');
      await waitFor(() => text('.in-pt[data-pt="3"] .in-ptime') === '10:10–10:35', 'le point retrouve sa durée');
      assertEqual(dur(3).value, '25');
      assertFalse(dur(3).disabled);
    });

    it('sous-points : renseignés au-delà de la durée du point alors qu\'un reste vide → alerte orange, le point ne bouge pas', async function () {
      await setup({ rows: d => { SUBS_ROWS(d); d.Instance_Points.find(p => p.id === 21).Duree_min = 20; d.Instance_Points.push({ id: 23, Seance: 2, Parent: 3, Ordre: 3, Titre: '', Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }); } });
      step('odj');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '10:10–10:35', 'le point garde 25 min (22 est vide)');
      assertTrue(point(3).querySelector('.in-subtog').classList.contains('in-over'), 'bouton orange');
      assertIncludes(point(3).querySelector('.in-subtog').title, '5 min de plus');
      assertIncludes(q('.in-alert-pill').title, 'sous-points durent plus', 'alerte non bloquante de l\'étape');
    });

    it('sous-points : ajouter (même nature que le point, durée vide), supprimer, et remonter / descendre entre frères seulement', async function () {
      await setup({ rows: SUBS_ROWS });
      step('odj');
      click('sub-toggle', { id: 1 });
      assertIncludes(text('.in-subbar'), 'Durée du point : 10 min');
      click('sub-add', { id: 1 });
      const added = await waitCall('AddRecord', 'Instance_Points');
      assertEqual(added.Parent, 1);
      assertEqual(added.Ordre, 1);
      assertEqual(added.Duree_min, 0, 'durée vide : le point garde la sienne');
      assertEqual(added.Nature, 'Validation', 'même nature que le point');
      assertEqual(added.Seance, 2);
      assertDeepEqual(added.Projets, ['L']);
      await waitFor(() => qa('.in-pt.in-sub').length === 1, 'sous-point affiché, point déplié');
      assertEqual(text('.in-pt[data-pt="1"] .in-subtog .in-subn'), '1');
      // deux sous-points sous le point 3 : l'ordre ne bouge qu'entre eux
      click('sub-toggle', { id: 3 });
      window.__TEST_CALLS__.length = 0;
      click('pt-down', { id: 21 });
      assertDeepEqual(calls('UpdateRecord', 'Instance_Points').map(c => [c.id, c.fields.Ordre]).sort((a, b) => a[0] - b[0]), [[21, 2], [22, 1]], 'seuls les frères changent de rang');
      await waitFor(() => qa('.in-pt[data-pt="3"] ~ .in-pt.in-sub .in-ptitle')[0].value === '', 'sous-point 22 passé devant');
      assertTrue(point(22).querySelector('[data-act="pt-up"]').disabled, 'le premier sous-point ne monte pas');
      // supprimer un sous-point : seulement lui
      window.__TEST_CALLS__.length = 0;
      click('pt-del', { id: 22 });
      assertDeepEqual(calls('RemoveRecord', 'Instance_Points').map(c => c.id), [22]);
    });

    it('sous-points : ajouter un sous-point met le curseur dans son titre (saisie fluide)', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        click('sub-toggle', { id: 2 });
        click('sub-add', { id: 2 });
        await waitFor(() => document.activeElement && document.activeElement.classList.contains('in-ptitle') && document.activeElement.closest('.in-pt.in-sub'), 'le focus est dans le titre du nouveau sous-point');
        assertEqual(document.activeElement.value, '');
      });
    });

    it('sous-points : supprimer un point qui en porte demande confirmation et emporte ses sous-points', async function () {
      await setup({ rows: SUBS_ROWS });
      step('odj');
      click('pt-del', { id: 3 });
      assertEqual(calls('RemoveRecord', 'Instance_Points').length, 0, 'rien n\'est supprimé avant confirmation');
      assertIncludes(text('.in-subbar.in-del'), 'Supprimer ce point et ses 2 sous-points ?');
      click('menu-close');
      assertEqual(calls('RemoveRecord', 'Instance_Points').length, 0);
      assertFalse(!!q('.in-subbar.in-del'), 'confirmation fermée');
      click('pt-del', { id: 3 });
      click('pt-del-ok', { id: 3 });
      assertDeepEqual(calls('RemoveRecord', 'Instance_Points').map(c => c.id).sort((a, b) => a - b), [3, 21, 22], 'le point et ses deux sous-points');
      assertEqual(qa('.in-pt').length, 2);
    });

    it('sous-points : un sous-point sans point (parent absent ou lui-même sous-point) reste visible comme un point', async function () {
      await setup({ rows: d => {
        SUBS_ROWS(d);
        d.Instance_Points.push({ id: 31, Seance: 2, Parent: 999, Ordre: 8, Titre: 'Parent disparu', Nature: 'Discussion', Duree_min: 5, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' });
        d.Instance_Points.push({ id: 32, Seance: 2, Parent: 21, Ordre: 9, Titre: 'Sous-sous-point', Nature: 'Discussion', Duree_min: 5, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' });
      } });
      step('odj');
      assertEqual(qa('.in-pt').length, 5, 'points 1 à 3 + deux lignes au premier niveau');
      assertEqual(point(31).querySelector('.in-ptitle').value, 'Parent disparu');
      assertEqual(point(32).querySelector('.in-ptitle').value, 'Sous-sous-point');
      assertFalse(point(32).classList.contains('in-sub'));
    });

    it('sous-points : les invités, leurs horaires de passage, les conflits et les notifications liées en tiennent compte', async function () {
      await setup({ rows: d => {
        SUBS_ROWS(d);
        const sub = d.Instance_Points.find(p => p.id === 21);
        sub.Invites = ['L', 2]; sub.Projets = ['L', 13];
        d.Instance_Invites.find(g => g.id === 2).Dispo_a = '10:00'; // Bob n'est là que jusqu'à 10:00
      } });
      step('invites');
      const bob = qa('.in-grow:not(.in-head)').find(r => r.querySelector('.in-pname').textContent.includes('Bob'));
      assertIncludes(bob.querySelector('.in-sj').textContent, '10:10 · Premier sous-point', 'le sujet de Bob est un sous-point');
      assertTrue(bob.classList.contains('in-flag'), 'indisponible sur le créneau du sous-point');
      step('odj');
      click('sub-toggle', { id: 3 });
      assertTrue(point(21).classList.contains('in-flag'), 'le sous-point en conflit est signalé');
      assertFalse(point(3).classList.contains('in-flag'), 'pas le point parent');
      step('notifs');
      assertEqual(qa('.in-nrow:not(.in-head)').length, 4, 'le projet relié à un sous-point est listé');
    });

    it('sous-points : une seule ligne par sous-point, colonnes alignées avec celles des points, titre toujours en entier', async function () {
      await withLayout(async () => {
        await setup({ rows: SUBS_ROWS });
        step('odj');
        q('.in-pts').style.width = '1154px';
        click('sub-toggle', { id: 3 });
        await settleResize();
        const rel = (el, sel) => { const r = el.querySelector(sel).getBoundingClientRect(); return Math.round(r.left - el.getBoundingClientRect().left); };
        const rowH = id => Math.round(point(id).getBoundingClientRect().height);
        assertTrue(rowH(21) < 56 && rowH(22) < 56, 'un sous-point tient sur une seule ligne (' + rowH(21) + ' px)');
        assertTrue(rowH(21) <= rowH(3), 'un sous-point n\'est pas plus haut qu\'un point');
        ['.in-ptime', '.in-seg-i', '.in-pdur', '.in-pgroups', '.in-ptrash'].forEach(sel => assertEqual(rel(point(21), sel), rel(point(3), sel), 'colonne alignée : ' + sel));
        const w = id => Math.round(point(id).querySelector('.in-ptitle').getBoundingClientRect().width);
        assertTrue(Math.abs(w(3) - w(21)) < 40, 'le retrait du sous-point reste modeste (' + w(3) + ' → ' + w(21) + ' px)');
        point(21).querySelector('.in-ptitle').value = 'Un sous-point avec un titre assez long pour passer sur plusieurs lignes dans la zone de texte, sans jamais être coupé';
        point(21).querySelector('.in-ptitle').dispatchEvent(new Event('input', { bubbles: true }));
        await settleResize();
        const ta = point(21).querySelector('.in-ptitle');
        assertTrue(ta.scrollHeight <= ta.clientHeight + 1, 'titre jamais coupé');
      });
    });

    it('ordre du jour : la partie gauche d\'une ligne (poignée, flèches, heures) reste compacte, les heures sont empilées (27/11)', async function () {
      await withLayout(async () => {
        await setup({ rows: SUBS_ROWS });
        step('odj');
        // 1190 px (1154 avant le 01/12/2026) : le bouton ⛓ « Lier à un autre point » ajoute ~35 px à la colonne de droite de la ligne la plus chargée du jeu de données et rogne autant le titre ;
        // à 1154 px « Approbation du compte rendu » passerait à la ligne (2 px de marge). Ce test garde la compacité de la PARTIE GAUCHE de la ligne, pas la largeur du titre.
        q('.in-pts').style.width = '1190px';
        await settleResize();
        const row = point(1), box = sel => row.querySelector(sel).getBoundingClientRect();
        const left = Math.round(box('.in-ptitle').left - row.getBoundingClientRect().left);
        // avant : poignée 22 + flèches 20 + colonne d'heures figée à 108 px, soit plus de 160 px avant le titre. Les seuils laissent de la marge à la police de la
        // machine (la colonne des heures épouse leur largeur : le titre est à ≈ 109 px avec Inter, ≈ 114 px avec DejaVu Sans, la police de repli de la CI) mais restent sous l'ancien rendu.
        assertTrue(left <= 135, 'le titre commence à ' + left + ' px du bord de la ligne (135 px au plus)');
        assertEqual(text('.in-pt[data-pt="1"] .in-ptime'), '09:30–09:40', 'le texte des heures reste « début–fin »');
        const t = box('.in-ptime'), start = box('.in-ptime b'), end = box('.in-ptime i');
        assertTrue(end.top >= start.bottom - 1, 'la fin est sous le début');
        assertTrue(t.width < 70, 'la colonne des heures est étroite (' + Math.round(t.width) + ' px), bien moins que les 108 px d\'avant');
        assertTrue(Math.round(row.getBoundingClientRect().height) < 56, 'la ligne ne grandit pas pour autant (' + Math.round(row.getBoundingClientRect().height) + ' px)');
      });
    });

    // ---- Clavier dans le titre d'un point (Antoine 12/11) : Entrée ajoute un point ; Maj/Ctrl+Entrée = retour à la ligne ----
    const typeInto = (el, value) => { el.focus(); el.select(); document.execCommand('insertText', false, value); };
    const keyEnter = (el, mods) => { const ev = new KeyboardEvent('keydown', Object.assign({ key: 'Enter', bubbles: true, cancelable: true }, mods || {})); el.dispatchEvent(ev); return ev; };

    it('Entrée dans le titre d\'un point : enregistre le titre et ajoute un nouveau point juste après (rangs suivants décalés), curseur dans son titre', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        const ta = point(1).querySelector('.in-ptitle');
        typeInto(ta, 'Approbation (modifiée)'); // vraie saisie : le navigateur déclenche « change » quand le champ perd le focus
        const ev = keyEnter(ta);
        assertTrue(ev.defaultPrevented, 'pas de retour à la ligne');
        assertEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Titre, 'Approbation (modifiée)', 'le titre est enregistré');
        const added = await waitCall('AddRecord', 'Instance_Points');
        assertEqual(added.Ordre, 2, 'juste après le point 1');
        assertEqual(added.Duree_min, 15);
        assertFalse('Parent' in added && added.Parent, 'un point, pas un sous-point');
        assertDeepEqual(calls('UpdateRecord', 'Instance_Points').filter(c => c.fields.Ordre != null).map(c => [c.id, c.fields.Ordre]).sort((a, b) => a[0] - b[0]), [[2, 3], [3, 4]], 'les points suivants descendent d\'un rang');
        await waitFor(() => qa('.in-pt').length === 4, 'nouveau point affiché');
        assertEqual(qa('.in-pt .in-ptitle')[1].value, '', 'il est juste après le premier');
        await waitFor(() => document.activeElement === qa('.in-pt .in-ptitle')[1], 'le curseur est dans le titre du nouveau point');
        // Entrée dans ce titre encore vide : pas de ligne vide en rafale
        const before = calls('AddRecord', 'Instance_Points').length;
        keyEnter(document.activeElement);
        await new Promise(r => setTimeout(r, 120));
        assertEqual(calls('AddRecord', 'Instance_Points').length, before, 'titre vide : rien n\'est ajouté');
      });
    });

    it('Entrée dans le titre d\'un sous-point : ajoute un sous-point juste après, sous le même point', async function () {
      await withLayout(async () => {
        await setup({ rows: SUBS_ROWS });
        step('odj');
        click('sub-toggle', { id: 3 });
        const ta = point(21).querySelector('.in-ptitle');
        ta.focus();
        keyEnter(ta);
        const added = await waitCall('AddRecord', 'Instance_Points');
        assertEqual(added.Parent, 3, 'même point parent');
        assertEqual(added.Ordre, 2, 'juste après le sous-point 21');
        assertEqual(added.Duree_min, 0, 'durée vide : le point garde la sienne');
        assertDeepEqual(calls('UpdateRecord', 'Instance_Points').filter(c => c.fields.Ordre != null).map(c => [c.id, c.fields.Ordre]), [[22, 3]], 'seul le sous-point suivant est décalé, jamais les points');
        await waitFor(() => qa('.in-pt.in-sub').length === 3, 'sous-point ajouté');
        await waitFor(() => document.activeElement && document.activeElement.closest('.in-pt.in-sub') && document.activeElement.value === '' && document.activeElement.closest('.in-pt').dataset.pt !== '22', 'curseur dans le nouveau sous-point');
      });
    });

    it('Maj+Entrée ou Ctrl+Entrée dans le titre : retour à la ligne, rien n\'est ajouté ; les autres champs enregistrent avec Entrée', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        const ta = point(2).querySelector('.in-ptitle');
        ta.focus(); ta.value = 'AB'; ta.setSelectionRange(1, 1);
        const shift = keyEnter(ta, { shiftKey: true });
        assertFalse(shift.defaultPrevented, 'Maj+Entrée : retour à la ligne natif du navigateur');
        const ctrl = keyEnter(ta, { ctrlKey: true });
        assertTrue(ctrl.defaultPrevented);
        assertEqual(ta.value, 'A\nB', 'Ctrl+Entrée insère un retour à la ligne à l\'endroit du curseur');
        keyEnter(ta, { metaKey: true });
        assertEqual(ta.value, 'A\n\nB', 'Cmd+Entrée aussi');
        await new Promise(r => setTimeout(r, 120));
        assertEqual(calls('AddRecord', 'Instance_Points').length, 0, 'aucun ajout');
        assertTrue(document.activeElement === ta, 'on reste dans le titre');
        // dans un champ d'une seule ligne (durée) : Entrée enregistre, n'ajoute rien
        const dur = point(2).querySelector('.in-pdur input');
        typeInto(dur, '45');
        keyEnter(dur);
        assertEqual(lastFields('UpdateRecord', 'Instance_Points', 2).Duree_min, 45);
        await new Promise(r => setTimeout(r, 120));
        assertEqual(calls('AddRecord', 'Instance_Points').length, 0, 'Entrée dans la durée n\'ajoute pas de point');
      });
    });

    // ---- Glisser-déposer : on peut aussi descendre un point tout en bas (Antoine 12/11) ----
    const dragTo = (fromId, target, clientY, drop) => {
      const dt = new DataTransfer();
      point(fromId).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY }));
      if (drop) target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientY }));
    };
    const orderWrites = () => calls('UpdateRecord', 'Instance_Points').filter(c => c.fields.Ordre != null).map(c => [c.id, c.fields.Ordre]).sort((a, b) => a[0] - b[0]);
    const lower = el => { const r = el.getBoundingClientRect(); return r.top + r.height * 0.8; };
    const upper = el => { const r = el.getBoundingClientRect(); return r.top + r.height * 0.2; };

    it('glisser-déposer : un point se dépose SOUS le dernier (moitié basse de la dernière ligne), le trait de dépôt indique où', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        dragTo(1, point(3), lower(point(3)), false);
        assertTrue(point(3).classList.contains('in-drop-after'), 'trait sous la ligne');
        assertFalse(point(3).classList.contains('in-drop'));
        point(3).dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientY: upper(point(3)) }));
        assertTrue(point(3).classList.contains('in-drop') && !point(3).classList.contains('in-drop-after'), 'moitié haute : trait au-dessus');
        point(3).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientY: lower(point(3)) }));
        assertDeepEqual(orderWrites(), [[1, 3], [2, 1], [3, 2]], 'le point 1 passe en dernier');
        await waitFor(() => qa('.in-pt .in-ptitle')[2].value === 'Approbation du compte rendu', 'point 1 en dernier à l\'écran');
        assertEqual(qa('.in-dragging,.in-drop,.in-drop-after,.in-dragon').length, 0, 'plus de marque de glissement');
      });
    });

    it('glisser-déposer : la zone « tout en bas » apparaît pendant le glissement et met le point en dernier ; sur un sous-point : après son point', async function () {
      await withLayout(async () => {
        await setup({ rows: SUBS_ROWS });
        step('odj');
        const zone = q('.in-dropend');
        assertTrue(!!zone, 'zone de dépôt en fin de liste');
        assertTrue(zone.getBoundingClientRect().height < 2, 'invisible hors glissement (aucune place perdue)');
        dragTo(1, zone, 0, false);
        assertTrue(q('.in-pts').classList.contains('in-dragon'));
        assertTrue(zone.getBoundingClientRect().height >= 30, 'la zone s\'agrandit pendant le glissement');
        assertTrue(zone.classList.contains('in-drop-after'), 'et se surligne quand on est dessus');
        zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientY: 0 }));
        assertDeepEqual(orderWrites(), [[1, 3], [2, 1], [3, 2]], 'tout en bas');
        assertFalse(q('.in-pts').classList.contains('in-dragon'));
        // Sur un sous-point (ouvert), un point SANS sous-point les rejoint (03/12/2026, avant le sous-point visé quand on est sur sa moitié haute) ; un point qui en porte déjà se place après son point,
        // jamais au milieu des sous-points (voir suite-instances-options.js)
        window.__TEST_CALLS__.length = 0;
        await setup({ rows: SUBS_ROWS });
        step('odj');
        click('sub-toggle', { id: 3 });
        dragTo(1, point(21), upper(point(21)), true);
        assertDeepEqual(calls('UpdateRecord', 'Instance_Points').map(c => [c.id, c.fields]).sort((a, b) => a[0] - b[0]), [[1, { Parent: 3 }], [2, { Ordre: 1 }], [3, { Ordre: 2 }], [21, { Ordre: 2 }], [22, { Ordre: 3 }]], 'le point 1 devient le premier sous-point du point 3 ; les rangs se resserrent');
      });
    });

    it('glisser-déposer : le point déposé prend la place de la cible (une seule écriture groupée)', async function () {
      await setup();
      step('odj');
      const grip = point(3).querySelector('[data-drag]');
      const dt = new DataTransfer();
      grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      assertTrue(point(3).classList.contains('in-dragging'));
      point(1).dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      assertTrue(point(1).classList.contains('in-drop'));
      point(1).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const updates = calls('UpdateRecord', 'Instance_Points').map(c => [c.id, c.fields.Ordre]).sort((a, b) => a[0] - b[0]);
      assertDeepEqual(updates, [[1, 2], [2, 3], [3, 1]]);
      assertEqual(qa('.in-pt .in-ptitle')[0].value, 'Notifications prêtes');
      assertEqual(qa('.in-dragging,.in-drop').length, 0);
    });

    it('relier un projet : RefList écrite en [\'L\', ...ids]', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'proj:1' });
      click('pt-proj', { id: 1, v: 13 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Projets, ['L', 13]);
      assertTrue(!!point(1).querySelector('.in-tag.in-proj'), 'le projet relié apparaît en étiquette');
      click('pt-proj', { id: 1, v: 13 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Projets, ['L']);
    });

    it('présenté par : une ou plusieurs personnes par point, RefList vers Annuaire', async function () {
      await setup();
      step('odj');
      const names = id => qa('.in-pt[data-pt="' + id + '"] .in-tag.in-pres').map(t => t.firstChild.textContent);
      assertDeepEqual(names(1), [], 'point sans présentateur');
      assertDeepEqual(names(2), ['A. Martin']);
      assertDeepEqual(names(3), ['A. Martin', 'B. Durand'], 'plusieurs présentateurs sur un même point');
      assertIncludes(q('.in-pt[data-pt="2"] .in-tag.in-pres').title, 'Présenté par Alice Martin');
      click('menu', { v: 'pres:1' });
      assertTrue(!!q('.in-menu input[data-filter]'), 'recherche dans la liste des personnes');
      click('pt-pres', { id: 1, v: 2 });
      assertDeepEqual(lastPres(1), ['L', 2]);
      click('pt-pres', { id: 1, v: 3 }); // le menu reste ouvert : plusieurs personnes à la suite
      assertDeepEqual(lastPres(1), ['L', 2, 3]);
      await waitFor(() => names(1).length === 2, 'deux présentateurs affichés');
      assertDeepEqual(names(1), ['B. Durand', 'C. Petit']);
      assertEqual(qa('.in-menu .in-mi.in-on').length, 2, 'les présentateurs sont repérés dans la liste');
      click('pt-pres', { id: 1, v: 2 }); // recliquer retire
      assertDeepEqual(lastPres(1), ['L', 3]);
      click('menu', { v: 'pres:1' });
      click('pt-pres', { id: 1, v: 3 });
      assertDeepEqual(lastPres(1), ['L'], 'dernier présentateur retiré par sa croix');
    });

    it('présenté par : une personne hors de la liste par défaut de l\'instance est aussi invitée (et reliée au point) ; une personne de la liste ne l\'est pas', async function () {
      await setup({ people: [{ id: 5, NOM: 'Vidal', Prenom: 'Eve', nom_et_Prenom: 'Eve Vidal', Email: '', Poste2: 0 }], rows: d => { d.COMPOSITION_INSTANCES = COMPOSITION(); } });
      step('odj');
      const guestsAdded = () => calls('AddRecord', 'Instance_Invites').filter(c => c.fields.Origine === 'Ajouté sur un point');
      // Bob (permanent) : présentateur seulement, personne n'est ajouté
      click('menu', { v: 'pres:1' });
      click('pt-pres', { id: 1, v: 2 });
      assertEqual(guestsAdded().length, 0, 'une personne de la liste par défaut n\'est pas ajoutée aux invités');
      assertTrue(calls('UpdateRecord', 'Instance_Points').every(c => !('Invites' in c.fields)), 'la liste des invités du point n\'est pas touchée');
      // Dana (composition du CTO) : dans la liste par défaut aussi
      click('pt-pres', { id: 1, v: 4 });
      assertEqual(guestsAdded().length, 0, 'la composition de l\'instance fait partie de la liste par défaut');
      // Eve : hors liste, pas encore invitée → invitée « Ajouté sur un point », reliée au point, présentatrice
      click('pt-pres', { id: 1, v: 5 });
      await waitFor(() => guestsAdded().length === 1, 'Eve ajoutée aux invités');
      const added = guestsAdded()[0].fields;
      assertEqual(added.Personne, 5);
      assertEqual(added.Seance, 2, 'invitée de CETTE séance');
      assertEqual(added.Reponse, 'À confirmer');
      assertDeepEqual(lastPres(1), ['L', 2, 4, 5]);
      await waitFor(() => { const f = lastFields('UpdateRecord', 'Instance_Points', 1); return f && 'Invites' in f; }, 'invitée aussi reliée au point');
      const newId = calls('AddRecord', 'Instance_Invites').length ? 5 : 0; // id de l'invitée (4 invités existants dans le jeu de données)
      const link = lastFields('UpdateRecord', 'Instance_Points', 1).Invites;
      assertEqual(link.length, 2, 'liste des invités du point : ["L", id]');
      assertEqual(link[0], 'L');
      assertTrue(newId > 0 && link[1] > 4, 'lien vers la nouvelle invitée');
      await waitFor(() => qa('.in-pt[data-pt="1"] .in-g-inv .in-tag').length === 1, 'étiquette d\'invité sur le point');
      // Retirer la présentatrice ne retire PAS l'invitée ; la rechoisir ne la recrée pas
      click('pt-pres', { id: 1, v: 5 });
      assertDeepEqual(lastPres(1), ['L', 2, 4]);
      assertEqual(calls('RemoveRecord', 'Instance_Invites').length, 0, 'l\'invitée reste invitée');
      click('pt-pres', { id: 1, v: 5 });
      await new Promise(r => setTimeout(r, 30));
      assertEqual(guestsAdded().length, 1, 'pas de second ajout pour la même personne');
      const withInvites = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === 1 && 'Invites' in c.fields);
      assertEqual(withInvites.length, 1, 'le lien au point n\'est pas réécrit');
      assertEqual(withInvites[0].fields.Invites.length, 2, 'et pas de doublon dans la liste du point');
    });

    it('présenté par : une personne déjà invitée sur la séance (ajoutée sur un autre point) est seulement reliée au point', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'pres:1' });
      click('pt-pres', { id: 1, v: 3 }); // Chloé : invitée spécifique du point 2, hors liste par défaut
      await waitFor(() => { const f = lastFields('UpdateRecord', 'Instance_Points', 1); return f && 'Invites' in f; }, 'Chloé reliée au point 1');
      assertEqual(calls('AddRecord', 'Instance_Invites').length, 0, 'aucune seconde fiche d\'invité pour Chloé');
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Invites, ['L', 3]);
    });

    it('présenté par : le menu indique « ajout aux invités » pour une personne hors liste par défaut et pas encore invitée', async function () {
      await setup({ people: [{ id: 5, NOM: 'Vidal', Prenom: 'Eve', nom_et_Prenom: 'Eve Vidal', Email: '', Poste2: 0 }] });
      step('odj');
      click('menu', { v: 'pres:1' });
      const row = id => qa('.in-menu .in-mi').find(b => b.getAttribute('data-id') === '1' && b.getAttribute('data-v') === String(id));
      assertIncludes(row(5).textContent, 'ajout aux invités', 'Eve : hors liste, pas invitée');
      assertTrue(row(2).textContent.indexOf('ajout aux invités') < 0, 'Bob : dans la liste par défaut');
      assertTrue(row(3).textContent.indexOf('ajout aux invités') < 0, 'Chloé : déjà invitée');
    });

    it('présenté par : la vue d\'ensemble nomme les présentateurs de chaque point', async function () {
      await setup();
      const rows = qa('.in-tile .in-mrow').map(r => ({ title: r.querySelector('.in-mtitle').textContent, pres: r.querySelector('.in-mpres') ? r.querySelector('.in-mpres').textContent.trim() : '' }));
      assertEqual(rows.find(r => r.title.startsWith('Approbation')).pres, '');
      assertEqual(rows.find(r => r.title.startsWith('INNOVX')).pres, 'A. Martin');
      assertEqual(rows.find(r => r.title.startsWith('Notifications')).pres, 'A. Martin, B. Durand');
      assertIncludes(qa('.in-mpres').pop().title, 'Présenté par Alice Martin, Bob Durand');
    });

    it('couleurs : plus de couleur par heure ; validation et discussion sont mises en valeur, l\'information reste neutre (gris-bleu clair) (vue Timing par défaut)', async function () {
      await setup({ rows: d => { d.Instance_Points.push({ id: 5, Seance: 2, Ordre: 4, Titre: 'Point d\'information', Nature: 'Information', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }); } });
      step('odj');
      assertTrue(qa('.in-pt').every(r => !/in-b\d/.test(r.className)), 'aucune teinte d\'heure');
      assertEqual(L.timeBand, undefined, 'la règle de l\'heure n\'existe plus');
      assertTrue(point(1).classList.contains('in-t-validation') && point(3).classList.contains('in-t-validation'));
      assertTrue(point(2).classList.contains('in-t-discussion'));
      assertDeepEqual(qa('.in-pt').map(r => r.dataset.pt), ['1', '2', '3', '5'], 'ordre de passage');
      assertTrue(q('.in-toolbar .in-seg button.in-on').textContent.indexOf('Timing') >= 0, 'Timing est la vue par défaut');
      assertEqual(qa('.in-grph').length, 0, 'pas de titres de groupe en vue Timing');
      // couleurs réelles (CSS chargé) : le dernier point commence à 10:35, il garde la couleur de sa nature, pas celle de son heure
      await withLayout(async () => {
        await setup({ rows: d => { d.Instance_Points.push({ id: 5, Seance: 2, Ordre: 4, Titre: 'Point d\'information', Nature: 'Information', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }, { id: 6, Seance: 2, Ordre: 5, Titre: 'Autre discussion', Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }); } });
        step('odj');
        const tone = id => getComputedStyle(point(id)).getPropertyValue('--tone').trim();
        assertEqual(tone(1), tone(3), 'deux points pour validation : même couleur, à des heures différentes');
        assertTrue(tone(1) !== tone(6), 'validation et discussion se distinguent');
        assertEqual(tone(5), '#a9b4c7', 'l\'information : un gris-bleu neutre (retouche du 01/12/2026 : bandeau de gauche visible pour les trois natures, sans couleur de mise en valeur)');
        // ordre de priorité visuelle : validation > discussion > information (plus la couleur s'écarte du blanc, plus elle ressort)
        const rgb = c => (String(c).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const dist = c => 765 - rgb(c).reduce((a, b) => a + b, 0);
        const bar = id => dist(getComputedStyle(point(id)).borderLeftColor), bg = id => dist(getComputedStyle(point(id)).backgroundColor);
        assertTrue(bar(1) > bar(6) && bar(6) > bar(5), 'barre de gauche : validation (' + bar(1) + ') > discussion (' + bar(6) + ') > information (' + bar(5) + ') (le point 2 porte un conflit : bandeau orange)');
        assertTrue(bg(1) > bg(6) && bg(6) > bg(5), 'fond : validation (' + bg(1) + ') > discussion (' + bg(6) + ') > information (' + bg(5) + ')');
      });
    });

    it('délimitation des points (retouche du 01/12/2026) : bordure plus marquée, petite ombre, bandeau de gauche visible pour les trois natures, 7 px entre les cartes ; la hauteur d\'une ligne ne change pas', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { d.Instance_Points.push({ id: 5, Seance: 2, Ordre: 4, Titre: 'Point d\'information', Nature: 'Information', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }, { id: 6, Seance: 2, Ordre: 5, Titre: 'Autre discussion', Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }); } });
        step('odj');
        q('.in-pts').style.width = '1154px';
        await settleResize();
        const cs = id => getComputedStyle(point(id)), root0 = getComputedStyle(root());
        [1, 6, 5].forEach(id => {
          assertEqual(cs(id).borderTopColor, 'rgb(201, 208, 219)', 'bordure : la couleur « border2 » (plus marquée que la bordure claire d\'avant), point ' + id);
          assertTrue(cs(id).boxShadow !== 'none' && /rgba?\(20, 28, 46/.test(cs(id).boxShadow), 'petite ombre sous la carte, point ' + id + ' : ' + cs(id).boxShadow);
          assertEqual(cs(id).borderLeftWidth, '4px', 'bandeau de gauche : même largeur qu\'avant (le titre ne se rétrécit pas)');
          assertTrue(cs(id).borderLeftColor !== cs(id).borderTopColor, 'bandeau de gauche visible, point ' + id);
        });
        const a = point(1).getBoundingClientRect(), b = point(2).getBoundingClientRect();
        assertEqual(Math.round(b.top - a.bottom), 7, 'espace entre deux cartes');
        assertTrue(Math.round(point(5).getBoundingClientRect().height) <= 49, 'une ligne à un titre sur une seule ligne reste à 48 px (' + point(5).getBoundingClientRect().height + ')');
        void root0;
      });
    });

    it('vue « par type de décision » : tous les points, pour validation puis discussion puis information — un tri, pas un filtre', async function () {
      await setup({ rows: d => { d.Instance_Points.push({ id: 5, Seance: 2, Ordre: 4, Titre: 'Point d\'information', Nature: 'Information', Duree_min: 10, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }); } });
      step('odj');
      click('odj-vue', { v: 'type' });
      assertEqual(qa('.in-pt').length, 4, 'aucun point masqué');
      assertDeepEqual(qa('.in-pts > *').map(e => e.classList.contains('in-grph') ? 'G:' + e.childNodes[1].textContent + ':' + e.querySelector('.in-tag-soft').textContent : e.dataset.pt),
        ['G:Pour validation:2', '1', '3', 'G:Pour discussion:1', '2', 'G:Pour information:1', '5'], 'validation (1, 3), discussion (2), information (5), ordre de passage conservé dans chaque groupe');
      assertEqual(point(1).classList.contains('in-t-validation'), true);
      assertEqual(point(2).classList.contains('in-t-discussion'), true);
      assertEqual(point(5).classList.contains('in-t-information'), true);
      assertTrue(qa('.in-pt').every(r => !/in-b\d/.test(r.className)), 'aucune teinte d\'heure');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '10:10–10:35', 'les horaires restent ceux de l\'ordre de passage');
      assertEqual(text('.in-toolbar .in-total'), '4 points · 1 h 15 · fin 10:45');
      assertTrue(q('.in-toolbar .in-seg button.in-on').textContent.indexOf('Par type') >= 0);
      await waitFor(() => (lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_odj_vue === 'type', 'vue retenue pour l\'utilisateur');
    });

    it('vue par type : l\'ordre de passage ne se change pas (déplacement verrouillé, rien n\'est écrit), la vue Timing le redonne', async function () {
      await setup();
      step('odj');
      click('odj-vue', { v: 'type' });
      assertTrue(qa('.in-pt [data-act="pt-up"], .in-pt [data-act="pt-down"]').every(b => b.disabled), 'flèches désactivées');
      assertEqual(qa('.in-pt .in-gripbtn[draggable="true"]').length, 0, 'plus de glisser-déposer');
      assertEqual(qa('.in-pt .in-gripbtn.in-locked').length, 3);
      const before = calls('UpdateRecord', 'Instance_Points').length;
      fireMouse(q('[data-act="pt-up"][data-id="3"]'), 'click');
      await new Promise(r => setTimeout(r, 50));
      assertEqual(calls('UpdateRecord', 'Instance_Points').length, before, 'aucun changement d\'ordre');
      click('odj-vue', { v: 'timing' });
      assertEqual(qa('.in-pt .in-gripbtn[draggable="true"]').length, 3, 'glisser-déposer de retour');
      assertTrue(q('[data-act="pt-up"][data-id="1"]').disabled && !q('[data-act="pt-up"][data-id="3"]').disabled, 'flèches de nouveau actives, sauf en haut de liste');
      click('pt-up', { id: 3 });
      await waitFor(() => calls('UpdateRecord', 'Instance_Points').length > before, 'ordre de passage modifié en vue Timing');
    });

    it('la vue de l\'ordre du jour est retenue par utilisateur (Preferences_Widget.Inst_odj_vue) ; une valeur inconnue retombe sur Timing', async function () {
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_odj_vue: 'type' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      step('odj');
      assertTrue(qa('.in-grph').length > 0, 'vue Par type restaurée');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_odj_vue: 'n\'importe quoi' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      step('odj');
      assertEqual(qa('.in-grph').length, 0, 'valeur inconnue : vue Timing');
    });

    it('titres lisibles en entier : zone de texte qui prend la hauteur du titre, jamais coupé', async function () {
      const long = 'Revue détaillée du jalon INNOVX : budget, calendrier, risques, dépendances avec les autres projets du programme et décision attendue sur la trajectoire de déploiement pour la rentrée prochaine';
      await withLayout(async () => {
        await setup({ rows: d => { d.Instance_Points[1].Titre = long; } });
        step('odj');
        q('.in-pts').style.width = '900px';
        await settleResize();
        const title = id => q('.in-pt[data-pt="' + id + '"] .in-ptitle');
        assertEqual(title(2).tagName, 'TEXTAREA', 'le titre n\'est plus un champ d\'une seule ligne');
        assertEqual(title(2).value, long, 'le titre complet est dans la zone');
        assertTrue(title(2).offsetHeight >= title(2).scrollHeight, 'rien n\'est coupé (hauteur ≥ contenu) : ' + title(2).offsetHeight + ' / ' + title(2).scrollHeight);
        assertTrue(title(2).offsetHeight > title(1).offsetHeight + 10, 'le long titre est sur plusieurs lignes, le court reste compact');
        title(1).value = long + ' ' + long + ' ' + long;
        fire(title(1), 'input');
        assertTrue(title(1).offsetHeight >= title(1).scrollHeight && title(1).offsetHeight > title(2).offsetHeight, 'la zone grandit pendant la saisie');
        q('.in-pts').style.width = '520px';
        await settleResize();
        assertTrue(title(2).offsetHeight >= title(2).scrollHeight, 'toujours rien de coupé quand la ligne rétrécit');
      });
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      q('.in-pt[data-pt="1"] .in-ptitle').focus();
      q('.in-pt[data-pt="1"] .in-ptitle').dispatchEvent(enter);
      assertTrue(enter.defaultPrevented, 'Entrée valide au lieu d\'insérer un retour à la ligne');
      change('pt-titre', { id: 1 }, 'Nouveau titre');
      assertEqual((await waitCall('UpdateRecord', 'Instance_Points', 1)).Titre, 'Nouveau titre');
    });

    it('les noms de personnes passent en initiales quand la ligne est étroite, et le nom complet reste dans l\'infobulle', async function () {
      assertEqual(L.initials('Alice Martin'), 'AM');
      assertEqual(L.initials('Chloé Petit'), 'CP');
      assertEqual(L.initials('éric de la Fontaine'), 'ÉF');
      assertEqual(L.initials('Madonna'), 'M');
      assertEqual(L.initials(''), '');
      await withLayout(async () => {
        await setup();
        step('odj');
        const tag = q('.in-pt[data-pt="3"] .in-tag.in-pres');
        assertEqual(tag.querySelector('.in-nm').textContent, 'A. Martin');
        assertEqual(tag.querySelector('.in-ini').textContent, 'AM');
        assertIncludes(tag.title, 'Alice Martin');
        const shown = el => getComputedStyle(el).display !== 'none';
        q('.in-pts').style.width = '1700px';
        await waitFor(() => shown(tag.querySelector('.in-nm')) && !shown(tag.querySelector('.in-ini')), 'ligne large : noms complets');
        q('.in-pts').style.width = '1200px';
        await waitFor(() => !shown(tag.querySelector('.in-nm')) && shown(tag.querySelector('.in-ini')), 'ligne étroite : initiales');
      });
    });

    it('un point reste TOUJOURS sur une seule ligne (jamais de repli sous le titre), et la corbeille garde une marge à droite', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        // 1232 px = la liste dans le conteneur de l'appli (1280 px moins ses marges) ; 1700 px = plein cadre ou grand écran.
        for (const w of [1700, 1232, 1154, 1100, 1000, 800]) {
          q('.in-pts').style.width = w + 'px';
          await new Promise(r => setTimeout(r, 30));
          qa('.in-pt').forEach(row => {
            const box = row.getBoundingClientRect();
            // La pastille « Mettre en option » flotte sur la bordure haute de la carte (position absolue, 0 px de mise en page) : elle n'est pas un élément de la ligne.
            const kids = Array.from(row.children).filter(c => getComputedStyle(c).position !== 'absolute').map(c => c.getBoundingClientRect());
            const centers = kids.map(k => k.top + k.height / 2);
            assertTrue(Math.max.apply(null, centers) - Math.min.apply(null, centers) <= 4, 'tous les éléments du point sur la même ligne à ' + w + ' px (écart ' + Math.round(Math.max.apply(null, centers) - Math.min.apply(null, centers)) + ' px)');
            // Sous ~1100 px, une ligne très chargée peut faire passer ses ÉTIQUETTES à la ligne dans leur zone ; jamais la ligne du point.
            if (w >= 1100) assertTrue(box.height < 70, 'ligne de hauteur normale à ' + w + ' px (' + Math.round(box.height) + ' px)');
            if (w >= 1000) {
              const trash = row.querySelector('.in-ptrash').getBoundingClientRect();
              assertTrue(box.right - trash.right >= 12, 'corbeille décollée de la bordure à ' + w + ' px (' + Math.round(box.right - trash.right) + ' px)');
              assertTrue(trash.left >= box.left, 'corbeille dans la ligne à ' + w + ' px');
              Array.from(row.children).forEach(child => assertTrue(child.getBoundingClientRect().right <= box.right + 1, 'aucun élément ne déborde à ' + w + ' px : ' + child.className));
            }
          });
        }
        q('.in-pts').style.width = '1232px';
        await new Promise(r => setTimeout(r, 30));
        const title = point(2).querySelector('.in-ptitle').getBoundingClientRect();
        assertTrue(title.width >= 240, 'le titre garde de la place à 1232 px (' + Math.round(title.width) + ' px)');
      });
    });

    it('le titre prend tout l\'espace laissé par les projets et les personnes : la colonne de droite s\'adapte à la ligne la plus chargée, sans bouger tant qu\'on reste dans sa réserve', async function () {
      await withLayout(async () => {
        // Chloé et Dana font partie des invités permanents : les choisir comme présentateurs n'ajoute pas d'invité (seule la colonne des présentateurs grossit).
        await setup({ rows: d => { d.Instance_Points.forEach(p => { p.Projets = ['L']; p.Invites = ['L']; p.Presentateurs = ['L', 1]; }); d.Instances[0].Invites_permanents = ['L', 1, 2, 3, 4]; } });
        step('odj');
        const setW = async w => { q('.in-pts').style.width = w + 'px'; await settleResize(); };
        await setW(1154); // la liste dans le conteneur de l'appli
        const rowW = point(1).getBoundingClientRect().width;
        const title = id => point(id).querySelector('.in-ptitle').getBoundingClientRect();
        const groups = id => { const r = point(id).querySelector('.in-pgroups').getBoundingClientRect(); return { left: r.left - point(id).getBoundingClientRect().left, width: r.width }; }; // relatif à la ligne : la page peut défiler
        assertTrue(title(1).width >= 0.35 * rowW, 'le titre occupe l\'espace libre : ' + Math.round(title(1).width) + ' px sur ' + Math.round(rowW) + ' px');
        assertTrue(groups(1).width < 0.3 * rowW, 'la colonne de droite ne garde pas de place inutile (' + Math.round(groups(1).width) + ' px)');
        const w0 = Math.round(title(1).width), g0 = Math.round(groups(1).left);
        // Un invité de plus tient dans la réserve : ni le titre ni la colonne ne bougent.
        click('menu', { v: 'inv:1' });
        click('pt-inv', { id: 1, v: 2 });
        await waitFor(() => point(1).querySelectorAll('.in-g-inv .in-tag').length === 1, 'invité affiché');
        click('menu-close');
        await setW(1154);
        assertEqual(Math.round(title(1).width), w0, 'le titre n\'a pas bougé');
        assertEqual(Math.round(groups(1).left), g0, 'la colonne de droite n\'a pas bougé (pas de décrochage vers la gauche)');
        // Beaucoup de monde sur un point : la colonne s'élargit pour TOUTES les lignes (colonnes alignées), le titre cède la place,
        // et chaque ligne reste sur une seule ligne.
        click('menu', { v: 'pres:1' });
        [2, 3, 4].forEach(v => click('pt-pres', { id: 1, v }));
        await waitFor(() => point(1).querySelectorAll('.in-g-pres .in-tag').length === 4, 'quatre présentateurs affichés');
        click('menu-close');
        await setW(1154);
        assertTrue(title(1).width < w0, 'le titre cède la place à la colonne de droite');
        [2, 3].forEach(id => {
          assertEqual(Math.round(title(id).width), Math.round(title(1).width), 'titre de la ligne ' + id + ' aligné sur la ligne 1');
          assertEqual(Math.round(groups(id).left), Math.round(groups(1).left), 'colonne de droite de la ligne ' + id + ' alignée sur la ligne 1');
        });
        qa('.in-pt').forEach(row => assertTrue(row.getBoundingClientRect().height < 70, 'ligne unique malgré la colonne élargie (' + Math.round(row.getBoundingClientRect().height) + ' px)'));
      });
    });

    it('recherche d\'une personne : sans casse ni accents ni ponctuation, mots dans n\'importe quel ordre, aussi par prénom, nom, e-mail ou poste (des gens de l\'Annuaire n\'étaient pas trouvés)', async function () {
      assertEqual(L.normName('André LÉGER'), 'andre leger');
      assertTrue(L.matchesSearch('andre leger', 'leger andre'), 'ordre libre');
      assertTrue(L.matchesSearch('andre leger', ''), 'recherche vide : tout');
      assertFalse(L.matchesSearch('andre leger', 'andre dupont'), 'chaque mot doit être trouvé');
      await setup({ people: [
        { id: 5, NOM: 'LÉGER', Prenom: 'André', nom_et_Prenom: 'LÉGER André', Email: '', Poste2: 0 },
        { id: 6, NOM: 'DUPONT-MARTIN', Prenom: 'Jean-Pierre', nom_et_Prenom: 'DUPONT-MARTIN Jean-Pierre', Email: 'jp.dm@example.org', Poste2: 0 }
      ] });
      step('invites');
      click('menu', { v: 'addGuest' });
      const input = q('.in-menu input[data-filter]');
      const shown = () => qa('.in-menu .in-mi[data-ft]').filter(b => b.style.display !== 'none').map(b => b.querySelector('.in-mi-main span').textContent);
      const search = value => { input.value = value; fire(input, 'input'); return shown(); };
      assertDeepEqual(shown().sort(), ['DUPONT-MARTIN Jean-Pierre', 'Dana Roy', 'LÉGER André'].sort(), 'les trois personnes non invitées sont proposées');
      assertDeepEqual(search('andre'), ['LÉGER André'], 'sans accent');
      assertDeepEqual(search('ANDRÉ'), ['LÉGER André'], 'avec accent et majuscules');
      assertDeepEqual(search('andre leger'), ['LÉGER André'], 'prénom puis nom, alors que la fiche s\'écrit nom puis prénom');
      assertDeepEqual(search('leger'), ['LÉGER André']);
      assertDeepEqual(search('jean dupont'), ['DUPONT-MARTIN Jean-Pierre'], 'tiret, ordre inversé, nom partiel');
      assertDeepEqual(search('jean-pierre'), ['DUPONT-MARTIN Jean-Pierre'], 'avec le tiret');
      assertDeepEqual(search('jp.dm@example'), ['DUPONT-MARTIN Jean-Pierre'], 'par e-mail');
      assertDeepEqual(search('  roy   dana '), ['Dana Roy'], 'espaces en trop');
      assertDeepEqual(search('zzz'), [], 'aucun résultat');
      assertEqual(search('').length, 3, 'recherche vidée : tout le monde revient');
      // Entrée choisit le premier résultat de la recherche tolérante
      search('andre');
      fireKey(input, 'Enter');
      const added = await waitCall('AddRecord', 'Instance_Invites');
      assertEqual(added.Personne, 5);
    });

    it('menu « Salle » (15/12/2026) : au-delà de sept lieux, un champ de recherche filtre la liste (nom et capacité) ; Entrée choisit ; en dessous, pas de champ', async function () {
      await setup();
      click('menu', { v: 'salle' });
      assertTrue(!q('.in-menu input[data-filter]'), 'deux lieux : pas de champ de recherche');
      click('menu', { v: 'salle' });
      await setup({ rows: d => { ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet'].forEach((name, k) => d.Lieux.push({ id: k + 3, Nom: 'Amphi ' + name, Capacite: 10 * (k + 3) })); } });
      click('menu', { v: 'salle' });
      const input = q('.in-menu input[data-filter]');
      assertTrue(!!input, 'douze lieux : champ de recherche');
      assertEqual(input.getAttribute('aria-label'), 'Rechercher une salle…');
      const shown = () => qa('.in-menu .in-mi[data-ft]').filter(b => b.style.display !== 'none').map(b => b.querySelector('span').textContent);
      assertEqual(shown().length, 12, 'tous les lieux sans recherche');
      input.value = 'AMPHI hotel'; fire(input, 'input');
      assertDeepEqual(shown(), ['Amphi Hotel'], 'tous les mots, sans casse');
      input.value = '120 places'; fire(input, 'input');
      assertDeepEqual(shown(), ['Amphi Juliet'], 'par capacité');
      input.value = 'amphi golf'; fire(input, 'input');
      fireKey(input, 'Enter');
      assertEqual((await waitCall('UpdateRecord', 'Suivi_Instance', 2)).Salle, 9, 'Entrée choisit la première (Amphi Golf = id 9)');
    });

    it('protection contre la perte de saisie : tant qu\'on travaille dans GFS (focus dans l\'iframe, ou geste récent), recharger la page demande confirmation', async function () {
      await withLayout(async () => { // le conteneur doit être affiché pour que l'iframe puisse prendre le focus
      await setup();
      window.InstancesPage._setGfsTarget({ url: 'about:blank#gfs', origin: '*' });
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
      assertFalse(window.GristBridge.isEditing(), 'GFS ouvert mais pas touché : rien à perdre');
      assertFalse(unload(), 'aucune confirmation tant qu\'on n\'a rien tapé dans GFS');
      frame.focus();
      assertTrue(document.activeElement === frame, 'le focus est dans GFS');
      assertTrue(unload(), 'on tape dans GFS : le rechargement demande confirmation');
      // sorti de l\'iframe : la confirmation reste demandée 10 minutes après le dernier geste, puis cesse
      frame.blur();
      await new Promise(r => setTimeout(r, 30));
      window.GristBridge._touch(frame);
      assertTrue(unload(), 'geste récent dans GFS (enregistrement, focus) : confirmation demandée');
      const realNow = Date.now;
      Date.now = () => realNow() + 11 * 60 * 1000;
      try { assertFalse(unload(), 'plus de geste depuis 11 minutes : plus de confirmation'); } finally { Date.now = realNow; }
      // une iframe retirée de la page ne retient plus personne
      window.GristBridge._touch(frame);
      assertTrue(unload());
      window.InstancesPage._reset();
      assertFalse(unload(), 'GFS fermé : plus de confirmation');
      });
    });

    it('GFS qui écrit dans le document : seule une écriture de CR_PDF fait relire (la table Suivi_Instance seulement) ; une sauvegarde pendant la frappe ne relit rien', async function () {
      await setup();
      const api = window.grist.docApi, original = api.fetchTable, reads = [];
      api.fetchTable = function (name) { reads.push(name); return original.apply(api, arguments); };
      try {
        window.InstancesPage._onGfsWrite([['UpdateRecord', 'Suivi_Instance', 3, { Nom: 'CR en cours de saisie' }]]);
        window.InstancesPage._onGfsWrite([['UpdateRecord', 'GFS_Fichiers', 1, { Nom: 'autre table' }]]);
        window.InstancesPage._onGfsWrite([['BulkUpdateRecord', 'Suivi_Instance', [3], { Nom: ['texte'] }]]);
        await new Promise(r => setTimeout(r, 1600));
        assertDeepEqual(reads, [], 'aucune relecture : ni CR_PDF ni la table Suivi_Instance n\'ont changé pour la page');
        window.InstancesPage._onGfsWrite([['UpdateRecord', 'Suivi_Instance', 3, { CR_PDF: ['L', 78] }]]);
        await waitFor(() => reads.length > 0, 'relecture du PDF exporté');
        await new Promise(r => setTimeout(r, 300));
        assertDeepEqual(reads, ['Suivi_Instance'], 'une seule table relue, pas les dix de la page');
      } finally { api.fetchTable = original; }
    });

    it('menus de recherche (projets, présentateurs, invités) : flèches pour surligner, Entrée pour choisir, comme dans les autres listes', async function () {
      await setup();
      step('odj');
      const input = () => q('.in-menu input[data-filter]');
      const active = () => qa('.in-menu .in-mi.in-active').map(b => b.textContent.replace(/\s+/g, ' ').trim());
      // présentateurs : liste de personnes
      click('menu', { v: 'pres:1' });
      assertTrue(document.activeElement === input() || !!input(), 'le champ de recherche est là');
      assertDeepEqual(active(), [], 'rien de surligné à l\'ouverture');
      fireKey(input(), 'ArrowDown');
      assertEqual(active().length, 1);
      assertIncludes(active()[0], 'Alice Martin', 'la première ligne est surlignée');
      fireKey(input(), 'ArrowDown');
      assertIncludes(active()[0], 'Bob Durand');
      fireKey(input(), 'ArrowUp');
      fireKey(input(), 'ArrowUp');
      assertIncludes(active()[0], 'Créer une personne', 'la liste boucle : au-dessus de la première, la dernière — « + Créer une personne » (03/12/2026), atteignable au clavier');
      fireKey(input(), 'ArrowUp');
      assertIncludes(active()[0], 'Dana Roy', 'juste avant l\'entrée de création, la dernière personne');
      fireKey(input(), 'ArrowDown');
      assertIncludes(active()[0], 'Créer une personne');
      fireKey(input(), 'ArrowDown');
      assertIncludes(active()[0], 'Alice Martin', 'et inversement');
      fireKey(input(), 'ArrowDown');
      fireKey(input(), 'Enter');
      assertDeepEqual(lastPres(1), ['L', 2], 'Entrée choisit Bob Durand');
      // recherche : seul le résultat visible est parcouru, le premier est surligné d'office
      await waitFor(() => !!input(), 'menu toujours ouvert');
      input().value = 'chlo';
      fire(input(), 'input');
      assertIncludes(active()[0], 'Chloé Petit', 'le premier résultat est surligné dès la saisie');
      assertEqual(active().length, 1);
      fireKey(input(), 'ArrowDown');
      assertIncludes(active()[0], 'Créer une personne', 'un seul résultat : la ligne suivante est « + Créer une personne » (jamais masquée par la recherche)');
      fireKey(input(), 'ArrowDown');
      assertIncludes(active()[0], 'Chloé Petit', 'et on reboucle sur le résultat');
      fireKey(input(), 'Enter');
      assertDeepEqual(lastPres(1), ['L', 2, 3]);
      // Entrée sans ligne surlignée choisit le premier résultat d'une recherche, et ne fait rien sans recherche
      await waitFor(() => !!input(), 'menu toujours ouvert');
      const before = calls('UpdateRecord', 'Instance_Points').length;
      fireKey(input(), 'Enter');
      assertEqual(calls('UpdateRecord', 'Instance_Points').length, before, 'Entrée sans recherche ni surbrillance ne choisit rien');
      input().value = 'dana';
      fire(input(), 'input');
      qa('.in-menu .in-mi.in-active').forEach(b => b.classList.remove('in-active'));
      fireKey(input(), 'Enter');
      assertDeepEqual(lastPres(1), ['L', 2, 3, 4], 'premier résultat choisi');
      // Échap referme
      await waitFor(() => !!input(), 'menu toujours ouvert');
      fireKey(input(), 'Escape');
      assertEqual(qa('.in-menu').length, 0, 'Échap referme le menu');
      // projets
      click('menu', { v: 'proj:1' });
      fireKey(input(), 'ArrowDown');
      assertEqual(active().length, 1);
      fireKey(input(), 'Enter');
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 1).Projets.length, 2, 'un projet relié au clavier');
      // invités
      await waitFor(() => !!input(), 'menu projets toujours ouvert');
      fireKey(input(), 'Escape');
      click('menu', { v: 'inv:1' });
      fireKey(input(), 'ArrowDown');
      fireKey(input(), 'ArrowDown');
      fireKey(input(), 'Enter');
      await waitCall('UpdateRecord', 'Instance_Points', 1);
      assertTrue(lastFields('UpdateRecord', 'Instance_Points', 1).Invites.length >= 2, 'un invité ajouté au clavier');
    });

    it('invités du point : ajouter quelqu\'un ne décale que ce qui est à sa droite (titre, nature, durée, projets et présentateurs restent en place)', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        q('.in-pts').style.width = '1300px';
        await settleResize();
        // Positions mesurées depuis le bord gauche de la ligne (la page peut défiler à l'ouverture d'un menu).
        const left = sel => Math.round(point(1).querySelector(sel).getBoundingClientRect().left - point(1).getBoundingClientRect().left);
        const keys = ['.in-ptime', '.in-ptitle', '.in-seg-i', '.in-pdur', '.in-g-proj', '.in-g-pres', '.in-g-inv'];
        // Les lignes aux contenus différents ont les mêmes colonnes de gauche (titre, nature, durée).
        [1, 2, 3].forEach(id => {
          ['.in-ptitle', '.in-seg-i', '.in-pdur'].forEach(sel => {
            const rel = r => Math.round(r.querySelector(sel).getBoundingClientRect().left - r.getBoundingClientRect().left);
            assertEqual(rel(point(id)), rel(point(1)), sel + ' de la ligne ' + id + ' aligné sur la ligne 1');
          });
          assertEqual(Math.round(point(id).querySelector('.in-ptitle').getBoundingClientRect().width), Math.round(point(1).querySelector('.in-ptitle').getBoundingClientRect().width), 'la largeur du titre ne dépend pas du contenu de la ligne');
        });
        const before = {}; keys.forEach(k => { before[k] = left(k); });
        const docLeft = () => Math.round(point(1).querySelector('.in-g-doc').getBoundingClientRect().left - point(1).getBoundingClientRect().left);
        const dossierBefore = docLeft();
        click('menu', { v: 'inv:1' });
        click('pt-inv', { id: 1, v: 1 }); // Alice : première invitée de ce point
        await waitFor(() => point(1).querySelectorAll('.in-g-inv .in-tag').length === 1, 'invitée affichée');
        click('menu-close');
        q('.in-pts').style.width = '1300px'; // le rendu a recréé la liste : même largeur qu'avant
        await settleResize();
        keys.forEach(k => { assertEqual(left(k), before[k], k + ' n\'a pas bougé (pas de décrochage vers la gauche)'); });
        assertTrue(docLeft() >= dossierBefore, 'seul ce qui est à droite peut se décaler, et vers la droite');
      });
    });

    it('étape Invités : les états actifs sont pleins et vifs (Réponse : bleu viendra, gris excusé, orange à confirmer ; Appel : vert présent, rouge absent ; vert écrit/envoyé)', async function () {
      await withLayout(async () => {
        await setup();
        step('invites');
        const rgb = el => getComputedStyle(el).backgroundColor.match(/\d+/g).slice(0, 3).map(Number);
        const white = el => getComputedStyle(el).color === 'rgb(255, 255, 255)';
        const vivid = (el, name, test) => { const c = rgb(el); assertTrue(test(c[0], c[1], c[2]), name + ' : fond ' + c.join(','));  assertTrue(white(el), name + ' : icône blanche'); };
        const green = (r, g, b) => g > 140 && r < 60 && b < 110, red = (r, g, b) => r > 200 && g < 60 && b < 70, orange = (r, g, b) => r > 200 && g > 100 && g < 150 && b < 40;
        const blue = (r, g, b) => b > 200 && r < 80 && g > 80 && g < 140, slate = (r, g, b) => r < 100 && g < 100 && b < 120 && b - r < 30;
        const row = name => qa('.in-grow').filter(r => r.querySelector('.in-pname') && r.querySelector('.in-pname').textContent.indexOf(name) >= 0)[0];
        const rep = (name, cls) => row(name).querySelector('.in-seg-i[aria-label^="Réponse"] button.in-on.' + cls);
        // Alice : « viendra » ; Chloé : « à confirmer » (données du test)
        vivid(rep('Alice', 'in-ok'), 'viendra', blue);
        vivid(rep('Chloé', 'in-ask'), 'à confirmer', orange);
        // excusé : gris ardoise (la présence prévue n'a jamais le vert ni le rouge de l'appel)
        click('g-rep', { id: 3, v: 'excuse' });
        await waitFor(() => qa('.in-seg-i button.in-on.in-no').length > 0, 'réponse « excusé » affichée');
        vivid(q('.in-seg-i[aria-label^="Réponse"] button.in-on.in-no'), 'excusé', slate);
        // appel du jour : présence constatée, vert / rouge
        click('g-appel', { id: 1, v: 'present' });
        await waitFor(() => !!q('.in-seg-i[aria-label="Appel du jour"] button.in-on.in-ok'), 'appel « présent » affiché');
        vivid(q('.in-seg-i[aria-label="Appel du jour"] button.in-on.in-ok'), 'présent', green);
        click('g-appel', { id: 2, v: 'absent' });
        await waitFor(() => !!q('.in-seg-i[aria-label="Appel du jour"] button.in-on.in-no'), 'appel « absent » affiché');
        vivid(q('.in-seg-i[aria-label="Appel du jour"] button.in-on.in-no'), 'absent', red);
        // invitation écrite / horaire envoyé : pastille verte pleine
        const written = qa('.in-grow .in-ib.in-on').filter(b => b.closest('.in-dispo') === null);
        assertTrue(written.length > 0, 'au moins une invitation écrite ou un horaire envoyé dans les données du test');
        written.forEach(b => vivid(b, 'envoyé / écrit', green));
        // pas encore fait : bouton cerclé, sans fond plein
        const idle = qa('.in-grow .in-ib:not(.in-on):not(.in-warn):not(:disabled)').filter(b => b.closest('.in-dispo') === null)[0];
        assertTrue(!!idle && getComputedStyle(idle).boxShadow !== 'none', 'un bouton pas encore fait est cerclé');
      });
    });

    it('inviter sur un point : une personne déjà dans la liste est simplement reliée, une nouvelle est d\'abord ajoutée « sur un point »', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'inv:3' });
      click('pt-inv', { id: 3, v: 2 }); // Bob, déjà permanent
      assertEqual(calls('AddRecord', 'Instance_Invites').length, 0);
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Invites, ['L', 2]);
      click('pt-inv', { id: 3, v: 4 }); // Dana, nouvelle (le menu reste ouvert)
      const added = await waitCall('AddRecord', 'Instance_Invites');
      assertEqual(added.Origine, 'Ajouté sur un point');
      assertEqual(added.Personne, 4);
      assertEqual(added.Seance, 2);
      await waitFor(() => { const f = lastFields('UpdateRecord', 'Instance_Points', 3); return f && f.Invites.length === 3; }, 'lien vers la nouvelle invitée');
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Invites, ['L', 2, 5]);
    });

    it('retirer le dernier point d\'un invité « sur un point » jamais écrit le retire de la liste, mais pas s\'il a déjà reçu son horaire', async function () {
      await setup({ rows: d => { d.Instance_Invites[2].Passage_envoye_le = null; d.Instance_Invites[2].Passage_envoye_heure = ''; } });
      step('odj');
      click('pt-del', { id: 2 });
      assertDeepEqual(calls('RemoveRecord', 'Instance_Invites').map(c => c.id), [3]);
      window.__TEST_CALLS__.length = 0;
      await setup(); // Chloé a déjà reçu son horaire : elle reste dans la liste
      step('odj');
      click('pt-del', { id: 2 });
      assertEqual(calls('RemoveRecord', 'Instance_Invites').length, 0);
    });

    it('dossier du point : lien externe ou PDF GFS (fichiers supprimés écartés), retrait du lien', async function () {
      await setup();
      step('odj');
      assertIncludes(point(2).querySelector('.in-g-doc .in-addb').title, 'INNOVX - dossier', 'le dossier GFS lié est nommé (au survol : le bouton ne garde que l\'icône, pour que la ligne reste sur une seule ligne)');
      assertTrue(point(2).querySelector('.in-g-doc .in-addb').classList.contains('in-on'), 'icône teintée quand un dossier est lié');
      click('menu', { v: 'lien:3' });
      click('pt-link-type', { id: 3, v: 'gfs' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Lien_type, 'Fichier GFS');
      const files = qa('.in-menu .in-mi[data-ft]').map(b => b.textContent);
      assertDeepEqual(files, ['CR CTO n°13.pdf', 'INNOVX - dossier.pdf'].sort((a, b) => a.localeCompare(b, 'fr')));
      click('pt-link-file', { id: 3, v: 'GFS-CR' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Lien, 'GFS-CR');
      click('menu', { v: 'lien:3' });
      click('pt-link-type', { id: 3, v: 'externe' });
      change('pt-url', { id: 3 }, 'https://exemple.fr/dossier');
      // Le type « Lien externe » est posé au choix du type ; en saisissant l'adresse, seule l'adresse est écrite (22/12/2026, écrire seulement ce qui change).
      const typeWrites = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === 3 && 'Lien_type' in c.fields);
      assertEqual(typeWrites[typeWrites.length - 1].fields.Lien_type, 'Lien externe');
      assertFalse('Lien_type' in lastFields('UpdateRecord', 'Instance_Points', 3), 'l\'adresse saisie n\'écrit pas de nouveau le type, déjà posé');
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Lien, 'https://exemple.fr/dossier');
      await waitFor(() => q(bySel('pt-link-clear', { id: 3 })), 'menu rendu avec le lien');
      click('pt-link-clear', { id: 3 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Points', 3).Lien, '');
    });

    it('la recherche dans un menu masque les lignes sans re-rendre (le champ garde le focus)', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'proj:1' });
      const input = q('.in-menu [data-filter]');
      assertTrue(!!input);
      input.value = 'conventix';
      fire(input, 'input');
      const visible = qa('.in-menu .in-mi[data-ft]').filter(b => b.style.display !== 'none').map(b => b.textContent);
      assertEqual(visible.length, 1);
      assertIncludes(visible[0], 'CONVENTIX');
      assertTrue(input.isConnected, 'le champ n\'a pas été re-rendu');
    });

    it('un titre contenant du HTML n\'est jamais interprété', async function () {
      await setup({ rows: d => { d.Instance_Points[0].Titre = '<img src=x onerror="window.__pwned=1">'; } });
      step('odj');
      assertEqual(qa('.in-pt img').length, 0);
      assertEqual(window.__pwned, undefined);
      assertEqual(qa('.in-pt .in-ptitle')[0].value, '<img src=x onerror="window.__pwned=1">');
    });

    it('valider l\'étape écrit Instance_Validations (date du jour, étape), et la rouvrir supprime la ligne', async function () {
      await setup();
      step('odj');
      click('validate');
      const added = await waitCall('AddRecord', 'Instance_Validations');
      assertEqual(added.Seance, 2);
      assertEqual(added.Etape, 'Ordre du jour');
      assertEqual(added.Date, gd(TODAY));
      assertEqual(added.Par, 0);
      await waitFor(() => q('.in-chip.in-done'), 'puce validée');
      assertEqual(text('.in-chip.in-macro'), '1/7');
      assertIncludes(text('.in-panel .in-stt'), 'Validé le 09/11/2026');
      click('reopen');
      assertEqual(calls('RemoveRecord', 'Instance_Validations').length, 1);
      assertEqual(text('.in-chip.in-macro'), '0/7');
    });

    it('« Par » : la personne validant est retrouvée par son e-mail (Annuaire.Email)', async function () {
      await setup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Email_utilisateur: 'bob.durand@example.org' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      window.InstancesPage._setToday(TODAY);
      step('odj');
      click('validate');
      assertEqual((await waitCall('AddRecord', 'Instance_Validations')).Par, 2);
    });

    it('sans point, la validation reste bloquée (mode souple : l\'alerte, pas de verrou sur les autres étapes)', async function () {
      await setup({ rows: d => { d.Instance_Points = d.Instance_Points.filter(p => p.Seance !== 2); } });
      step('odj');
      assertTrue(q('[data-act="validate"]').disabled, 'au moins un point est exigé');
      step('invitation');
      assertFalse(q('[data-act="inv-today"]').disabled, 'l\'étape suivante reste accessible');
      assertIncludes(q('.in-panel .in-alert-pill').title, 'Étapes précédentes à valider');
    });
  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — étape Invités', function () {
    function row(name) { return qa('.in-grow:not(.in-head)').find(r => r.querySelector('.in-pname').textContent.includes(name)); }

    it('liste d\'abord les invités ajoutés sur un point, avec le rappel de leur sujet et le conflit de créneau', async function () {
      await setup();
      step('invites');
      const names = qa('.in-grow:not(.in-head) .in-pname').map(e => e.textContent.trim());
      assertDeepEqual(names, ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'invités spéciaux en tête');
      assertTrue(!!row('Chloé').querySelector('.in-pname svg'), 'étoile des invités spéciaux');
      assertIncludes(row('Chloé').querySelector('.in-sj').textContent, '09:40 · INNOVX — jalon');
      assertTrue(row('Chloé').classList.contains('in-flag'));
      assertTrue(row('Chloé').querySelector('.in-sj').classList.contains('in-warn'));
      assertFalse(row('Alice').classList.contains('in-flag'));
    });

    it('composition : les membres de l\'instance absents de la séance sont proposés, un bouton les ajoute comme invités de la liste permanente', async function () {
      await setup({ rows: d => { d.COMPOSITION_INSTANCES = COMPOSITION(); } });
      step('invites');
      const banner = q('.in-compo');
      assertTrue(!!banner, 'bandeau de rappel');
      assertIncludes(banner.textContent, '1 membre de la composition n\'est pas invité');
      assertIncludes(banner.textContent, 'D. Roy', 'Dana est la seule absente (Alice est déjà invitée)');
      click('g-compo-add');
      const added = await waitCall('AddRecord', 'Instance_Invites');
      assertEqual(added.Seance, 2);
      assertEqual(added.Personne, 4);
      assertEqual(added.Origine, 'Liste permanente');
      await waitFor(() => !q('.in-compo'), 'bandeau disparu une fois tout le monde invité');
      assertEqual(calls('AddRecord', 'Instance_Invites').length, 1, 'une seule personne ajoutée');
    });

    it('composition : pas de bandeau sans table de composition, ni quand tous les membres sont déjà invités', async function () {
      await setup();
      step('invites');
      assertFalse(!!q('.in-compo'), 'document sans table Composition instances');
      await setup({ rows: d => { d.COMPOSITION_INSTANCES = [{ id: 1, Instance: 1, Personne: 1 }, { id: 2, Instance: 1, Personne: 3 }]; } });
      step('invites');
      assertFalse(!!q('.in-compo'), 'Alice et Chloé sont déjà invitées à la séance');
    });

    it('invitation écrite : cliquer pose la date du jour, recliquer l\'efface', async function () {
      await setup();
      step('invites');
      click('g-ecrit', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Ecrit_le, gd(TODAY));
      assertTrue(row('Bob').querySelector('[data-act="g-ecrit"]').classList.contains('in-on'));
      click('g-ecrit', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Ecrit_le, null);
    });

    it('horaire de passage : à envoyer, envoyé, modifié depuis l\'envoi (orange) ; désactivé sans point', async function () {
      await setup();
      step('invites');
      assertTrue(row('Bob').querySelector('[data-act="g-hor"]').disabled, 'Bob n\'a aucun point : pas d\'horaire');
      assertTrue(row('Chloé').querySelector('[data-act="g-hor"]').classList.contains('in-on'), '09:40 déjà envoyé à Chloé');
      assertFalse(row('Alice').querySelector('[data-act="g-hor"]').classList.contains('in-on'));
      click('g-hor', { id: 1 });
      const fields = lastFields('UpdateRecord', 'Instance_Invites', 1);
      assertEqual(fields.Passage_envoye_le, gd(TODAY));
      assertEqual(fields.Passage_envoye_heure, '09:40');
      // L'horaire de Chloé bouge (le premier point dure 20 min) : le bouton passe en orange.
      step('odj');
      change('pt-duree', { id: 1 }, '20');
      await waitFor(() => text('.in-pt[data-pt="2"] .in-ptime').startsWith('09:50'), 'heures recalculées');
      step('invites');
      assertTrue(row('Chloé').querySelector('[data-act="g-hor"]').classList.contains('in-warn'), 'horaire modifié depuis l\'envoi');
      click('g-hor', { id: 3 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 3).Passage_envoye_heure, '09:50', 'le nouvel horaire est marqué envoyé');
      click('g-hor', { id: 3 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 3).Passage_envoye_heure, '', 'recliquer efface');
    });

    it('réponse à l\'invitation et appel du jour sont deux colonnes distinctes ; l\'appel se décoche en recliquant', async function () {
      await setup();
      step('invites');
      click('g-rep', { id: 2, v: 'viendra' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Reponse, 'Viendra');
      click('g-rep', { id: 2, v: 'excuse' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Reponse, 'Excusé(e)');
      click('g-appel', { id: 2, v: 'present' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Appel, 'Présent(e)');
      assertFalse('Reponse' in lastFields('UpdateRecord', 'Instance_Invites', 2), 'l\'appel n\'écrit pas la réponse');
      assertEqual(window.InstancesPage.state.model.seanceById[2].guests.find(g => g.id === 2).reponse, 'excuse', 'la réponse à l\'invitation reste « excusé(e) »');
      click('g-appel', { id: 2, v: 'present' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Appel, '');
    });

    it('créneau de présence : boutons « début » / « fin » en un clic, sélecteurs d\'heure à 15 minutes, effacement', async function () {
      await setup();
      step('invites');
      click('g-start', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Dispo_de, '09:30');
      click('g-end', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Dispo_a, '12:30');
      click('menu', { v: 't:2:de' });
      const options = qa('.in-menu.in-tgrid .in-mi').map(b => b.textContent);
      assertEqual(options[0], '09:30');
      assertEqual(options[1], '09:45');
      assertEqual(options[options.length - 2], '12:30', 'jusqu\'à l\'heure de fin de la séance');
      click('time-pick', { s: 'g-de', id: 2, v: '10:00' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Dispo_de, '10:00');
      click('menu', { v: 't:2:de' });
      click('time-clear', { s: 'g-de', id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Dispo_de, '');
    });

    it('excusée : tous ses points passent en conflit ; le commentaire libre s\'enregistre', async function () {
      await setup();
      step('invites');
      click('g-rep', { id: 1, v: 'excuse' });
      step('odj');
      assertIncludes(point(2).querySelector('.in-ptime span').title, 'Alice Martin : excusé(e)');
      step('invites');
      change('g-comm', { id: 2 }, 'En déplacement');
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Commentaire, 'En déplacement');
    });

    it('étape Invités : chaque invité tient TOUJOURS sur une seule ligne, de la grande largeur au petit écran (nom + poste côte à côte, sujets en rang, heures vides sans gonfler la ligne)', async function () {
      await withLayout(async () => {
        const sujet = (id, ordre, titre) => ({ id, Seance: 2, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L', 1], Presentateurs: ['L'], Lien_type: '', Lien: '' });
        await setup({ rows: d => {
          d.Instance_Points.push(sujet(5, 4, 'Un sujet au titre vraiment très long pour la place disponible dans la colonne'), sujet(6, 5, 'Deuxième sujet long lui aussi'), sujet(7, 6, 'Troisième'));
        } });
        step('invites');
        for (const w of [1500, 1150, 1000, 940, 900, 860]) {
          q('.in-gwrap').style.width = w + 'px';
          await new Promise(r => setTimeout(r, 40));
          qa('.in-grow').forEach(row => {
            const box = row.getBoundingClientRect(), name = (row.querySelector('.in-pname') || row).textContent.trim() || 'en-tête';
            assertTrue(box.height < 52, 'ligne « ' + name + ' » sur une seule ligne à ' + w + ' px (' + Math.round(box.height) + ' px)');
            const kids = Array.from(row.children).map(c => c.getBoundingClientRect());
            const centers = kids.map(k => k.top + k.height / 2);
            assertTrue(Math.max.apply(null, centers) - Math.min.apply(null, centers) <= 6, 'tous les éléments de « ' + name + ' » à la même hauteur à ' + w + ' px');
            assertTrue(row.scrollWidth <= row.clientWidth + 1, 'rien ne déborde à ' + w + ' px (' + row.scrollWidth + ' > ' + row.clientWidth + ')');
          });
        }
        const alice = row('Alice');
        assertIncludes(alice.querySelector('.in-pcell').title, 'Alice Martin — ', 'nom et poste complets au survol');
        assertIncludes(alice.querySelector('.in-sjrow').title, 'Un sujet au titre vraiment très long', 'tous les sujets au survol');
        assertEqual(alice.querySelectorAll('.in-sj').length, 4, 'les quatre sujets sont là, en rang');
        // sous ~830 px, la ligne garde sa largeur minimale (la page défile) plutôt que de se replier
        q('.in-gwrap').style.width = '700px';
        await new Promise(r => setTimeout(r, 40));
        assertTrue(alice.getBoundingClientRect().height < 52, 'toujours une seule ligne à 700 px');
      });
    });

    it('étape Invités : tri par clic sur les en-têtes Personne / Réponse / Appel du jour (croissant, décroissant, ordre d\'origine), retenu par utilisateur', async function () {
      // logique pure : présents d'abord en croissant, nom de A à Z à égalité
      const names = { 1: 'Alice', 2: 'Bob', 3: 'Chloé', 4: 'Dana' };
      const guests = [
        { id: 1, personneId: 3, origine: 'permanent', reponse: 'attente', appel: '' }, { id: 2, personneId: 1, origine: 'permanent', reponse: 'excuse', appel: 'absent' },
        { id: 3, personneId: 2, origine: 'permanent', reponse: 'viendra', appel: 'present' }, { id: 4, personneId: 4, origine: 'point', reponse: 'viendra', appel: '' }
      ];
      const nameOf = g => names[g.personneId], order = tri => L.sortGuests(guests, tri, nameOf).map(g => nameOf(g));
      assertDeepEqual(order(''), ['Dana', 'Alice', 'Bob', 'Chloé'], 'par défaut : spécifiques d\'abord, puis dans chaque liste les excusés (Alice), ceux qui viennent (Bob), les à confirmer (Chloé)');
      assertDeepEqual(order('reponse:asc'), ['Dana', 'Bob', 'Chloé', 'Alice'], 'dans chaque liste : viendra, puis à confirmer, puis excusé ; A→Z à égalité');
      assertDeepEqual(order('reponse:desc'), ['Dana', 'Alice', 'Chloé', 'Bob'], 'excusé d\'abord');
      assertDeepEqual(order('appel:asc'), ['Dana', 'Bob', 'Chloé', 'Alice'], 'présent, pas encore appelé, absent (dans chaque liste)');
      assertDeepEqual(order('appel:desc'), ['Dana', 'Alice', 'Chloé', 'Bob']);
      assertDeepEqual(order('nom:asc'), ['Dana', 'Alice', 'Bob', 'Chloé']);
      assertDeepEqual(order('nom:desc'), ['Dana', 'Chloé', 'Bob', 'Alice']);
      assertDeepEqual(order('n\'importe quoi'), order(''), 'valeur inconnue : ordre par défaut');
      assertEqual(L.nextGuestTri('', 'appel'), 'appel:asc');
      assertEqual(L.nextGuestTri('appel:asc', 'appel'), 'appel:desc');
      assertEqual(L.nextGuestTri('appel:desc', 'appel'), '');
      assertEqual(L.nextGuestTri('appel:desc', 'nom'), 'nom:asc', 'un autre en-tête repart en croissant');
      // page
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      step('invites');
      const shown = () => qa('.in-grow:not(.in-head) .in-pn').map(n => n.textContent.trim());
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'ordre par défaut (Chloé, spécifique, d\'abord ; puis Alice qui viendra, Bob à confirmer)');
      click('g-appel', { id: 2, v: 'present' }); // Bob est présent
      await waitFor(() => !!row('Bob').querySelector('.in-on.in-ok[aria-label="Présent(e)"]'), 'Bob présent');
      click('g-sort', { v: 'appel' });
      assertDeepEqual(shown(), ['Chloé Petit', 'Bob Durand', 'Alice Martin'], 'les présents d\'abord, dans chaque liste (la liste des spécifiques reste en tête)');
      assertTrue(q('.in-hsort.in-on[data-v="appel"]') !== null, 'l\'en-tête trié est mis en évidence');
      await waitFor(() => (lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_tri_invites === 'appel:asc', 'tri retenu pour l\'utilisateur');
      click('g-sort', { v: 'appel' });
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'les absents / non appelés d\'abord');
      click('g-sort', { v: 'appel' });
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'retour à l\'ordre par défaut');
      click('g-sort', { v: 'reponse' });
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'Alice viendra avant Bob (à confirmer) ; Chloé reste dans sa liste');
      // restauré à la réouverture ; valeur inconnue = ordre d'origine
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_tri_invites: 'reponse:asc' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      step('invites');
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'tri restauré');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_tri_invites: 'n\'importe quoi' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      step('invites');
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'valeur inconnue : ordre par défaut');
    });

    it('ajouter une personne (invitée « sur un point ») et la retirer ; un invité repris de la liste permanente se retire aussi, de cette séance seulement', async function () {
      await setup();
      step('invites');
      assertTrue(!!row('Alice').querySelector('[data-act="g-del"]'), 'corbeille aussi pour un invité de la liste permanente (repris par erreur de la composition, par exemple)');
      assertIncludes(row('Alice').querySelector('[data-act="g-del"]').title, 'cette séance');
      click('menu', { v: 'addGuest' });
      assertEqual(qa('.in-menu .in-mi[data-ft]').length, 1, 'seule Dana n\'est pas encore invitée');
      click('g-add', { v: 4 });
      const added = await waitCall('AddRecord', 'Instance_Invites');
      assertEqual(added.Origine, 'Ajouté sur un point');
      await waitFor(() => !!row('Dana'), 'Dana affichée');
      click('g-del', { id: 3 });
      assertEqual(calls('RemoveRecord', 'Instance_Invites')[0].id, 3);
      assertDeepEqual(lastFields('UpdateRecord', 'Instance_Points', 2).Invites, ['L', 1], 'Chloé est retirée du point');
      // un invité de la liste permanente : retiré de la séance, la liste permanente de l'instance n'est pas modifiée
      const before = calls('RemoveRecord', 'Instance_Invites').length;
      click('g-del', { id: 1 });
      assertEqual(calls('RemoveRecord', 'Instance_Invites').length, before + 1);
      assertEqual(calls('RemoveRecord', 'Instance_Invites')[before].id, 1);
      assertEqual(calls('UpdateRecord', 'Instances').length, 0, 'la liste permanente de l\'instance (Invites_permanents) n\'est pas touchée');
    });

    // Colonne « Réponse » (Antoine, 17/11/2026) : sans objet une fois l'appel fait.
    const repGroup = name => row(name).querySelector('.in-seg-i[aria-label="Réponse à l\'invitation"]');
    const callAll = async ids => {
      ids.forEach(id => click('g-appel', { id, v: 'present' }));
      await waitFor(() => calls('UpdateRecord', 'Instance_Invites').filter(c => 'Appel' in c.fields).length >= ids.length, 'appels écrits');
    };

    it('réponse à l\'invitation : logique — masquée pour la personne appelée, et pour tous quand l\'appel est fait pour tout le monde (l\'œil la remet)', function () {
      const g = (reponse, appel) => ({ reponse, appel });
      assertTrue(L.hasAnswered(g('viendra', '')) && L.hasAnswered(g('excuse', '')), 'répondu à l\'invitation');
      assertFalse(L.hasAnswered(g('attente', '')));
      assertTrue(L.hasAnswered(g('attente', 'present')) && L.hasAnswered(g('attente', 'absent')), 'l\'appel fait connaître la présence');
      const none = L.repVisibility([g('viendra', ''), g('attente', '')], false);
      assertTrue(none.column && none.cell(g('viendra', '')), 'aucun appel : tout est affiché');
      const some = L.repVisibility([g('viendra', 'present'), g('attente', '')], false);
      assertTrue(some.column, 'la colonne reste tant qu\'une personne n\'est pas appelée');
      assertFalse(some.cell(g('viendra', 'present')), 'mais pas pour la personne appelée');
      assertTrue(some.cell(g('attente', '')));
      const all = L.repVisibility([g('viendra', 'present'), g('attente', 'absent')], false);
      assertFalse(all.column, 'tout le monde est appelé : la colonne disparaît');
      assertTrue(L.repVisibility([g('viendra', 'present')], true).column, 'forcée par l\'œil');
      assertTrue(L.repVisibility([g('viendra', 'present')], true).cell(g('viendra', 'present')));
      assertTrue(L.repVisibility([], false).column, 'sans invité : colonne affichée');
    });

    it('réponse à l\'invitation : sans appel, tout est visible ; l\'appel d\'une personne efface SA réponse seulement (lisible au survol de l\'appel)', async function () {
      await setup();
      step('invites');
      assertEqual(qa('.in-grow:not(.in-head) .in-seg-i[aria-label="Réponse à l\'invitation"]').length, 3, 'une réponse par invité');
      assertTrue(qa('.in-grow.in-head .in-hsort').some(b => b.textContent.trim() === 'Réponse'), 'en-tête « Réponse »');
      assertEqual(qa('.in-hrep').length, 0, 'pas d\'œil tant qu\'aucun appel n\'est fait (rien n\'est masqué)');
      click('g-appel', { id: 2, v: 'present' }); // Bob (à confirmer) est appelé
      await waitFor(() => !repGroup('Bob'), 'réponse de Bob masquée');
      assertTrue(!!repGroup('Alice') && !!repGroup('Chloé'), 'les autres gardent leur réponse');
      assertTrue(qa('.in-grow.in-head .in-hsort').some(b => b.textContent.trim() === 'Réponse'), 'la colonne reste tant que tout le monde n\'est pas appelé');
      assertEqual(row('Bob').children.length, qa('.in-grow.in-head > div').length, 'la grille reste alignée : une case vide à la place de la réponse');
      assertTrue(!!row('Bob').querySelector('.in-repgone'));
      assertIncludes(row('Bob').querySelector('.in-seg-i[aria-label="Appel du jour"] button').title, 'avait répondu : à confirmer', 'la réponse reste lisible au survol de l\'appel');
      assertEqual(row('Bob').querySelector('.in-seg-i[aria-label="Appel du jour"] button').getAttribute('aria-label'), 'Présent(e)', 'le nom accessible du bouton ne change pas');
      assertTrue(!!q('.in-hrep'), 'l\'œil apparaît : quelque chose est masqué');
      // effacer l'appel (re-clic) ramène la réponse
      click('g-appel', { id: 2, v: 'present' });
      await waitFor(() => !!repGroup('Bob'), 'réponse de Bob de retour');
      assertEqual(qa('.in-hrep').length, 0);
    });

    it('réponse à l\'invitation : quand l\'appel est fait pour tout le monde, la colonne disparaît ; l\'œil de « Appel du jour » la remet, puis la recache', async function () {
      await withLayout(async () => {
        await setup();
        step('invites');
        const cols = r => getComputedStyle(r).gridTemplateColumns.split(' ').length;
        q('.in-gwrap').style.width = '1232px';
        await settleResize();
        const before = cols(q('.in-grow.in-head'));
        await callAll([1, 2, 3]);
        await waitFor(() => !q('.in-grow:not(.in-head) .in-seg-i[aria-label="Réponse à l\'invitation"]'), 'toutes les réponses masquées');
        assertTrue(q('.in-gwrap').classList.contains('in-norep'), 'colonne retirée');
        assertFalse(qa('.in-grow.in-head .in-hsort').some(b => b.textContent.trim() === 'Réponse'), 'plus d\'en-tête « Réponse »');
        q('.in-gwrap').style.width = '1232px';
        await settleResize();
        assertEqual(cols(q('.in-grow.in-head')), before - 1, 'une colonne de moins dans la grille');
        assertEqual(cols(row('Alice')), before - 1);
        qa('.in-grow:not(.in-head)').forEach(r => assertEqual(r.children.length, before - 1, 'une case de moins par ligne'));
        assertTrue(q('.in-grow:not(.in-head)').getBoundingClientRect().height < 70, 'les lignes tiennent toujours sur une seule ligne');
        // l'œil de l'en-tête « Appel du jour » : réponses de retour pour tous, puis masquées de nouveau
        assertEqual(q('.in-hrep').getAttribute('aria-pressed'), 'false');
        click('rep-show');
        assertFalse(q('.in-gwrap').classList.contains('in-norep'), 'colonne affichée par l\'œil');
        assertEqual(qa('.in-grow:not(.in-head) .in-seg-i[aria-label="Réponse à l\'invitation"]').length, 3, 'les trois réponses sont de retour');
        assertTrue(qa('.in-grow.in-head .in-hsort').some(b => b.textContent.trim() === 'Réponse'));
        assertEqual(q('.in-hrep').getAttribute('aria-pressed'), 'true');
        click('rep-show');
        assertTrue(q('.in-gwrap').classList.contains('in-norep'), 'masquée de nouveau');
        // un seul appel effacé : la colonne revient d'elle-même (et l'œil n'est plus forcé)
        click('g-appel', { id: 1, v: 'present' });
        await waitFor(() => !q('.in-gwrap').classList.contains('in-norep'), 'colonne de retour');
        assertTrue(!!repGroup('Alice') && !repGroup('Bob'), 'Alice (appel effacé) retrouve sa réponse, Bob et Chloé restent appelés');
      });
    });

    it('réponse à l\'invitation : une fois l\'appel fait, la couleur de la ligne suit la présence constatée (présent vert, absent rouge) ; sans appel elle suit la réponse (bleu, gris)', async function () {
      await setup();
      step('invites');
      assertTrue(row('Alice').classList.contains('in-prev-ok'), 'Alice a répondu viendra : ligne de la présence prévue (bleu)');
      assertFalse(/in-(prev|reel)-/.test(row('Bob').className), 'Bob à confirmer : blanc');
      click('g-appel', { id: 1, v: 'absent' }); // Alice avait dit viendra, elle est absente
      click('g-appel', { id: 2, v: 'present' }); // Bob n'avait pas répondu, il est là
      await waitFor(() => row('Bob').classList.contains('in-reel-ok'), 'Bob présent : vert');
      assertTrue(row('Alice').classList.contains('in-reel-no'), 'Alice absente : rouge malgré sa réponse « viendra »');
      assertFalse(row('Alice').classList.contains('in-prev-ok'), 'une seule présence par ligne : la constatée remplace la prévue');
    });

    it('présence prévue (Réponse) et présence constatée (Appel) : deux familles de couleurs qui ne se mélangent jamais (Antoine, 14/12/2026)', function () {
      // règle pure : la ligne dit laquelle des deux présences elle montre
      const tone = (reponse, appel) => L.presenceTone({ reponse, appel });
      assertDeepEqual(tone('viendra', ''), { source: 'prevu', cls: 'prev-ok' });
      assertDeepEqual(tone('excuse', ''), { source: 'prevu', cls: 'prev-no' });
      assertDeepEqual(tone('attente', ''), { source: '', cls: '' });
      ['viendra', 'excuse', 'attente'].forEach(r => {
        assertDeepEqual(tone(r, 'present'), { source: 'reel', cls: 'reel-ok' }, 'appel présent (réponse ' + r + ')');
        assertDeepEqual(tone(r, 'absent'), { source: 'reel', cls: 'reel-no' }, 'appel absent (réponse ' + r + ')');
      });
    });

    it('présence prévue et présence constatée : jamais la même couleur (pastilles, lignes, en-têtes, résumé de la vue d\'ensemble)', async function () {
      await withLayout(async () => {
        await setup();
        step('invites');
        const rgb = css => (css.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; const h = mx === r ? ((g - b) / d) % 6 : (mx === g ? (b - r) / d + 2 : (r - g) / d + 4); return (h * 60 + 360) % 360; };
        const sat = ([r, g, b]) => { const mx = Math.max(r, g, b); return mx ? (mx - Math.min(r, g, b)) / mx : 0; };
        const isGreen = c => sat(c) > 0.05 && hue(c) >= 80 && hue(c) <= 170;
        const isRed = c => sat(c) > 0.05 && (hue(c) <= 15 || hue(c) >= 340);
        const isBlue = c => sat(c) > 0.05 && hue(c) >= 190 && hue(c) <= 260;
        const row = name => qa('.in-grow').filter(r => r.querySelector('.in-pname') && r.querySelector('.in-pname').textContent.indexOf(name) >= 0)[0];
        const bg = el => getComputedStyle(el).backgroundColor;
        const prevu = [], reel = [];
        // état 1 : réponses seules (Alice viendra, Bob à confirmer, Chloé excusée) : pastilles et lignes de la présence PRÉVUE
        click('g-rep', { id: 3, v: 'excuse' });
        await waitFor(() => !!q('.in-seg-i[aria-label^="Réponse"] button.in-on.in-no'), 'Chloé excusée');
        ['Alice', 'Bob', 'Chloé'].forEach(n => {
          prevu.push(['pastille ' + n, bg(row(n).querySelector('.in-seg-i[aria-label^="Réponse"] button.in-on'))]);
          prevu.push(['ligne ' + n, bg(row(n))]);
        });
        // état 2 : appels faits (Alice présente, Bob absent) : pastilles et lignes de la présence CONSTATÉE
        click('g-appel', { id: 1, v: 'present' });
        click('g-appel', { id: 2, v: 'absent' });
        await waitFor(() => !!q('.in-seg-i[aria-label="Appel du jour"] button.in-on.in-no') && row('Alice').classList.contains('in-reel-ok'), 'appels affichés');
        ['Alice', 'Bob'].forEach(n => {
          reel.push(['pastille ' + n, bg(row(n).querySelector('.in-seg-i[aria-label="Appel du jour"] button.in-on'))]);
          reel.push(['ligne ' + n, bg(row(n))]);
        });
        // la règle : aucune couleur de la Réponse n'est verte ou rouge ; aucune couleur de l'Appel n'est bleue ; aucune n'est commune
        prevu.forEach(([name, css]) => { const c = rgb(css); assertFalse(isGreen(c) || isRed(c), 'Réponse, ' + name + ' : ni vert ni rouge (couleurs de l\'appel) — ' + css); });
        reel.forEach(([name, css]) => { const c = rgb(css); assertTrue(isGreen(c) || isRed(c), 'Appel, ' + name + ' : vert ou rouge — ' + css); assertFalse(isBlue(c), 'Appel, ' + name + ' : jamais bleu — ' + css); });
        const reelSet = new Set(reel.map(x => x[1]));
        prevu.forEach(([name, css]) => assertFalse(reelSet.has(css), 'couleur commune aux deux présences : ' + name + ' ' + css));
        assertTrue(new Set(prevu.filter(x => /^pastille/.test(x[0])).map(x => x[1])).size === 3, 'viendra, à confirmer et excusé : trois couleurs différentes');
        // en-têtes : un filet de la couleur de la colonne, deux couleurs différentes, la colonne dit ce qu'elle montre
        click('rep-show'); // l'œil remet la colonne Réponse (des appels sont faits)
        await waitFor(() => qa('.in-grow.in-head .in-hsort').some(b => b.textContent.trim() === 'Réponse'), 'en-tête Réponse');
        const headBtn = label => qa('.in-grow.in-head .in-hsort').filter(b => b.textContent.trim() === label)[0];
        const rule = label => rgb(getComputedStyle(headBtn(label)).textDecorationColor);
        assertEqual(getComputedStyle(headBtn('Réponse')).textDecorationLine, 'underline', 'filet sous « Réponse »');
        assertEqual(getComputedStyle(headBtn('Appel du jour')).textDecorationLine, 'underline', 'filet sous « Appel du jour »');
        assertTrue(isBlue(rule('Réponse')), 'filet de « Réponse » : bleu');
        assertTrue(isGreen(rule('Appel du jour')), 'filet de « Appel du jour » : vert');
        assertIncludes(headBtn('Réponse').title, 'présence prévue');
        assertIncludes(headBtn('Appel du jour').title, 'présence constatée');
        // vue d'ensemble : la réponse affichée dans le résumé « Invités » est de la famille de la présence prévue
        step('macro');
        const gst = cls => q('.in-gst .' + cls);
        assertTrue(!!gst('in-ok') && !!gst('in-no'), 'icônes de réponse du résumé « Invités »');
        const col = el => rgb(getComputedStyle(el).color);
        assertFalse(isGreen(col(gst('in-ok'))) || isRed(col(gst('in-ok'))), 'réponse « viendra » du résumé : pas la couleur de l\'appel');
        assertFalse(isGreen(col(gst('in-no'))) || isRed(col(gst('in-no'))), 'réponse « excusé » du résumé : pas la couleur de l\'appel');
      });
    });

    it('réponse à l\'invitation : un tri par réponse ne s\'applique pas tant que la colonne est masquée ; il revient avec elle', async function () {
      await setup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_tri_invites: 'reponse:desc' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      step('invites');
      const shown = () => qa('.in-grow:not(.in-head) .in-pn').map(n => n.textContent.trim());
      const sorted = shown();
      await callAll([1, 2, 3]);
      await waitFor(() => q('.in-gwrap').classList.contains('in-norep'), 'colonne masquée');
      assertDeepEqual(shown(), ['Chloé Petit', 'Alice Martin', 'Bob Durand'], 'colonne invisible : ordre par défaut (spécifiques d\'abord, puis l\'ordre d\'origine)');
      click('rep-show');
      assertDeepEqual(shown(), sorted, 'colonne affichée : le tri par réponse enregistré s\'applique de nouveau');
    });

    it('réponse à l\'invitation : l\'appel vaut réponse pour l\'alerte « n\'ont pas encore répondu » et le jalon « Présence invités confirmée »', async function () {
      await setup();
      step('invites');
      assertTrue(qa('.in-alert-pill').some(p => /2 invités n'ont pas encore répondu/.test(p.title)), '2 invités sans réponse ni appel');
      click('g-appel', { id: 2, v: 'present' });
      click('g-appel', { id: 3, v: 'absent' });
      await waitFor(() => !qa('.in-alert-pill').some(p => /pas encore répondu/.test(p.title)), 'plus d\'alerte : tout le monde a répondu ou été appelé');
      step('macro');
      const ms = qa('.in-thread .in-ms').find(b => /Présence invités confirmée/.test(b.textContent));
      assertEqual(ms.querySelector('.in-msv').textContent.trim(), '3/3 confirmés');
      assertFalse(ms.textContent.includes('à confirmer'), 'plus personne à confirmer');
    });

  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — mails, compte rendu, notifications', function () {
    it('mail d\'invitation : la date d\'envoi vaut validation et marque les invités non écrits', async function () {
      window.InstancesPage._setReader(false); // le mail lu par Publipostage+ est testé à part (suite-instances-invitation.js)
      try {
        await setup();
        step('invitation');
        assertEqual(text('.in-rmail .in-rmodel'), 'Invitation CTO', 'modèle choisi dans le paramétrage');
      } finally { window.InstancesPage._setReader(true); }
      click('inv-today');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Mail_invitation_le, gd(TODAY));
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Ecrit_le, gd(TODAY));
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 3).Ecrit_le, gd(TODAY));
      assertEqual(calls('UpdateRecord', 'Instance_Invites').filter(c => c.id === 1).length, 0, 'Alice était déjà écrite');
      assertTrue(!!q('.in-chip.in-done'));
      assertIncludes(text('.in-panel .in-stt'), 'Envoyé le 09/11/2026');
      click('reopen');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Mail_invitation_le, null);
      change('inv-date', null, '2026-11-12');
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2).Mail_invitation_le === gd('2026-11-12'), 'date saisie');
    });

    it('compte rendu : V0, relecture à trois états (à relire / modifs demandées en bleu / validé), validé tout seul quand tous ont validé', async function () {
      await setup();
      step('cr');
      assertTrue(q('[data-act="validate"]').disabled);
      click('v0-toggle');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).CR_V0_le, gd(TODAY));
      assertTrue(q('.in-tchip').classList.contains('in-on'));
      click('rel-set', { id: 1, v: 'valide' });
      const first = await waitCall('AddRecord', 'Instance_Relectures');
      assertEqual(first.Statut, 'Validée');
      assertEqual(first.Personne, 1);
      click('rel-set', { id: 2, v: 'modifs' });
      await waitFor(() => calls('AddRecord', 'Instance_Relectures').length === 2, 'deuxième relecteur');
      assertEqual(calls('AddRecord', 'Instance_Relectures')[1].fields.Statut, 'Modifs demandées');
      await waitFor(() => qa('.in-rvw.in-modifs').length === 1, 'relecteur en bleu');
      assertEqual(qa('.in-rvw.in-valide').length, 1);
      assertTrue(q('[data-act="validate"]').disabled, 'des modifications sont demandées');
      assertIncludes(q('.in-panel .in-alert-pill').title, 'a demandé des modifications');
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 0, 'pas validé tant que tout le monde n\'a pas validé');
      click('rel-set', { id: 2, v: 'valide' });
      assertEqual(lastFields('UpdateRecord', 'Instance_Relectures', 2).Statut, 'Validée', 'la ligne du relecteur est mise à jour, pas dupliquée');
      const auto = await waitCall('AddRecord', 'Instance_Validations');
      assertEqual(auto.Etape, 'Compte rendu', 'l\'étape se valide toute seule avec le dernier relecteur');
      assertEqual(auto.Seance, 2);
      assertEqual(auto.Date, gd(TODAY));
      await waitFor(() => !q('[data-act="validate"]') && !!q('[data-act="reopen"]'), 'étape validée');
      click('rel-set', { id: 1, v: 'none' });
      assertEqual(calls('RemoveRecord', 'Instance_Relectures').length, 1, 'retour à « à relire » supprime la ligne');
    });

    it('compte rendu : validation automatique dans l\'autre ordre (relecteurs d\'abord, V0 en dernier), en une seule écriture', async function () {
      await setup();
      step('cr');
      click('rel-set', { id: 1, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Relectures');
      click('rel-set', { id: 2, v: 'valide' });
      await waitFor(() => calls('AddRecord', 'Instance_Relectures').length === 2, 'deux relecteurs');
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 0, 'sans V0, pas validé');
      const actionsBefore = window.__TEST_CALLS__.length;
      click('v0-toggle');
      const auto = await waitCall('AddRecord', 'Instance_Validations');
      assertEqual(auto.Etape, 'Compte rendu');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).CR_V0_le, gd(TODAY));
      assertEqual(window.__TEST_CALLS__.length - actionsBefore, 2, 'V0 + validation : deux actions, une seule demande à Grist');
      await waitFor(() => !!q('[data-act="reopen"]'), 'étape validée');
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 1, 'une seule validation');
    });

    it('compte rendu : jamais validé tout seul sans V0, avec une demande de modifications, ou sans relecteur défini', async function () {
      await setup();
      step('cr');
      click('rel-set', { id: 1, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Relectures');
      click('rel-set', { id: 2, v: 'valide' });
      await waitFor(() => calls('AddRecord', 'Instance_Relectures').length === 2, 'deux relecteurs');
      await new Promise(r => setTimeout(r, 200));
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 0, 'tous les relecteurs ont validé, mais pas de V0');
      click('rel-set', { id: 2, v: 'modifs' });
      click('v0-toggle');
      await waitFor(() => !!lastFields('UpdateRecord', 'Suivi_Instance', 2), 'V0 posée');
      await new Promise(r => setTimeout(r, 200));
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 0, 'un relecteur demande des modifications');
      // sans relecteur défini sur l'instance : la V0 seule ne valide pas (le bouton ✓ reste disponible)
      await setup({ rows: d => { d.Instances[0].Relecteurs_CR = ['L']; } });
      step('cr');
      click('v0-toggle');
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'V0 posée');
      await new Promise(r => setTimeout(r, 200));
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 0, 'aucun relecteur défini');
      assertFalse(q('[data-act="validate"]').disabled, 'validation manuelle toujours possible');
    });

    it('compte rendu : « Rouvrir l\'étape » après une validation automatique n\'est pas défait tout seul', async function () {
      await setup({ rows: d => { d.Suivi_Instance[1].CR_V0_le = gd('2026-11-10'); } });
      step('cr');
      click('rel-set', { id: 1, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Relectures');
      click('rel-set', { id: 2, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Validations');
      await waitFor(() => !!q('[data-act="reopen"]'), 'étape validée');
      click('reopen');
      await waitFor(() => calls('RemoveRecord', 'Instance_Validations').length === 1, 'validation supprimée');
      await waitFor(() => !!q('[data-act="validate"]'), 'étape rouverte');
      await new Promise(r => setTimeout(r, 300));
      assertEqual(calls('AddRecord', 'Instance_Validations').length, 1, 'pas de nouvelle validation automatique à la réouverture');
      assertFalse(q('[data-act="validate"]').disabled, 'toujours validable à la main');
    });

    // GFS est chargé dans une iframe vide (about:blank) : aucune connexion réseau pendant les tests ; origin '*' = le pont ne
    // vérifie que la fenêtre de l'iframe (comme ?bridgeOrigin=* en réel).
    const gfsTarget = { url: 'about:blank#gfs-test', origin: '*' };
    function fromGfs(frame, message) { window.dispatchEvent(new MessageEvent('message', { data: message, source: frame.contentWindow, origin: 'null' })); }

    it('compte rendu : GFS est intégré sous la carte, relié à la ligne de la séance, et son iframe n\'est jamais recréée par un clic voisin', async function () {
      await setup();
      window.InstancesPage._setGfsTarget(gfsTarget);
      assertEqual(qa('iframe.in-gframe').length, 0, 'GFS ne se charge qu\'à l\'ouverture de l\'étape Compte rendu');
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      assertEqual(frame.getAttribute('src'), 'about:blank#gfs-test');
      const bridge = window.InstancesPage._gfs.bridge;
      assertTrue(!!bridge, 'le pont Grist est branché');
      assertEqual(bridge.getState().tableId, 'Suivi_Instance');
      assertEqual(bridge.getState().rowId, 2, 'la ligne de la séance n°14 est l\'enregistrement sélectionné de GFS');
      assertIncludes(text('.in-vbar'), 'Rédiger dans GFS');
      assertTrue(q('.in-vbar .in-seg button.in-on').textContent.includes('Rédiger dans GFS'));
      assertIncludes(text('.in-vbar [data-gfs-status]'), 'Connexion à GFS');
      click('v0-toggle');
      click('rel-set', { id: 1, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Relectures');
      assertTrue(frame.isConnected && q('iframe.in-gframe') === frame, 'l\'iframe n\'est pas recréée par un clic voisin (ni par le rendu qui suit une écriture)');
      assertEqual(qa('iframe.in-gframe').length, 1);
      // GFS annonce qu'il est prêt : le pont le dit dans la barre.
      fromGfs(frame, { mtype: 5 });
      await waitFor(() => text('.in-vbar [data-gfs-status]').includes('GFS connecté'), 'GFS connecté');
      // Hors de l'étape, la région est masquée mais l'iframe reste en vie (GFS garde son état) ; au retour c'est la même.
      step('macro');
      assertTrue(q('[data-region="viewer"]').hidden, 'région masquée hors de l\'étape');
      assertTrue(frame.isConnected && window.InstancesPage._gfs.frame === frame);
      step('cr');
      assertFalse(q('[data-region="viewer"]').hidden);
      assertTrue(q('iframe.in-gframe') === frame, 'même iframe au retour');
      // Changer de séance : GFS reçoit l'autre ligne sans être rechargé.
      click('menu', { v: 'seance' });
      click('seance-pick', { id: 1 });
      step('cr');
      assertEqual(window.InstancesPage._gfs.bridge.getState().rowId, 1, 'le « select by » suit la séance affichée');
      assertTrue(q('iframe.in-gframe') === frame);
    });

    it('compte rendu : ce que GFS écrit dans Suivi_Instance (le PDF exporté) est relu, et le bouton « Télécharger le CR » s\'active', async function () {
      await setup();
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      const dl = () => q('[data-act="cr-download"]');
      assertTrue(dl().disabled, 'pas de PDF : bouton inactif');
      assertIncludes(dl().title, 'CR_PDF');
      fromGfs(frame, { mtype: 5 });
      await waitFor(() => window.InstancesPage._gfs.bridge.getState().ready, 'pont prêt');
      // GFS (ou publipostage+ dedans) range le PDF exporté dans la cellule CR_PDF de la séance, via le pont.
      fromGfs(frame, { mtype: 1, iface: 'GristDocAPI', meth: 'applyUserActions', args: [[['UpdateRecord', 'Suivi_Instance', 2, { CR_PDF: ['L', 90] }]]], reqId: 1 });
      await waitCall('UpdateRecord', 'Suivi_Instance', 2);
      await waitFor(() => !dl().disabled, 'bouton « Télécharger le CR » actif après la relecture des tables');
      assertDeepEqual(window.InstancesPage.state.model.seanceById[2].crPdf, [90]);
      assertTrue(q('iframe.in-gframe') === frame, 'la relecture ne recrée pas l\'iframe de GFS');
      assertIncludes(text('.in-vbar [data-gfs-status]'), 'GFS connecté');
      assertTrue(dl().title.indexOf('Pas encore') < 0);
    });

    it('compte rendu : une écriture de GFS dans une autre table ne relit rien', async function () {
      await setup();
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      fromGfs(frame, { mtype: 5 });
      await waitFor(() => window.InstancesPage._gfs.bridge.getState().ready, 'pont prêt');
      const model = window.InstancesPage.state.model;
      fromGfs(frame, { mtype: 1, iface: 'GristDocAPI', meth: 'applyUserActions', args: [[['AddRecord', 'GFS_Rangement', null, { Nom: 'x' }]]], reqId: 2 });
      await new Promise(resolve => setTimeout(resolve, 1600));
      assertTrue(window.InstancesPage.state.model === model, 'le modèle n\'a pas été reconstruit');
    });

    it('télécharger le CR : ouvre le dernier PDF de la cellule CR_PDF de la séance dans un nouvel onglet', async function () {
      await setup({ rows: d => { d.Suivi_Instance[1].CR_PDF = ['L', 90, 91]; } });
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      const btn = q('[data-act="cr-download"]');
      assertFalse(btn.disabled);
      const original = window.grist.docApi.getAccessToken;
      window.grist.docApi.getAccessToken = async () => ({ token: 'jeton-de-test', baseUrl: 'https://grist.exemple/api/docs/doc1', ttlMsecs: 60000 });
      const opened = [], fakeWin = { location: {}, close() {} }, probes = [];
      const originalOpen = window.open, originalFetch = window.fetch;
      window.open = (...args) => { opened.push(args); return fakeWin; };
      window.fetch = async (url, init) => { probes.push({ url: String(url), method: init && init.method }); return new Response('', { status: 200 }); };   // la sonde du jeton en lecture seule (E6) ne sort pas du test
      window.CoreAttachments.resetCaches();
      try {
        click('cr-download');
        await waitFor(() => fakeWin.location.href, 'adresse du PDF');
      } finally { window.open = originalOpen; window.fetch = originalFetch; window.grist.docApi.getAccessToken = original; }
      assertEqual(probes.length, 1); assertEqual(probes[0].method, 'HEAD', 'jeton en lecture seule sondé avant d\'ouvrir l\'onglet');
      const url = fakeWin.location.href;
      assertIncludes(url, '/attachments/91/download', 'le dernier fichier de la cellule');
      assertIncludes(url, 'auth=jeton-de-test');
      assertIncludes(url, 'tableId=Suivi_Instance');
      assertIncludes(url, 'colId=CR_PDF');
      assertIncludes(url, 'rowId=2');
    });

    it('GFS qui écrit la date d\'envoi d\'un mail dans Suivi_Instance (publipostage+) : la page la relit ; toute autre colonne ne relit rien', async function () {
      await setup();
      const api = window.grist.docApi, original = api.fetchTable, reads = [];
      api.fetchTable = function (name) { reads.push(name); return original.apply(api, arguments); };
      try {
        window.InstancesPage._onGfsWrite([['UpdateRecord', 'Suivi_Instance', 2, { Salle: 1 }]]);
        await new Promise(r => setTimeout(r, 1600));
        assertDeepEqual(reads, [], 'autre colonne : aucune relecture');
        window.InstancesPage._onGfsWrite([['UpdateRecord', 'Suivi_Instance', 2, { Mail_invitation_le: 1763856000 }]]);
        await waitFor(() => reads.length > 0, 'relecture de la date d\'envoi');
        await new Promise(r => setTimeout(r, 300));
        assertDeepEqual(reads, ['Suivi_Instance'], 'une seule table relue');
      } finally { api.fetchTable = original; }
    });

    it('place pour GFS : le bandeau se replie (heure et salle masquées), la préférence est retenue par utilisateur', async function () {
      await withLayout(async () => {
        await setup();
        window.InstancesPage._setGfsTarget(gfsTarget);
        step('cr');
        const shown = sel => qa(sel).every(el => getComputedStyle(el).display !== 'none');
        assertEqual(qa('.in-band .in-bhide').length, 3, 'horaire (début → fin), heures au choix du CTO et salle sont les éléments repliables');
        assertTrue(shown('.in-band .in-bhide'), 'bandeau déplié par défaut');
        assertEqual(q('[data-act="fold"][data-v="bandeau"]').getAttribute('aria-expanded'), 'true');
        click('fold', { v: 'bandeau' });
        assertTrue(q('.in-band').classList.contains('in-fold'));
        assertFalse(qa('.in-band .in-bhide').some(el => getComputedStyle(el).display !== 'none'), 'heure et salle masquées');
        assertTrue(!!q('.in-band .in-sel') && !!q('.in-band .in-stepper'), 'la séance et les étapes restent');
        assertEqual(q('[data-act="fold"][data-v="bandeau"]').getAttribute('aria-expanded'), 'false');
        await waitFor(() => JSON.parse((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_cadre || '{}').bandeau === true, 'bandeau replié retenu');
        click('fold', { v: 'bandeau' });
        assertFalse(q('.in-band').classList.contains('in-fold'));
        assertTrue(shown('.in-band .in-bhide'), 'rouvert');
      });
    });

    it('place pour GFS : la carte de relecture se replie en « V0 · 1/2 validé » avec le téléchargement dans l\'en-tête', async function () {
      await setup({ rows: d => { d.Suivi_Instance[1].CR_PDF = ['L', 90]; d.Suivi_Instance[1].CR_V0_le = gd('2026-11-10'); } });
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      assertTrue(!!q('.in-card .in-rvw'), 'carte dépliée par défaut');
      assertEqual(qa('[data-cr-summary]').length, 0);
      click('rel-set', { id: 1, v: 'valide' });
      await waitCall('AddRecord', 'Instance_Relectures');
      await waitFor(() => qa('.in-rvw.in-valide, .in-rvw.in-ok').length >= 0 && q('.in-card'), 'rendu');
      click('fold', { v: 'cr' });
      assertEqual(qa('.in-card').length, 0, 'carte masquée');
      assertEqual(text('[data-cr-summary]'), 'V0 rédigée · 1/2 validé');
      assertTrue(!!q('.in-ph [data-act="cr-download"]') && !q('.in-ph [data-act="cr-download"]').disabled, 'le téléchargement reste à portée (PDF présent)');
      assertEqual(q('[data-act="fold"][data-v="cr"]').getAttribute('aria-expanded'), 'false');
      assertTrue(!!q('iframe.in-gframe'), 'GFS n\'est pas touché');
      await waitFor(() => JSON.parse((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_cadre || '{}').cr === true, 'relecture repliée retenue');
      click('fold', { v: 'cr' });
      assertTrue(!!q('.in-card .in-rvw'), 'carte de nouveau dépliée');
      assertEqual(qa('[data-cr-summary]').length, 0);
    });

    it('place pour GFS : relecture repliée sans PDF, le téléchargement de l\'en-tête est désactivé', async function () {
      await setup();
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      click('fold', { v: 'cr' });
      assertEqual(text('[data-cr-summary]'), 'V0 à rédiger · 0/2 validé');
      assertTrue(q('.in-ph [data-act="cr-download"]').disabled);
    });

    it('plein cadre : l\'en-tête de l\'appli et les panneaux disparaissent, GFS prend toute la hauteur, sans être recréé ; Échap revient', async function () {
      await withLayout(async () => {
        await setup();
        window.InstancesPage._setGfsTarget(gfsTarget);
        // tests/index.html n'a pas l'en-tête de l'appli : on en pose un le temps du test.
        const header = document.createElement('header');
        header.id = 'header';
        document.getElementById('app-dom').appendChild(header);
        try {
        step('cr');
        const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
        assertFalse(root().classList.contains('in-plein'));
        assertTrue(!!q('[data-act="cr-hauteur"]'), 'bouton de hauteur hors plein cadre');
        assertEqual(q('[data-act="cr-plein"]').getAttribute('aria-pressed'), 'false');
        click('cr-plein');
        assertTrue(root().classList.contains('in-plein'));
        assertTrue(document.body.classList.contains('in-plein-body'));
        assertEqual(getComputedStyle(header).display, 'none', 'en-tête de l\'appli masqué');
        assertEqual(getComputedStyle(q('[data-region="main"]')).display, 'none', 'bandeau et panneaux masqués');
        assertTrue(q('iframe.in-gframe') === frame && frame.isConnected, 'GFS n\'est pas recréé');
        assertEqual(Math.round(frame.getBoundingClientRect().height), window.innerHeight - 46, 'GFS occupe la hauteur de l\'écran moins la fine barre');
        assertEqual(Math.round(q('.in-vbar').getBoundingClientRect().height), 46);
        assertIncludes(text('.in-vbar .in-vsub'), 'CTO Innovation · n°14 · 23/11/2026', 'la barre rappelle l\'instance et la séance');
        assertIncludes(text('.in-vbar'), 'V0 à rédiger · 0/2 validé');
        assertEqual(qa('[data-act="cr-hauteur"]').length, 0, 'pas de réglage de hauteur en plein cadre');
        assertEqual(q('[data-act="cr-plein"]').getAttribute('aria-pressed'), 'true');
        assertIncludes(text('[data-act="cr-plein"]'), 'Quitter le plein cadre');
        await waitFor(() => JSON.parse((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_cadre || '{}').plein === true, 'plein cadre retenu');
        // Hors de l'étape Compte rendu, la page reprend son aspect habituel (la préférence est gardée pour le retour).
        window.InstancesPage.state.prefs.etape = 'odj'; window.InstancesPage.render();
        assertFalse(root().classList.contains('in-plein'), 'pas de plein cadre sur une autre étape');
        assertFalse(document.body.classList.contains('in-plein-body'));
        assertTrue(getComputedStyle(header).display !== 'none');
        window.InstancesPage.state.prefs.etape = 'cr'; window.InstancesPage.render();
        assertTrue(root().classList.contains('in-plein'), 'de retour sur le compte rendu : plein cadre');
        // Échap quitte le plein cadre.
        const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
        q('[data-act="cr-plein"]').dispatchEvent(esc);
        assertFalse(root().classList.contains('in-plein'), 'Échap quitte le plein cadre');
        assertFalse(document.body.classList.contains('in-plein-body'));
        assertTrue(getComputedStyle(header).display !== 'none');
        assertTrue(q('iframe.in-gframe') === frame, 'toujours la même iframe');
        await waitFor(() => JSON.parse((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_cadre || '{}').plein === false, 'sortie retenue');
        } finally { header.remove(); }
      });
    });

    it('plein cadre : quitter par le bouton, et la page Instances masquée ne laisse jamais l\'en-tête caché', async function () {
      await setup();
      window.InstancesPage._setGfsTarget(gfsTarget);
      const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
      view.classList.remove('hidden');
      try {
        step('cr');
        click('cr-plein');
        assertTrue(document.body.classList.contains('in-plein-body'));
        view.classList.add('hidden'); // l'utilisateur est parti sur un autre onglet
        await waitFor(() => !document.body.classList.contains('in-plein-body'), 'en-tête de l\'appli rendu');
        view.classList.remove('hidden');
        await waitFor(() => document.body.classList.contains('in-plein-body'), 'plein cadre de retour avec la page');
        click('cr-plein');
        assertFalse(root().classList.contains('in-plein'));
        assertFalse(document.body.classList.contains('in-plein-body'));
      } finally { view.classList.toggle('hidden', wasHidden); document.body.classList.remove('in-plein-body'); }
    });

    it('hauteur de GFS : trois tailles (écran, 1,5 fois, 2,5 fois), le défilement de la page déplie GFS ; retenu par utilisateur', async function () {
      await withLayout(async () => {
        await setup();
        window.InstancesPage._setGfsTarget(gfsTarget);
        step('cr');
        const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
        const heights = [];
        for (const expected of ['ajustee', 'haute', 'tres-haute', 'ajustee']) {
          assertEqual(q('.in-viewer').dataset.h, expected);
          heights.push(Math.round(frame.getBoundingClientRect().height));
          if (expected !== 'ajustee' || heights.length === 1) click('cr-hauteur');
        }
        assertTrue(heights[0] < heights[1] && heights[1] < heights[2], 'de plus en plus haut : ' + heights.join(', '));
        assertEqual(heights[3], heights[0]);
        assertTrue(heights[1] >= 760 && heights[2] >= 1100, 'la page dépasse l\'écran : le défilement déplie GFS');
        assertTrue(q('iframe.in-gframe') === frame, 'GFS n\'est pas recréé');
        await waitFor(() => JSON.parse((lastFields('UpdateRecord', 'Preferences_Widget') || {}).Inst_cadre || '{}').hauteur === 'ajustee', 'hauteur retenue');
      });
    });

    it('les réglages de place sont lus dans Preferences_Widget.Inst_cadre ; une valeur illisible retombe sur les réglages par défaut', async function () {
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_etape: 'cr', Inst_cadre: '{"bandeau":true,"cr":true,"plein":false,"hauteur":"haute"}' }]]);
      window.InstancesPage._reset();
      window.InstancesPage._setGfsTarget(gfsTarget);
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      assertTrue(q('.in-band').classList.contains('in-fold'), 'bandeau replié restauré');
      assertEqual(qa('.in-card').length, 0, 'relecture repliée restaurée');
      assertEqual(q('.in-viewer').dataset.h, 'haute');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_cadre: '{pas du json' }]]);
      window.InstancesPage._reset();
      window.InstancesPage._setGfsTarget(gfsTarget);
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      assertFalse(q('.in-band').classList.contains('in-fold'));
      assertTrue(!!q('.in-card'));
      assertEqual(q('.in-viewer').dataset.h, 'ajustee');
      assertFalse(root().classList.contains('in-plein'));
    });

    it('PDF exporté : lu dans la visionneuse du widget (pdf.js) sur la pièce jointe de la cellule, déposer le PDF sinon ; basculer ne recrée pas GFS', async function () {
      await setup({ rows: d => { d.Suivi_Instance[1].CR_PDF = ['L', 90]; } });
      window.InstancesPage._setGfsTarget(gfsTarget);
      step('cr');
      const gfsFrame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      const original = window.fetch, urls = [];
      const bytes = await (async () => { const pdf = await window.PDFLib.PDFDocument.create(); pdf.addPage([300, 400]); return pdf.save(); })();
      window.fetch = async url => { urls.push(String(url)); return new Response(bytes); };
      try {
        click('cr-mode', { v: 'pdf' });
        await waitFor(() => urls.length === 1, 'lecture du PDF');
        assertEqual(urls[0], 'http://127.0.0.1/api/docs/test/attachments/90/download?auth=jeton-de-test&tableId=Suivi_Instance&colId=CR_PDF&rowId=2', 'lu avec la preuve d\'accès sur la cellule CR_PDF de la séance');
        const pages = await waitFor(() => q('[data-pane="pdf"] .pdfv-pages'), 'visionneuse du widget');
        assertEqual(qa('iframe.in-vframe').length, 0, 'plus de lecteur PDF du navigateur (il téléchargerait le fichier)');
        assertTrue(q('[data-pane="gfs"]').hidden && !q('[data-pane="pdf"]').hidden);
        assertTrue(gfsFrame.isConnected && q('iframe.in-gframe') === gfsFrame, 'GFS reste en vie derrière');
        click('v0-toggle');
        assertTrue(q('[data-pane="pdf"] .pdfv-pages') === pages, 'la visionneuse n\'est pas recréée par un clic voisin');
        assertEqual(urls.length, 1, 'le PDF n\'est pas relu');
        click('cr-mode', { v: 'edit' });
        assertFalse(q('[data-pane="gfs"]').hidden);
        assertTrue(q('iframe.in-gframe') === gfsFrame);
        step('macro');
        assertEqual(qa('[data-pane="pdf"] .pdfv-pages').length, 0, 'le PDF ne reste pas chargé hors de l\'étape');
        // Séance sans PDF : on le dépose ici.
        click('menu', { v: 'seance' });
        click('seance-pick', { id: 1 });
        step('cr');
        click('cr-mode', { v: 'pdf' });
        assertIncludes(text('[data-pane="pdf"]'), 'Pas encore de PDF du compte rendu');
        assertIncludes(text('[data-pane="pdf"]'), 'glisser-déposer');
        assertTrue(!!q('[data-pane="pdf"] [data-act="cr-upload"]'), 'bouton pour choisir le fichier');
        assertTrue(!!q('.in-vbar [data-act="cr-upload"]'), 'et dans la barre');
        assertTrue(q('[data-act="cr-download"]').disabled);
        assertIncludes(q('[data-act="cr-download"]').title, 'CR_PDF');
      } finally {
        window.fetch = original;
      }
    });

    it('GFS : si le document a déjà une vue GFS, la page reprend son adresse ; sinon l\'adresse publique ; ?gfs= non http(s) refusé', async function () {
      await setup();
      window.__mockSetTable('_grist_Views_section', {
        id: [1, 2], options: [JSON.stringify({ customView: JSON.stringify({ url: 'https://lombre33.github.io/mon-gfs/' }) }), JSON.stringify({ customView: JSON.stringify({ url: 'https://lombre33.github.io/suiviProjetInnovationS/' }) })]
      });
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      assertEqual(frame.getAttribute('src'), 'https://lombre33.github.io/mon-gfs/', 'vue GFS du document (pas celle de ce widget)');
      assertEqual(window.InstancesPage._gfs.url, 'https://lombre33.github.io/mon-gfs/');
    });

    it('GFS : une vue GFS du document sur un hôte hors de la liste n\'est jamais imbriquée (audit M12) : l\'adresse officielle sert', async function () {
      await setup();
      window.__mockSetTable('_grist_Views_section', { id: [1], options: [JSON.stringify({ customView: JSON.stringify({ url: 'https://exemple.github.io/mon-gfs/' }) })] });
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      assertEqual(frame.getAttribute('src'), 'https://lombre33.github.io/grist-widget-GFS/prototype/', 'pas le code d\'un autre site avec les droits de la personne sur le document');
    });

    it('GFS : sans vue GFS dans le document, l\'adresse publique de GFS est utilisée', async function () {
      await setup();
      window.__mockSetTable('_grist_Views_section', { id: [1], options: [JSON.stringify({ customView: JSON.stringify({ url: 'https://lombre33.github.io/publipostageGrist/' }) })] });
      step('cr');
      const frame = await waitFor(() => q('iframe.in-gframe'), 'iframe GFS');
      assertEqual(frame.getAttribute('src'), 'https://lombre33.github.io/grist-widget-GFS/prototype/');
    });

    it('mail du compte rendu : une date d\'envoi renseignée vaut validation', async function () {
      await setup();
      step('crmail');
      click('crm-today');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Mail_CR_le, gd(TODAY));
      assertIncludes(text('.in-panel .in-stt'), 'Envoyé le 09/11/2026');
    });

    it('VP et directeur.trice d\'établissement (colonne grade de Postes2) : en couleur sur les points et dans les invités, VP en premier parmi les invités spécifiques', async function () {
      await setup({
        tables: t => {
          t.Postes2.push({ id: 7, Nom_du_poste: 'Vice-président recherche', grade: 'VP' }, { id: 8, Nom_du_poste: 'Directrice d\'établissement', grade: 'Directeur.trice etablissement' });
          t.Postes2.find(p => p.id === 1).grade = 'Agent';
          t.Annuaire.find(a => a.id === 3).Poste2 = 7;
          t.Annuaire.find(a => a.id === 4).Poste2 = 8;
        },
        rows: d => {
          d.Instance_Invites.find(g => g.id === 2).Origine = 'Ajouté sur un point';
          d.Instance_Invites.push({ id: 5, Seance: 2, Personne: 4, Origine: 'Ajouté sur un point', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'À confirmer', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' });
        }
      });
      step('invites');
      const row = name => qa('.in-grow:not(.in-head)').find(r => r.querySelector('.in-pname').textContent.includes(name));
      const names = qa('.in-grow:not(.in-head) .in-pname .in-pn').map(e => e.textContent.trim());
      assertDeepEqual(names, ['Chloé Petit', 'Dana Roy', 'Bob Durand', 'Alice Martin'], 'spécifiques : VP, directrice d\'établissement, autre ; puis les permanents');
      assertEqual(row('Chloé').querySelector('.in-gbadge').textContent, 'VP', 'le VP se reconnaît à sa pastille');
      assertTrue(row('Chloé').querySelector('.in-gbadge').classList.contains('in-gvp'));
      assertFalse(row('Chloé').classList.contains('in-gvp') || row('Dana').classList.contains('in-gdir'), 'pas de bandeau de couleur sur la ligne : elle suit la présence prévue');
      assertEqual(row('Dana').querySelector('.in-gbadge').textContent, 'Dir.');
      assertFalse(!!row('Bob').querySelector('.in-gbadge'), 'pas de grade connu : pas de couleur');
      assertFalse(!!row('Alice').querySelector('.in-gbadge'), 'Agent : pas de couleur');
      assertIncludes(text('.in-toolbar .in-total'), '3 spécifiques');
      step('odj');
      const tag = point(2).querySelector('.in-g-inv .in-tag.in-gvp');
      assertTrue(!!tag, 'l\'étiquette du VP invité sur le point est en couleur');
      assertIncludes(tag.title, 'VP');
      assertEqual(point(2).querySelectorAll('.in-g-inv .in-tag').length, 2, 'Alice (Agent) reste sans couleur');
      await withLayout(async () => {
        await setup({ tables: t => { t.Postes2.push({ id: 7, Nom_du_poste: 'Vice-président', grade: 'VP' }); t.Annuaire.find(a => a.id === 3).Poste2 = 7; } });
        step('odj');
        const bg = getComputedStyle(point(2).querySelector('.in-g-inv .in-tag.in-gvp')).backgroundColor;
        assertEqual(bg, 'rgb(181, 23, 158)', 'VP : magenta plein');
      });
    });

    it('invités : par défaut, dans chaque liste, les excusés d\'abord, puis ceux qui viennent, puis les à confirmer (VP et directeur.trice avant dans les spécifiques)', function () {
      const g = (id, origine, reponse, k) => ({ id, origine, reponse, k });
      const guests = [g(1, 'permanent', 'attente'), g(2, 'permanent', 'viendra'), g(3, 'permanent', 'excuse'), g(4, 'point', 'attente'), g(5, 'point', 'excuse'),
        g(6, 'point', 'viendra', 'vp'), g(7, 'point', 'attente', 'vp'), g(8, 'point', 'viendra', 'dir'), g(9, 'permanent', 'excuse')];
      assertDeepEqual(L.sortGuests(guests, '', x => 'P' + x.id, x => x.k || '').map(x => x.id),
        [6, 7, 8, 5, 4, 3, 9, 2, 1], 'spécifiques : VP (viendra, à confirmer), directeur.trice, puis excusé, à confirmer ; habituels : excusés (3, 9), viendra (2), à confirmer (1)');
      assertDeepEqual(L.sortGuests(guests, 'reponse:desc', x => 'P' + x.id, x => x.k || '').map(x => x.id), [5, 7, 4, 6, 8, 3, 9, 1, 2], 'un tri choisi reprend la main, dans chaque liste (excusés d\'abord ; VP avant à égalité)');
    });

    it('invités spécifiques : une liste à part, en tête, avec son titre ; les invités habituels dessous ; le tri joue dans chaque liste', async function () {
      await setup();
      step('invites');
      const flow = () => qa('.in-gwrap > .in-gsec, .in-gwrap > .in-grow:not(.in-head)').map(e => e.classList.contains('in-gsec') ? '[' + Array.from(e.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join('') + ' ' + e.querySelector('.in-tag-soft').textContent + ']' : e.querySelector('.in-pn').textContent.trim());
      assertDeepEqual(flow(), ['[Invités spécifiques 1]', 'Chloé Petit', '[Invités habituels 2]', 'Alice Martin', 'Bob Durand'], 'liste dédiée en tête, puis les habituels');
      assertTrue(q('.in-gsec.in-spec').compareDocumentPosition(q('.in-gsec.in-usual')) & Node.DOCUMENT_POSITION_FOLLOWING);
      click('g-sort', { v: 'nom' }); click('g-sort', { v: 'nom' }); // Z → A
      assertDeepEqual(flow(), ['[Invités spécifiques 1]', 'Chloé Petit', '[Invités habituels 2]', 'Bob Durand', 'Alice Martin'], 'tri dans chaque liste, les spécifiques restent en tête');
      // aucun invité spécifique : pas de titre de section (aucune place perdue)
      await setup({ rows: d => { d.Instance_Invites.find(g => g.id === 3).Origine = 'Liste permanente'; } });
      step('invites');
      assertEqual(qa('.in-gsec').length, 0, 'sans invité spécifique, la liste est simple');
    });

    it('tri des invités : à critère de présence égal, les VP d\'abord puis l\'ordre alphabétique (logique pure, dans les deux listes)', function () {
      const names = { 1: 'Zoé VIDAL', 2: 'Alain BOYER', 3: 'Bruno CARON', 4: 'Chloé DUPUIS', 5: 'Paul ENGEL', 6: 'Yann FABRE', 7: 'Anne GIRARD' };
      const kinds = { 1: 'vp', 3: 'vp', 6: 'dir', 7: 'dir' };
      const nameOf = g => names[g.personneId], kindOf = g => kinds[g.personneId] || '';
      const mk = (personneId, origine, reponse, appel) => ({ id: personneId, personneId, origine, reponse, appel: appel || '' });
      const order = (guests, tri) => L.sortGuests(guests, tri, nameOf, kindOf).map(g => g.personneId);
      // liste habituelle, tous « viendra » : les VP (Bruno, Zoé) d'abord, puis alphabétique (Alain, Chloé) — l'ordre d'origine ne compte plus
      const usual = [mk(2, 'permanent', 'viendra'), mk(4, 'permanent', 'viendra'), mk(1, 'permanent', 'viendra'), mk(3, 'permanent', 'viendra')];
      assertDeepEqual(order(usual, ''), [3, 1, 2, 4], 'VP (Bruno, Zoé), puis Alain, Chloé');
      // le critère de présence reste au-dessus : un excusé non VP passe avant les VP qui viennent (excusés d'abord par défaut)
      assertDeepEqual(order(usual.concat([mk(5, 'permanent', 'excuse')]), ''), [5, 3, 1, 2, 4], 'excusé (Paul), puis les VP qui viennent, puis les autres');
      // un VP « à confirmer » reste après ceux qui viennent
      assertDeepEqual(order(usual.concat([mk(7, 'permanent', 'attente')]), ''), [3, 1, 2, 4, 7]);
      // tri choisi « Appel du jour » : présents, pas encore appelés, absents ; dans chaque groupe les VP d'abord puis alphabétique
      const called = [mk(2, 'permanent', 'viendra', 'present'), mk(4, 'permanent', 'viendra', 'present'), mk(1, 'permanent', 'viendra', 'present'),
        mk(3, 'permanent', 'viendra', 'absent'), mk(5, 'permanent', 'viendra', ''), mk(6, 'permanent', 'viendra', 'absent')];
      assertDeepEqual(order(called, 'appel:asc'), [1, 2, 4, 5, 3, 6], 'présents (Zoé VP, Alain, Chloé), non appelé (Paul), absents (Bruno VP, puis Yann)');
      assertDeepEqual(order(called, 'appel:desc'), [3, 6, 5, 1, 2, 4], 'absents d\'abord (Bruno VP, Yann), non appelé, présents (Zoé VP, Alain, Chloé)');
      // tri choisi « Réponse »
      const reps = [mk(2, 'permanent', 'viendra'), mk(1, 'permanent', 'attente'), mk(4, 'permanent', 'viendra'), mk(3, 'permanent', 'attente')];
      assertDeepEqual(order(reps, 'reponse:asc'), [2, 4, 3, 1], 'viendra (Alain, Chloé), puis à confirmer (Bruno VP avant Zoé VP : alphabétique)');
      // « Personne » reste purement alphabétique, VP ou pas
      assertDeepEqual(order(usual, 'nom:asc'), [2, 3, 4, 1], 'Alain, Bruno, Chloé, Zoé');
      // invités spécifiques : VP, puis directeur.trice.s, puis le reste (alphabétique à égalité)
      const spec = [mk(5, 'point', 'viendra'), mk(7, 'point', 'viendra'), mk(2, 'point', 'viendra'), mk(1, 'point', 'viendra'), mk(6, 'point', 'viendra')];
      assertDeepEqual(order(spec, ''), [1, 7, 6, 2, 5], 'VP (Zoé), directeur.trice.s (Anne, Yann : alphabétique), autres (Alain, Paul)');
      assertDeepEqual(order(spec.concat(usual), '').slice(0, 5), [1, 7, 6, 2, 5], 'les spécifiques restent en tête, avant la liste habituelle');
      // sans fonction de nom ni de grade : l'ordre d'origine départage comme avant
      assertDeepEqual(L.sortGuests(usual, '').map(g => g.personneId), [2, 4, 1, 3]);
    });

    it('étape Invités : dans la liste habituelle, à présence égale les VP passent en premier, puis l\'ordre alphabétique (aussi avec le tri « Appel du jour »)', async function () {
      await setup({
        people: [{ id: 5, NOM: 'VIDAL', Prenom: 'Zoé', nom_et_Prenom: 'Zoé VIDAL', Email: '', Poste2: 7 }, { id: 6, NOM: 'ARNAUD', Prenom: 'Anna', nom_et_Prenom: 'Anna ARNAUD', Email: '', Poste2: 0 }],
        tables: t => { t.Postes2.push({ id: 7, Nom_du_poste: 'VP Innovation', grade: 'VP' }); },
        rows: d => {
          d.Instance_Invites.push({ id: 5, Seance: 2, Personne: 5, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'Viendra', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' });
          d.Instance_Invites.push({ id: 6, Seance: 2, Personne: 6, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'Viendra', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' });
        }
      });
      step('invites');
      const shown = () => qa('.in-grow:not(.in-head) .in-pn').map(n => n.textContent.trim());
      const row = name => qa('.in-grow:not(.in-head)').find(r => r.querySelector('.in-pname').textContent.includes(name));
      assertDeepEqual(shown(), ['Chloé Petit', 'Zoé VIDAL', 'Alice Martin', 'Anna ARNAUD', 'Bob Durand'],
        'spécifique en tête ; puis ceux qui viennent : la VP (Zoé) avant Alice et Anna (alphabétique) ; Bob (à confirmer) en dernier');
      assertTrue(!!row('Zoé').querySelector('.in-gbadge.in-gvp'), 'la pastille VP est affichée');
      click('g-appel', { id: 5, v: 'present' });
      click('g-appel', { id: 6, v: 'present' });
      await waitFor(() => calls('UpdateRecord', 'Instance_Invites').filter(c => 'Appel' in c.fields).length === 2, 'appels écrits');
      click('g-sort', { v: 'appel' });
      assertDeepEqual(shown(), ['Chloé Petit', 'Zoé VIDAL', 'Anna ARNAUD', 'Alice Martin', 'Bob Durand'], 'présents d\'abord (la VP, puis Anna), puis les non appelés (alphabétique)');
    });

    it('étape Invités : la couleur de la ligne suit la présence prévue (bleu = viendra, gris = excusé, blanc par défaut), le VP n\'a que sa pastille', async function () {
      await withLayout(async () => {
        await setup({
          tables: t => { t.Postes2.push({ id: 7, Nom_du_poste: 'Vice-président', grade: 'VP' }); t.Annuaire.find(a => a.id === 3).Poste2 = 7; },
          rows: d => { d.Instance_Invites.find(g => g.id === 2).Reponse = 'Excusé(e)'; d.Instance_Invites.find(g => g.id === 3).Reponse = 'À confirmer'; }
        });
        step('invites');
        const row = name => qa('.in-grow:not(.in-head)').find(r => r.querySelector('.in-pname').textContent.includes(name));
        const bg = name => getComputedStyle(row(name)).backgroundColor;
        const rgb = c => (String(c).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const alice = rgb(bg('Alice')), bob = rgb(bg('Bob')), chloe = rgb(bg('Chloé'));
        assertTrue(alice[2] > alice[0] + 10 && alice[2] >= alice[1], 'Alice (viendra) : fond bleu pâle (présence prévue) ' + alice);
        assertTrue(Math.abs(bob[0] - bob[1]) < 8 && bob[2] - bob[0] < 15 && bob[0] < 250, 'Bob (excusé) : fond gris, ni rouge ni vert ' + bob);
        assertTrue(chloe.length === 0 || bg('Chloé') === 'rgba(0, 0, 0, 0)' || chloe.every(v => v === 255), 'Chloé (à confirmer) : fond blanc, VP ou pas : ' + bg('Chloé'));
        assertTrue(!!row('Chloé').querySelector('.in-gbadge.in-gvp'), 'le VP garde sa pastille');
        assertEqual(getComputedStyle(row('Chloé')).boxShadow.indexOf('rgb(181, 23, 158)'), -1, 'pas de bandeau violet');
        // le conflit de créneau de Chloé (09:30–09:50) reste signalé : barre orange, sans toucher à la couleur de présence
        assertTrue(row('Chloé').classList.contains('in-flag'));
        assertIncludes(getComputedStyle(row('Chloé')).boxShadow, 'rgb(224, 123, 0)', 'barre orange du conflit');
        // changer la réponse recolore la ligne
        click('g-rep', { id: 3, v: 'viendra' });
        await waitFor(() => rgb(bg('Chloé'))[2] > rgb(bg('Chloé'))[0] + 10, 'Chloé passe au bleu');
        click('g-rep', { id: 3, v: 'attente' });
        await waitFor(() => rgb(bg('Chloé')).every(v => v === 255) || bg('Chloé') === 'rgba(0, 0, 0, 0)', 'et revient au blanc');
      });
    });

    it('notifications liées : statut par projet (Grist + Export_VP), jamais de lecture de PDF_signe', async function () {
      await setup({ rows: d => {
        d.Export_VP.push({ id: 1, Seance: 2, Projet: 10, A_envoyer: true, Mis_a_dispo_le: gd('2026-11-02'), Mis_a_dispo_par: 0, Signee: true, Signee_le: L.parisToEpoch('2026-11-05', '10:00') });
        d.Export_VP.push({ id: 2, Seance: 2, Projet: 11, A_envoyer: false, Mis_a_dispo_le: null, Mis_a_dispo_par: 0, Signee: false, Signee_le: null });
      } });
      step('notifs');
      const rows = qa('.in-nrow:not(.in-head)').map(r => r.textContent.replace(/\s+/g, ' ').trim());
      assertEqual(rows.length, 3, 'un projet par ligne, une seule fois');
      assertIncludes(rows[0], 'INNOVX');
      assertIncludes(rows[0], 'Signée le 05/11');
      assertIncludes(rows[1], 'NOTIFY');
      assertIncludes(rows[1], 'Non mise à disposition');
      assertIncludes(rows[2], 'CONVENTIX');
      assertIncludes(rows[2], 'Signée (statut Grist)');
      assertIncludes(text('.in-pillbtn'), 'Mettre à disposition du VP (1)');
      assertFalse(root().innerHTML.includes('PDF_signe'), 'le widget n\'ouvre jamais la pièce signée');
    });

    it('« Mettre à disposition du VP » : jamais automatique, confirmation, écrit Export_VP sans toucher Notifications ni les colonnes formule', async function () {
      await setup({ rows: d => { d.Export_VP.push({ id: 1, Seance: 2, Projet: 11, A_envoyer: false, Mis_a_dispo_le: null, Mis_a_dispo_par: 0, Signee: false, Signee_le: null }); } });
      step('notifs');
      assertEqual(calls('AddRecord', 'Export_VP').length + calls('UpdateRecord', 'Export_VP').length, 0, 'ouvrir l\'étape n\'écrit rien');
      assertIncludes(text('.in-pillbtn'), 'Mettre à disposition du VP (2)');
      click('vp-toggle');
      assertIncludes(text('.in-menu'), 'INNOVX, NOTIFY');
      assertIncludes(text('.in-menu .in-alert-pill'), '1 n\'est pas encore au statut « complète »', 'INNOVX est au statut 1');
      click('vp-cancel');
      assertEqual(calls('AddRecord', 'Export_VP').length, 0, 'annuler n\'écrit rien');
      click('vp-toggle');
      click('vp-confirm');
      await waitCall('AddRecord', 'Export_VP');
      const added = calls('AddRecord', 'Export_VP')[0].fields;
      assertEqual(added.Seance, 2);
      assertEqual(added.Projet, 10);
      assertEqual(added.A_envoyer, true);
      assertEqual(added.Mis_a_dispo_le, gd(TODAY));
      const updated = lastFields('UpdateRecord', 'Export_VP', 1);
      assertEqual(updated.A_envoyer, true, 'la ligne existante de NOTIFY est mise à jour, pas dupliquée');
      const written = calls('AddRecord', 'Export_VP').concat(calls('UpdateRecord', 'Export_VP')).reduce((all, c) => all.concat(Object.keys(c.fields)), []);
      ['Instance', 'Date_instance', 'Acronyme', 'Porteur', 'Labo_porteur', 'Montant', 'PDF_notification', 'Signee', 'Signee_le', 'PDF_signe'].forEach(col => {
        assertFalse(written.indexOf(col) >= 0, `${col} ne doit jamais être écrit par le widget`);
      });
      assertEqual(calls('UpdateRecord', 'Notifications').length + calls('AddRecord', 'Notifications').length, 0, 'notifications_Statut n\'est pas modifié');
      await waitFor(() => text('.in-pillbtn').includes('Tout est à disposition du VP'), 'bouton mis à jour');
      assertTrue(q('.in-pillbtn').disabled);
      assertTrue(qa('.in-nrow:not(.in-head)').some(r => r.textContent.includes('En attente de signature')));
    });
  });

  // -------------------------------------------------------------------------------------------------
  describe('Instances — paramétrage de l\'instance', function () {
    it('composition : le paramétrage montre la table lue, les colonnes reconnues et les membres de l\'instance', async function () {
      await setup({ rows: d => { d.COMPOSITION_INSTANCES = COMPOSITION(); } });
      click('settings-open');
      const block = qa('.in-dlg .in-fgrp').find(g => g.textContent.includes('Composition de l\'instance'));
      assertTrue(!!block, 'section Composition');
      assertDeepEqual(Array.from(block.querySelectorAll('.in-tag')).map(t => t.textContent.trim()), ['A. Martin', 'D. Roy'], 'les membres du CTO (pas ceux des autres instances)');
      assertIncludes(block.textContent, 'COMPOSITION_INSTANCES');
      assertIncludes(block.textContent, 'colonne instance « Instance »');
      assertIncludes(block.textContent, 'colonne personne « Personne »');
      assertIncludes(block.textContent, '4 lignes reconnues');
      assertIncludes(block.textContent, 'invitées d\'office à chaque nouvelle séance');
    });

    it('composition : table absente ou illisible, le paramétrage le dit clairement et rien ne casse', async function () {
      await setup();
      click('settings-open');
      let block = qa('.in-dlg .in-fgrp').find(g => g.textContent.includes('Composition de l\'instance'));
      assertIncludes(block.textContent, 'Table « Composition instances » introuvable');
      assertEqual(block.querySelectorAll('.in-tag').length, 0);
      await setup({ rows: d => { d.Composition_instances = [{ id: 1, Libelle: 'abc', Autre: 'def' }]; } });
      click('settings-open');
      block = qa('.in-dlg .in-fgrp').find(g => g.textContent.includes('Composition de l\'instance'));
      assertIncludes(block.textContent, 'Table « Composition_instances » lue');
      assertIncludes(block.textContent, 'Libelle, Autre', 'les colonnes vues sont listées pour corriger');
      click('settings-close');
      step('invites');
      assertFalse(!!q('.in-compo'));
    });

    it('durée de l\'instance : tous les quarts d\'heure (1 h 45 pour un CTO) ; une durée déjà enregistrée hors liste reste proposée', async function () {
      assertTrue(L.DUREES.indexOf(105) >= 0 && L.DUREES.indexOf(135) >= 0 && L.DUREES.indexOf(75) >= 0, 'les quarts d\'heure y sont');
      assertTrue(L.DUREES.every(d => d % 15 === 0), 'au quart d\'heure');
      [60, 90, 120, 150, 180, 210, 240, 300, 360, 480].forEach(d => assertTrue(L.DUREES.indexOf(d) >= 0, 'les anciennes durées restent : ' + d));
      await setup();
      click('settings-open');
      click('menu', { v: 'dur' });
      assertEqual(text('.in-menu.in-tgrid [data-act="cfg-dur"][data-v="105"]'), '1 h 45');
      assertTrue(qa('[data-act="cfg-dur"]').length >= 25, 'une case par quart d\'heure');
      click('cfg-dur', { v: 105 });
      assertEqual(lastFields('UpdateRecord', 'Instances', 1).Duree_min, 105);
      await waitFor(() => /fin 11:15/.test(text('.in-dlg')), 'fin = 09:30 + 1 h 45');
      // durée enregistrée hors des quarts d'heure (ex. 100 min) : toujours présente et cochée dans la liste
      await setup({ rows: d => { d.Instances.find(i => i.id === 1).Duree_min = 100; } });
      click('settings-open');
      click('menu', { v: 'dur' });
      assertTrue(!!q('[data-act="cfg-dur"][data-v="100"].in-on'), 'durée actuelle visible et cochée');
    });

    it('CTO : durée par défaut de 1 h 45 tant que la durée de l\'instance n\'est pas renseignée ; une durée enregistrée l\'emporte', async function () {
      await setup({ rows: d => { d.Instances.find(i => i.id === 1).Duree_min = null; d.Instances.find(i => i.id === 2).Duree_min = null; } });
      assertEqual(text('.in-band [data-v="fin"]'), '11:15', 'CTO : 09:30 + 1 h 45');
      window.InstancesPage.state.prefs.instanceId = 2;
      window.InstancesPage.render();
      assertEqual(text('.in-band [data-v="fin"]'), '12:00', 'Comité innovation : 09:00 + 3 h par défaut, inchangé');
      window.InstancesPage.state.prefs.instanceId = null;
    });

    it('durée, heure habituelle : écrites sur Instances ; l\'heure de fin de la séance suit', async function () {
      await setup();
      click('settings-open');
      assertTrue(!!q('.in-dlg'));
      click('menu', { v: 'dur' });
      click('cfg-dur', { v: 240 });
      assertEqual(lastFields('UpdateRecord', 'Instances', 1).Duree_min, 240);
      click('menu', { v: 'cfgtime' });
      click('time-pick', { s: 'cfg', v: '10:00' });
      assertEqual(lastFields('UpdateRecord', 'Instances', 1).Heure_debut, '10:00');
      click('settings-close');
      assertEqual(text('.in-band [data-v="fin"]'), '13:30', '09:30 + 4 h');
    });

    it('étapes actives : ChoiceList écrite en [\'L\', ...libellés], « Ordre du jour » ne se décoche pas ; la puce disparaît de la page', async function () {
      await setup();
      click('settings-open');
      click('cfg-step', { v: 'odj' });
      assertEqual(calls('UpdateRecord', 'Instances').length, 0, 'l\'ordre du jour est verrouillé');
      click('cfg-step', { v: 'crmail' });
      assertDeepEqual(lastFields('UpdateRecord', 'Instances', 1).Etapes_actives, ['L', 'Ordre du jour', 'Invités', 'Cellule op', "Mail d'invitation", 'Compte rendu', 'Notifications liées']);
      click('settings-close');
      assertEqual(qa('.in-chip').length, 8, 'les 7 étapes restent visibles + la vue d\'ensemble');
      assertEqual(qa('.in-chip.in-off').length, 1, 'l\'étape retirée est grisée, plus cliquable');
      assertEqual(text('.in-chip.in-macro'), '0/6');
    });

    it('relecteurs et invités permanents : RefList vers Annuaire', async function () {
      await setup();
      click('settings-open');
      click('menu', { v: 'relpick' });
      click('cfg-rel-add', { v: 3 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instances', 1).Relecteurs_CR, ['L', 1, 2, 3]);
      click('cfg-rel-del', { v: 1 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instances', 1).Relecteurs_CR, ['L', 2, 3]);
      click('menu', { v: 'permpick' });
      click('cfg-perm-add', { v: 4 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instances', 1).Invites_permanents, ['L', 1, 2, 4]);
      click('cfg-perm-del', { v: 2 });
      assertDeepEqual(lastFields('UpdateRecord', 'Instances', 1).Invites_permanents, ['L', 1, 4]);
    });

    it('modèles de mail : un champ libre tant que Publipostage+ n\'est pas lu, enregistré dans Instances', async function () {
      await setup();
      click('settings-open');
      change('cfg-mod', { f: 'Modele_CR' }, 'Envoi du compte rendu');
      assertEqual(lastFields('UpdateRecord', 'Instances', 1).Modele_CR, 'Envoi du compte rendu');
    });

    it('bulles d\'aide : l\'icône « ? » apparaît sur les champs dont la colonne Grist a une Description', async function () {
      await setup();
      window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Instances'] });
      window.__mockSetTable('_grist_Tables_column', { id: [1], parentId: [1], colId: ['Duree_min'], description: ['Durée habituelle d\'une séance, en minutes.'] });
      await window.CoreGrist.loadColumnDescriptions();
      click('settings-open');
      const icons = qa('.in-dlg .help-icon');
      assertEqual(icons.length, 1, 'seule Duree_min est décrite');
      assertIncludes(icons[0].dataset.helpText, 'Durée habituelle');
      assertFalse(root().innerHTML.includes('@@HELP'), 'aucun marqueur d\'icône ne doit rester dans la page');
    });

    it('les colonnes de Instances créées par la page portent une description (source des bulles d\'aide)', function () {
      const cols = window.InstancesData.INSTANCES_COLUMNS;
      assertEqual(cols.length, 10);
      assertTrue(cols.every(c => !!c.description), 'chaque colonne ajoutée à Instances a sa description');
    });
  });
})();
