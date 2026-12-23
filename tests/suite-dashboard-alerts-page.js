/**
 * Non-regression suite : tiroir « Alertes de dépense » du Dashboard (26/11/2026, maquette v3 validée).
 * Les dates sont relatives à aujourd'hui : la page lit l'horloge. Données fictives uniquement.
 */
(function () {
  'use strict';

  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const list = () => byId('db-list');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ');
  const DAY = 86400;
  const inDays = n => Math.floor(Date.now() / 1000) + n * DAY;
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'Prog A' }];
  const LIGNES = [
    { id: 1, N_OPE: 'OPE-A', totalCPConsomme: 5000, Consomme_AE: 10000 },
    { id: 2, N_OPE: 'OPE-B', totalCPConsomme: 30000, Consomme_AE: 30000 },
    { id: 3, N_OPE: 'OPE-C', totalCPConsomme: 0, Consomme_AE: 0 }
  ];
  const p = (id, acr, statut, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: statut }, extra);
  const PROJETS = [
    p(1, 'LENT', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000, Date_debut_Projet: inDays(-300), Date_limite_financement: inDays(30) }),
    p(2, 'SANSOPE', 'en cours', { c2026_M10_Fonctionnement: 50000 }),
    p(3, 'CLOS', 'cloturé avec Reliquat à traiter', { Ligne_OPE: ['L', 2], c2025_M10_Fonctionnement: 90000 }),
    p(4, 'LOIN', 'en cours', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 100000, Date_debut_Projet: inDays(-100), Date_limite_financement: inDays(200) }),
    p(5, 'IDEXLENT', 'en cours', { Ligne_OPE: ['L', 3], Bailleur: 'Idex', c2026_M10_Fonctionnement: 100000, Date_debut_Projet: inDays(-300), Date_limite_financement: inDays(20) })
  ];
  async function load(projets, lignes, envoi) {
    window.SubNav.wire(); // le financeur du sous-header (comme app.js au démarrage)
    window.__mockSetTable('Import_Financements', columnar(envoi || [])); // le dernier envoi d'UB Invest (rien par défaut : la ligne OPE reste la seule source)
    window.__mockSetTable('Projets', columnar(projets || PROJETS));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    window.__mockSetTable('Lignes_OPE', columnar(lignes || LIGNES));
    window.__mockSetTable('Depenses_OPE', columnar([]));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    view().classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
  }
  function unload() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const btn = () => byId('db-alerts-btn');
  const drawer = () => byId('db-alerts');
  const tabOn = () => drawer().querySelector('.db-ptab.is-on').dataset.dbAlertTab;
  const tabBtn = key => drawer().querySelector(`[data-db-alert-tab="${key}"]`);
  const cards = () => Array.from(drawer().querySelectorAll('.db-acard'));
  const cardOf = acr => cards().find(card => card.querySelector('.db-acr').textContent === acr);
  const prefUpdates = () => window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && c.table === 'Preferences_Widget');

  describe('Dashboard — page : tiroir des alertes', function () {
    it('le bouton du bandeau porte le nombre de projets en alerte (à compléter, échéances, consommation, sans compter deux fois) ; le tiroir est fermé au départ', async function () {
      await load();
      assertEqual(btn().hidden, false);
      assertEqual(btn().querySelector('.db-alerts-n').textContent, '2', 'SANSOPE (OPE) + LENT (échéance) ; IDEXLENT n\'est pas compté, LOIN est hors horizon');
      assertEqual(btn().getAttribute('aria-expanded'), 'false');
      assertTrue(!drawer() || drawer().hidden);
      unload();
    });

    it('un clic ouvre le tiroir sur les échéances ; cinq onglets avec leur nombre ; la fermeture se fait par ×, fond sombre ou Échap', async function () {
      await load();
      click(btn());
      assertEqual(drawer().hidden, false);
      assertEqual(btn().getAttribute('aria-expanded'), 'true');
      assertEqual(tabOn(), 'ech');
      assertDeepEqual(Array.from(drawer().querySelectorAll('.db-ptab')).map(el => norm(el.textContent)), ['À compléter1', 'Échéances1', 'Consommation1', 'Écarts0', 'Clôtures1']);
      click(drawer().querySelector('.db-dx'));
      assertEqual(drawer().hidden, true);
      click(btn()); click(byId('db-alerts-scrim'));
      assertEqual(drawer().hidden, true);
      click(btn());
      view().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(drawer().hidden, true);
      assertEqual(btn().getAttribute('aria-expanded'), 'false');
      unload();
    });

    it('Échéances : risque, rythme engagé, échéance et reste à engager ; le projet Idex n\'y est pas par défaut', async function () {
      await load();
      click(btn());
      assertDeepEqual(cards().map(card => card.querySelector('.db-acr').textContent), ['LENT']);
      const card = cardOf('LENT');
      assertIncludes(card.textContent, 'Risque élevé');
      assertIncludes(norm(card.textContent), 'dans 30 jours');
      assertIncludes(norm(card.querySelector('.db-an').textContent), '10 %', '10 000 engagés sur 100 000');
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '90 000 €', 'reste à engager');
      click(document.querySelector('#subnav [data-subnav-fin="both"]'));
      click(btn());
      assertDeepEqual(cards().map(c => c.querySelector('.db-acr').textContent), ['IDEXLENT', 'LENT'], 'avec « Les deux » (sous-header), le projet Idex entre dans les alertes, le plus proche d\'abord');
      unload();
    });

    it('l\'horizon (3, 6 ou 12 mois) change la liste et est retenu par personne ; 6 mois = valeur par défaut, rien d\'écrit', async function () {
      await load();
      await window.loadKanbanUserPreferences();
      await window.loadDashboardUserPreferences();
      window.__TEST_CALLS__.length = 0;
      click(btn());
      assertEqual(drawer().querySelector('.db-hzb.is-on').dataset.dbAlertHorizon, '6');
      assertEqual(cardOf('LOIN'), undefined, 'échéance dans 200 jours : au-delà de 6 mois');
      click(drawer().querySelector('[data-db-alert-horizon="12"]'));
      assertTrue(!!cardOf('LOIN'), 'à 12 mois LOIN apparaît : aucun engagement pour 33 % du temps écoulé');
      assertEqual(P().state.alertsHorizon, 12);
      await P().savePreferences();
      assertEqual(prefUpdates().slice(-1)[0].fields.Dash_horizon, '12');
      click(drawer().querySelector('[data-db-alert-horizon="6"]'));
      await P().savePreferences();
      assertEqual(prefUpdates().slice(-1)[0].fields.Dash_horizon, '');
      unload();
    });

    it('À compléter : la raison, le montant et « Compléter la fiche » (ouvre la fiche sur Budget et OPE)', async function () {
      await load();
      click(btn());
      click(tabBtn('ope'));
      assertEqual(tabOn(), 'ope');
      const card = cardOf('SANSOPE');
      assertIncludes(card.textContent, 'Aucune ligne OPE');
      assertIncludes(norm(card.textContent), '50 000 € attribués');
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '50 000 €');
      const original = window.ProjectModal.open;
      let opened = null;
      window.ProjectModal.open = (row, options) => { opened = { id: row.id, tab: options && options.tab }; };
      try { click(card.querySelector('[data-db-alert-fix]')); } finally { window.ProjectModal.open = original; }
      assertDeepEqual(opened, { id: 2, tab: 'budget' });
      assertEqual(drawer().hidden, true, 'le tiroir se ferme pour laisser la fiche');
      unload();
    });

    it('Clôtures : reliquat = attribué − consommé CP, avec le total en tête', async function () {
      await load();
      click(btn());
      click(tabBtn('clo'));
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '60 000 €');
      assertIncludes(cardOf('CLOS').textContent, 'Reliquat à traiter');
      assertIncludes(norm(cardOf('CLOS').querySelector('.db-ak').textContent), '60 k€');
      unload();
    });

    it('les projets en alerte portent un repère dans la liste ; un clic ouvre le tiroir sur le bon onglet', async function () {
      await load();
      click(list().querySelector('.db-vhead'));
      const row = acr => Array.from(list().querySelectorAll('.db-prow')).find(r => r.querySelector('.db-acr').textContent === acr);
      assertEqual(norm(row('LENT').querySelector('.db-chip').textContent), '30 j');
      assertEqual(row('SANSOPE').querySelector('.db-chip').textContent, 'OPE ?');
      assertEqual(row('CLOS').querySelector('.db-chip'), null);
      click(row('SANSOPE').querySelector('.db-chip'));
      assertEqual(drawer().hidden, false);
      assertEqual(tabOn(), 'ope');
      unload();
    });

    it('Consommation : dépassement (AE ou CP) et CP en retard, d\'après l\'attribué de l\'OPE ; repli sur le budget saisi sans montant importé', async function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-A', totalCPConsomme: 5000, Consomme_AE: 120000, Montant_attribue: 100000 },
        { id: 2, N_OPE: 'OPE-B', totalCPConsomme: 30000, Consomme_AE: 30000 },
        { id: 3, N_OPE: 'OPE-C', totalCPConsomme: 0, Consomme_AE: 0 }
      ];
      await load(undefined, lignes);
      click(btn());
      click(tabBtn('conso'));
      assertEqual(tabOn(), 'conso');
      const over = cardOf('LENT');
      assertIncludes(over.textContent, 'Dépassé');
      assertIncludes(norm(over.textContent), 'Engagé 120 000 € pour 100 000 € attribués : 20 000 € de trop');
      assertIncludes(over.textContent, 'Attribué d\'après l\'OPE (import UB Invest)');
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '20 000 €');
      const rows = Array.from(over.querySelectorAll('.db-apb'));
      assertEqual(rows.length, 2, 'une barre pour l\'engagé (AE), une pour le consommé (CP)');
      assertIncludes(norm(rows[0].textContent), '120 %');
      assertIncludes(norm(rows[1].textContent), '5 %');
      unload();
      await load();
      click(btn());
      click(tabBtn('conso'));
      assertIncludes(cardOf('LENT').textContent, 'Attribué d\'après le budget saisi dans Projets');
      assertIncludes(norm(cardOf('LENT').textContent), '5 % payés (CP)');
      unload();
    });

    it('la puce « dépassé » de la liste ouvre l\'onglet Consommation', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-A', totalCPConsomme: 5000, Consomme_AE: 120000, Montant_attribue: 100000 }, { id: 2, N_OPE: 'OPE-B' }, { id: 3, N_OPE: 'OPE-C' }];
      const projets = [p(1, 'LIGNEOK', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000, Instance_ratache_date: inDays(-300), Date_limite_financement: inDays(400) })];
      await load(projets, lignes);
      click(list().querySelector('.db-vhead'));
      const row = Array.from(list().querySelectorAll('.db-prow')).find(r => r.querySelector('.db-acr').textContent === 'LIGNEOK');
      assertEqual(norm(row.querySelector('.db-chip').textContent), 'dépassé');
      click(row.querySelector('.db-chip'));
      assertEqual(tabOn(), 'conso');
      unload();
    });

    it('Écarts : attribué AE de l\'import face au total saisi dans les projets, par OPE, avec l\'écart ; les OPE égales sont comptées', async function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-A', N_OPE_LibelleOperation: 'Capteurs', Montant_attribue: 120000, Consomme_AE: 1000, totalCPConsomme: 500, Bailleur: ['L', 'InnovationS'] },
        { id: 2, N_OPE: 'OPE-B', Montant_attribue: 90000, Consomme_AE: 1000, totalCPConsomme: 500 },
        { id: 3, N_OPE: 'OPE-C', Montant_attribue: 0 }
      ];
      const projets = [
        p(1, 'ECART', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000 }),
        p(2, 'EGAL', 'en cours', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 90000 }),
        p(3, 'MANQUE', 'en cours', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 30000 })
      ];
      await load(projets, lignes);
      assertEqual(norm(btn().querySelector('.db-alerts-n').textContent), '0', 'le contrôle des écarts n\'entre pas dans le compte des alertes');
      click(btn());
      click(tabBtn('ecart'));
      assertEqual(tabOn(), 'ecart');
      assertEqual(norm(tabBtn('ecart').querySelector('.db-ptn').textContent), '2', 'une OPE différente + une sans montant importé');
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '20 000 €', 'écart cumulé des OPE différentes');
      const cardsText = cards().map(card => norm(card.textContent));
      assertEqual(cards().length, 2);
      assertIncludes(cardsText[0], 'OPE-A');
      assertIncludes(cardsText[0], 'Différente');
      assertIncludes(cardsText[0], '120 000 €');
      assertIncludes(cardsText[0], '100 000 €');
      assertIncludes(cardsText[0], 'UB Invest : 20 000 € de plus que les projets.', 'l\'écart dit en mots, de quel côté');
      assertFalse(/[+−]20 000/.test(cardsText[0]), 'jamais un signe seul');
      assertIncludes(cardsText[1], 'OPE-C');
      assertIncludes(cardsText[1], 'Montant OPE absent');
      assertIncludes(norm(drawer().textContent), 'OPE égales');
      unload();
    });

    // Audit R1 (23/12/2026) : « UB Invest (AE) » de l'onglet Écarts est le DERNIER ENVOI, pas la copie de Grist (Lignes_OPE.Montant_attribue). Exemple (données inventées) : OPE-2099-0038.
    const sent = (id, code, amount, extra) => Object.assign({ id, Lot: '2026-12-20T09:00:00Z', Programme: 'FARE', Projet: 'P' + id, Financeur: 'InnovationS', N_OPE: code, Ligne_budgetaire: 'CRB / SO', Montant_attribue: amount }, extra);
    it('Écarts : une OPE de Grist absente du dernier envoi est « Absente » (le mot du Contrôle) en ORANGE « à vérifier » (Antoine, 23/12/2026), sans montant UB Invest ni écart chiffré (exemple inventé OPE-2099-0038 : 24 490 dans Grist, 58 460 dans les projets)', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-2099-0038', Montant_attribue: 31000 }, { id: 2, N_OPE: 'OPE-2026-0001', Montant_attribue: 50000 }];
      const projets = [p(1, 'ALPHA', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 74000 }), p(2, 'BETA', 'en cours', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 50000 })];
      await load(projets, lignes, [sent(1, 'OPE-2026-0001', 50000)]);
      click(btn()); click(tabBtn('ecart'));
      assertEqual(norm(tabBtn('ecart').querySelector('.db-ptn').textContent), '1', 'une OPE absente est « à vérifier »');
      assertEqual(cards().length, 1);
      const text = norm(cards()[0].textContent);
      assertIncludes(text, 'OPE-2099-0038'); assertIncludes(text, 'Absente'); assertIncludes(text, 'cette OPE n\'est pas dans le dernier envoi d\'UB Invest');
      assertEqual((text.match(/absente/gi) || []).length, 1, 'la pastille le dit ; ni la valeur UB Invest (« — ») ni la note ne le répètent avec le même mot : ' + text);
      assertFalse(/43 000/.test(text), 'jamais l\'écart de −43 000 € que la copie de Grist faisait lire : ' + text);
      assertIncludes(text, 'Ligne OPE (Grist) : 31 000 €'); assertIncludes(text, '74 000 €');
      assertTrue(!!cards()[0].querySelector('.db-rk.is-mid'), 'une pastille orange (souci à vérifier), ni rouge ni grise');
      assertIncludes(norm(drawer().querySelector('.db-asv').textContent), '0 €', 'l\'écart cumulé ne compte pas cette OPE');
      assertEqual(norm(drawer().querySelector('.db-asr b').textContent), '1', 'OPE à vérifier');
      unload();
    });

    // « Signaler » (23/12/2026) : la même fenêtre que le Contrôle de gestion et Finance V2 (à qui, message à copier), sans aucune écriture.
    it('Écarts : « Signaler » sur une OPE absente ouvre la fenêtre du message (OPE, projet), copie au presse-papiers, n\'écrit RIEN ; Échap ferme la fenêtre seule ; si la copie échoue, la carte dit la raison et « Réessayer »', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-2099-0038', Montant_attribue: 31000 }, { id: 2, N_OPE: 'OPE-2026-0001', Montant_attribue: 50000 }];
      const projets = [p(1, 'ALPHA', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 74000 }), p(2, 'BETA', 'en cours', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 50000 })];
      await load(projets, lignes, [sent(1, 'OPE-2026-0001', 50000)]);
      click(btn()); click(tabBtn('ecart'));
      const button = () => cards()[0].querySelector('[data-db-signal]'), mail = () => document.getElementById('sg-mail'), real = window.CoreCopy.copyText, copied = [], writes = window.__TEST_CALLS__.length;
      const tick = () => new Promise(resolve => setTimeout(resolve, 0));
      let allow = true;
      window.CoreCopy.copyText = value => { copied.push(value); return Promise.resolve(allow); };
      try {
        assertEqual(norm(button().textContent), 'Signaler');
        click(button());
        assertTrue(!!mail(), 'la fenêtre du message s\'ouvre');
        assertIncludes(norm(mail().textContent), 'Signaler à la DR');
        assertIncludes(norm(mail().textContent), 'OPE-2099-0038'); assertIncludes(norm(mail().textContent), 'ALPHA');
        mail().querySelector('[data-sg-copy]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertFalse(!!mail(), 'Échap ferme la fenêtre du message');
        assertTrue(!document.getElementById('db-alerts').hidden, 'et laisse le tiroir des alertes ouvert');
        click(button()); mail().querySelector('[data-sg-copy]').click(); await tick(); await tick();
        assertEqual(copied.length, 1); assertIncludes(copied[0], 'OPE-2099-0038');
        assertFalse(!!mail(), 'copié : la fenêtre se ferme');
        assertIncludes(norm(cards()[0].textContent), '✓ Message copié (à la DR)');
        allow = false;
        click(button()); mail().querySelector('[data-sg-copy]').click(); await tick(); await tick();
        assertIncludes(norm(mail().textContent), 'Non copié'); assertIncludes(norm(cards()[0].textContent), '✕ Non copié');
        assertIncludes(norm(cards()[0].textContent), 'presse-papiers');
        assertEqual(norm(button().textContent), 'Réessayer', 'zéro impasse');
        mail().querySelector('[data-cp-close]').click();
        assertFalse(!!mail());
        assertEqual(window.__TEST_CALLS__.length, writes, 'aucun appel d\'écriture à Grist');
      } finally { window.CoreCopy.copyText = real; if (mail()) mail().remove(); unload(); }
    });

    it('Écarts : changer un montant dans le dernier envoi bouge l\'onglet comme le Contrôle de gestion (la ligne OPE de Grist n\'a pas bougé), et dit « Ligne OPE (Grist) » pour la copie', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-A', Montant_attribue: 100000 }];
      const projets = [p(1, 'ALPHA', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000 })];
      const attOf = () => window.ControlGestionLogic.compute({ dataset: P().getDataset(), lignes: window.CoreState.getTable('Lignes_OPE'), grands: P().state.grands, depenses: [], financeurs: P().state.financeurs, bailleur: {} }).units.find(unit => unit.codes.includes('OPE-A')).attO;
      await load(projets, lignes, [sent(1, 'OPE-A', 100000)]);
      click(btn()); click(tabBtn('ecart'));
      assertEqual(cards().length, 0, 'envoi = projets : rien à signaler');
      assertEqual(attOf(), 100000);
      unload();
      await load(projets, lignes, [sent(1, 'OPE-A', 120000)]);
      click(btn()); click(tabBtn('ecart'));
      assertEqual(cards().length, 1);
      const text = norm(cards()[0].textContent);
      assertIncludes(text, 'Différente'); assertIncludes(text, '120 000 €'); assertIncludes(text, 'UB Invest : 20 000 € de plus que les projets.');
      assertIncludes(text, 'Ligne OPE (Grist) : 100 000 €'); assertIncludes(text, 'Prendre UB Invest', 'le geste qui règle est nommé, au Contrôle de gestion (le bouton « Ouvrir le contrôle de gestion » est au-dessus de la liste)'); assertTrue(!!drawer().querySelector('[data-db-control-open]'), 'et le renvoi vers le Contrôle est là');
      assertEqual(attOf(), 120000, 'le Contrôle de gestion dit le même montant');
      assertEqual(norm(tabBtn('ecart').querySelector('.db-ptn').textContent), '1');
      assertIncludes(norm(drawer().querySelector('.db-aleg').textContent), 'dernier envoi d\'UB Invest');
      unload();
    });

    it('Écarts : une OPE avec du consommé et aucun attribué est signalée (import des montants incomplet ou attribution à saisir)', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-2023-0016', Montant_attribue: 0, totalCPConsomme: 37448, Consomme_AE: 40000 }, { id: 2, N_OPE: 'OPE-B', Montant_attribue: 500 }];
      const projets = [p(1, 'MANAGERIAL', 'Suposé cloturé sans information sur ...', { Ligne_OPE: ['L', 1] }), p(2, 'EGAL', 'en cours', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 500 })];
      await load(projets, lignes);
      click(btn());
      click(tabBtn('ecart'));
      assertEqual(cards().length, 1);
      assertIncludes(norm(cards()[0].textContent), 'Consommé sans attribué');
      assertIncludes(norm(cards()[0].textContent), 'CP 37 448 €');
      assertEqual(norm(tabBtn('ecart').querySelector('.db-ptn').textContent), '1');
      unload();
    });

    it('Écarts : sans aucun montant importé, le contrôle le dit au lieu de lister toutes les OPE', async function () {
      await load();
      click(btn());
      click(tabBtn('ecart'));
      assertIncludes(norm(drawer().textContent), 'Aucun montant UB Invest dans Lignes_OPE');
      assertEqual(cards().length, 0);
      assertEqual(norm(tabBtn('ecart').querySelector('.db-ptn').textContent), '0');
      unload();
    });

    it('le tiroir ne se rouvre pas tout seul à l\'ouverture suivante de la page', async function () {
      await load();
      click(btn());
      unload();
      await load();
      assertTrue(!drawer() || drawer().hidden);
      unload();
    });
  });
})();
