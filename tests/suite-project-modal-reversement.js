/**
 * Non-regression suite : reversement par OPE dans la modale projet (demande d'Antoine du 07/12/2026).
 *
 * Onglet « Budget et OPE » : sous « Installée chez » de chaque OPE, un bandeau dit à qui l'OPE est reversée et quelle part de son montant, puis les tranches de versement (70 % / 30 %
 * au-delà de 20 000 €) ; seulement avec une convention de reversement. Onglet « Convention » : sous chaque montant de partenaire, la ou les OPE qui lui reviennent (dès deux OPE) :
 * une OPE = un partenaire par défaut (proposé), « Partager avec une autre OPE » / « Une seule OPE » pour les autres cas.
 * Stockage (retour d'Antoine du 07/12, 14h) : SUR LA LIGNE OPE (`Lignes_OPE.Reverse_a_partenaire[_2]`, `Reversement_tranche_*`), créé par le widget, jamais dans `Projets`.
 * Le calcul lui-même est testé dans suite-ope-reversement.js ; ici, ce que l'utilisateur voit et ce qui part dans Grist.
 */
(function () {
  'use strict';

  const RV = () => window.OpeReversement;
  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const card = rank => modalEl().querySelector(`.cp-ope[data-ope-rank="${rank}"]`);
  const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
  const lineUpdates = () => calls('UpdateRecord').filter(call => call.table === 'Lignes_OPE');
  const flat = text => text.replace(/[\s  ]+/g, ' ').trim();
  const slot = rank => card(rank).querySelector('.cp-rv-slot');
  const strip = rank => card(rank).querySelector('.cp-rv[data-rv]');
  const stripText = rank => flat(strip(rank).textContent);
  const saveBar = rank => slot(rank).querySelector('[data-rv-save]');
  const trBlock = rank => slot(rank).querySelector('[data-tr]');
  const trRows = rank => Array.from(trBlock(rank).querySelectorAll('[data-tr-row]'));
  const trAmount = (rank, index) => trBlock(rank).querySelector(`[data-tr-amt="${index}"]`);
  const trDate = (rank, index) => trBlock(rank).querySelector(`[data-tr-date="${index}"]`);
  const assignSlot = index => modalEl().querySelectorAll('#cp-Convention_montant_partenaire_1, #cp-Convention_montant_partenaire_2')[index].closest('.cp-field').querySelector('.cp-assign');
  const amountLabel = index => modalEl().querySelector(`#cp-Convention_montant_partenaire_${index}`).closest('.cp-field').querySelector('label').textContent;
  const reversementColumns = () => calls('AddColumn').filter(call => call.table === 'Lignes_OPE' && RV().COLUMNS.includes(call.colId));
  const projectReversementKeys = fields => Object.keys(fields).filter(key => /Partenaire_s_reversement_OPE|Reverse_a_partenaire|Reversement_tranche/.test(key));

  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key}`);
    button.click();
  }
  // Ligne OPE n° `line` (OPE-2026-00n du jeu fictif) pour l'OPE `rank`.
  const pickLine = (rank, line) => pickRef(rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE', `OPE-2026-00${line}`, `OPE-2026-00${line}`);
  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  const setFin = (column, value) => {
    const input = modalEl().querySelector(`[data-fin="${column}"]`);
    assertTrue(!!input, `champ de montant ${column} introuvable`);
    setValue(input, String(value));
    fire(input, 'input');
  };
  const addOpe = () => { modalEl().querySelector('[data-ope-add]').click(); };
  const chip = (rank, value) => card(rank).querySelector(`.cp-chip-row [data-value="${value}"]`);
  const setAmount = (index, value) => { const input = modalEl().querySelector(`#cp-Convention_montant_partenaire_${index}`); setValue(input, String(value)); fire(input, 'input'); };
  const addPartner = name => pickRef('Partenaire_s_convention_reversement', name, name);
  const pick = (index, rank) => assignSlot(index).querySelector(`[data-assign-pick="${rank}"]`).click();
  const toggle = (index, rank) => assignSlot(index).querySelector(`[data-assign-toggle="${rank}"]`).click();
  const share = index => assignSlot(index).querySelector('[data-assign-share]').click();
  const single = index => assignSlot(index).querySelector('[data-assign-single]').click();
  const tickConvention = on => {
    const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
    checkbox.checked = on;
    fire(checkbox, 'change');
    ['cp-convention-notice', 'cp-convention-7030-notice'].forEach(id => document.getElementById(id)?.classList.add('cp-hidden'));
  };
  const setTranche = (rank, index, { amount, date }) => {
    if (amount !== undefined) { const input = trAmount(rank, index); setValue(input, String(amount)); fire(input, 'input'); }
    if (date !== undefined) { const input = trDate(rank, index); setValue(input, date); fire(input, 'input'); }
  };

  // Le CSS du widget n'est pas chargé par la page de test : un test de mise en page le pose le temps du test, avec la vraie police (Manrope, hébergée dans le dépôt : la mesure est
  // la même en local et sur la CI) ; sans cela scrollWidth / hauteur ne mesurent rien.
  async function withModalCss(run) {
    const style = document.createElement('style');
    style.textContent = (await Promise.all(['../css/fonts.css', '../style.css', '../kanban.css', '../css/creation-projet.css', '../css/date-input.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
    await document.fonts.ready;
    if (!document.fonts.check('700 13px Manrope')) throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée');
    try { await run(); } finally { style.remove(); }
  }
  // Un élément non affiché (onglet masqué) mesure 0 : « ne déborde pas » serait vrai pour rien ; on exige donc qu'il soit vraiment à l'écran.
  const noOverflow = (el, label) => {
    assertTrue(el.clientWidth > 0, `${label} n'est pas affiché (largeur 0) : le test ne mesurerait rien`);
    if (el.scrollWidth <= el.clientWidth + 1) return;
    const box = el.getBoundingClientRect();
    const out = Array.from(el.querySelectorAll('*')).filter(child => child.getBoundingClientRect().width && child.getBoundingClientRect().right > box.right + 1 && !child.classList.contains('cp-visually-hidden'))
      .slice(0, 4).map(child => `${child.tagName.toLowerCase()}.${child.className} +${Math.round(child.getBoundingClientRect().right - box.right)} px`);
    throw new Error(`${label} déborde : ${el.scrollWidth} > ${el.clientWidth} (${out.join(' ; ') || 'élément masqué hors cadre'})`);
  };
  const showTab = tab => modalEl()._setActiveTab(tab);
  const inside = (child, parent, label) => {
    const c = child.getBoundingClientRect(), p = parent.getBoundingClientRect();
    assertTrue(c.left >= p.left - 1 && c.right <= p.right + 1, `${label} sort de son cadre : ${Math.round(c.left)}–${Math.round(c.right)} pour ${Math.round(p.left)}–${Math.round(p.right)}`);
  };

  async function fillMinimalValidProject() {
    window.ProjectModal.open();
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(modalEl().querySelector('#cp-Projet'), 'Mon nouveau projet');
    setValue(modalEl().querySelector('#cp-Acronyme'), 'MNP');
    setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test');
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
    chip(1, 'Creation de ligne').click();
    setFin('c2026_M10_Fonctionnement', '1000');
  }
  // Un projet à 2 OPE avec convention, comme l'utilisateur le saisit : OPE 1 = 600 € de Fonctionnement, OPE 2 = 400 €, partenaire UBX pour 500 €. Aucune ligne OPE choisie.
  async function twoOpesWithPartner() {
    await loadFixtureState();
    await fillMinimalValidProject();
    setFin('c2026_M10_Fonctionnement', 600);
    addOpe();
    setFin('c2026_M10_Fonctionnement_2', 400);
    tickConvention(true);
    addPartner('UBX');
    setAmount(1, 500);
  }
  // Idem avec un second partenaire : CNRS pour 300 €.
  async function twoOpesTwoPartners() {
    await twoOpesWithPartner();
    addPartner('CNRS');
    setAmount(2, 300);
  }
  // Une OPE de 100 000 € de Fonctionnement, ligne OPE 1 choisie, UBX pour `amount` € : de quoi voir les tranches.
  async function oneOpeWithLine(amount) {
    await loadFixtureState();
    await fillMinimalValidProject();
    setFin('c2026_M10_Fonctionnement', 100000);
    pickLine(1, 1);
    tickConvention(true);
    addPartner('UBX');
    setAmount(1, amount);
  }
  // Ajoute à Projets (magasin du mock) les colonnes des OPE 2 à `upTo`, puis remplit la ligne `id`.
  async function giveProject(id, upTo, values) {
    const table = await window.grist.docApi.fetchTable('Projets');
    const at = table.id.indexOf(id);
    for (let rank = 2; rank <= upTo; rank += 1) {
      window.CoreOpes.createdColumnsOf(rank).forEach(col => { table[col] = table.id.map(() => (col.startsWith('Ligne_OPE') ? ['L'] : (/^c\d{4}_/.test(col) ? 0 : ''))); });
    }
    Object.entries(values || {}).forEach(([col, value]) => { table[col][at] = value; });
    window.__mockSetTable('Projets', table);
  }
  // Pose sur les lignes OPE (magasin du mock) les colonnes du reversement et les valeurs données : { idDeLigne: { colonne: valeur } }.
  async function giveLines(byId, columns) {
    const table = await window.grist.docApi.fetchTable('Lignes_OPE');
    (columns || RV().COLUMNS).forEach(col => { table[col] = table.id.map(() => null); });
    Object.entries(byId || {}).forEach(([id, values]) => Object.entries(values).forEach(([col, value]) => { table[col][table.id.indexOf(Number(id))] = value; }));
    window.__mockSetTable('Lignes_OPE', table);
  }
  const projectRecord = id => window.CoreState.getTable('Projets').find(p => p.id === id);
  const seconds = iso => Date.parse(`${iso}T00:00:00Z`) / 1000;
  // Projet 11 à deux OPE (lignes 1 et 2), convention UBX 500 € + CNRS 300 €, OPE 1 = 600 €, OPE 2 = 400 € de Fonctionnement.
  const projectEleven = extra => giveProject(11, 2, Object.assign({
    Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 500, Convention_montant_partenaire_2: 300,
    Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement: 600, c2026_M10_Fonctionnement_2: 400
  }, extra));
  const save = async () => { await modalEl().querySelector('[data-cp-save]').onclick(); };

  // ===========================================================================================================
  describe('Reversement par OPE — bandeau sous « Installée chez » (modale projet)', function () {
    it('sans convention de reversement : aucun bandeau, aucune affectation, libellés d\'origine', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      addOpe();
      [1, 2].forEach(rank => assertTrue(slot(rank).hidden, `OPE ${rank} : pas de bandeau sans convention`));
      assertTrue(assignSlot(0).hidden, 'rien à affecter sans convention');
      assertEqual(amountLabel(1), 'Montant partenaire 1');
    });

    it('le bandeau est la dernière ligne de la carte, juste sous « Installée chez », et reste dans la carte', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      assertFalse(slot(1).hidden);
      assertTrue(card(1).contains(slot(1)));
      const fields = Array.from(slot(1).parentElement.children);
      const before = fields[fields.indexOf(slot(1)) - 1];
      assertIncludes(flat(before.textContent), 'Installée chez', 'le bandeau suit « Installée chez »');
    });

    it('convention cochée sans partenaire : bandeau orange « Aucun partenaire » avec « Choisir », qui ouvre l\'onglet Convention sur le champ des partenaires', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      assertTrue(strip(1).classList.contains('is-issue'), 'orange = souci');
      assertIncludes(stripText(1), 'Aucun partenaire');
      const go = strip(1).querySelector('[data-rv-go="partners"]');
      assertEqual(go.textContent, 'Choisir');
      go.click();
      assertEqual(modalEl().dataset.activeTab, 'conventions');
      assertTrue(modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"]').classList.contains('cp-flash'), 'le champ clignote un instant');
    });

    it('une seule OPE : tous les partenaires de la convention en relèvent, sans rien affecter, avec leur montant et le % de l\'OPE', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 600);
      assertFalse(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'Reversée à');
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '600');
      assertIncludes(stripText(1), '60 %');
      assertTrue(assignSlot(0).hidden, 'avec une seule OPE, rien à affecter');
    });

    it('le % et le montant suivent la saisie (budget de l\'OPE, montant du partenaire)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 600);
      assertIncludes(stripText(1), '60 %');
      setAmount(1, 250);
      assertIncludes(stripText(1), '25 %');
      setFin('c2027_M20_Investissement', 1000); // l'OPE vaut maintenant 2 000 € (toutes natures, toutes années)
      assertIncludes(stripText(1), '13 %', '250 ÷ 2 000 = 12,5 % arrondi');
    });

    it('un partenaire à qui on reverse plus que l\'OPE ne vaut : bandeau orange « dépasse l\'OPE »', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 1500);
      assertTrue(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'dépasse l’OPE');
      assertIncludes(stripText(1), '150 %');
    });

    it('le nom complet du partenaire est dans l\'infobulle, l\'acronyme dans le bandeau ; un nom très long ne fait pas déborder le bandeau (CSS réel)', async function () {
      await loadFixtureState();
      const etab = window.CoreState.getTable('Etablissements').find(row => row.id === 1);
      etab.Acronyme = 'UNIVERSITE-DE-BORDEAUX-MONTAIGNE-ET-PARTENAIRES-ASSOCIES-DU-GRAND-SUD-OUEST';
      await fillMinimalValidProject();
      tickConvention(true);
      addPartner(etab.Acronyme);
      setAmount(1, 600);
      const chipEl = strip(1).querySelector('.cp-rv-chip');
      assertIncludes(chipEl.title, 'Université de Bordeaux');
      await withModalCss(async () => {
        showTab('budget');
        noOverflow(strip(1), 'le bandeau');
        inside(slot(1), card(1), 'le bloc du reversement');
        inside(chipEl, strip(1), 'la puce du partenaire');
      });
    });

    it('bulle d\'aide « ? » sur « Reversée à » : la description de la colonne de la ligne OPE, sinon celle du widget', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      const icon = strip(1).querySelector('.help-icon');
      assertTrue(!!icon, 'icône « ? »');
      assertEqual(icon.dataset.helpText, RV().HELP);
    });

    it('un partenaire à reverser sans ligne OPE choisie : bandeau orange « Non enregistré » avec « Choisir », qui mène au champ de la ligne ; avec la ligne, il disparaît', async function () {
      await twoOpesTwoPartners(); // proposé : UBX → OPE 1, CNRS → OPE 2
      assertFalse(saveBar(1).hidden, 'rien ne peut s\'inscrire sans ligne');
      assertIncludes(flat(saveBar(1).textContent), 'Non enregistré');
      assertTrue(saveBar(1).classList.contains('is-issue'), 'orange = souci');
      assertEqual(saveBar(1).querySelector('[data-rv-go]').textContent, 'Choisir');
      saveBar(1).querySelector('[data-rv-go]').click();
      assertTrue(card(1).querySelector('.cp-field.cp-flash, .cp-flash') !== null, 'le champ de la ligne clignote');
      pickLine(1, 1);
      assertTrue(saveBar(1).hidden, 'ligne choisie : plus d\'avertissement');
      assertFalse(saveBar(2).hidden, 'l\'OPE 2 n\'a toujours pas de ligne');
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — affectation dans l\'onglet Convention : une OPE = un partenaire par défaut', function () {
    it('deux OPE, deux partenaires, rien d\'affecté : le partenaire 1 reçoit l\'OPE 1 et le partenaire 2 l\'OPE 2, proposé en bleu « Proposé : à enregistrer »', async function () {
      await twoOpesTwoPartners();
      assertIncludes(stripText(1), 'UBX');
      assertFalse(stripText(1).includes('CNRS'));
      assertIncludes(stripText(1), '83 %', '500 ÷ 600');
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '75 %', '300 ÷ 400');
      assertFalse(strip(1).classList.contains('is-issue'), 'proposé : rien d\'orange');
      [0, 1].forEach(index => {
        assertTrue(!!assignSlot(index).querySelector('.cp-assign-prop'), `partenaire ${index + 1} : « Proposé »`);
        assertIncludes(flat(assignSlot(index).textContent), 'Proposé : à enregistrer');
        assertFalse(assignSlot(index).classList.contains('is-issue'));
      });
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="1"]').getAttribute('aria-checked'), 'true');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'false');
      assertEqual(assignSlot(1).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'true');
      assertEqual(amountLabel(1), 'Montant partenaire 1 · UBX');
      assertEqual(amountLabel(2), 'Montant partenaire 2 · CNRS');
    });

    it('une seule OPE : rien à proposer ni à affecter ; un seul partenaire pour deux OPE : rien de deviné, « À affecter » orange partout', async function () {
      await twoOpesWithPartner();
      [1, 2].forEach(rank => {
        assertTrue(strip(rank).classList.contains('is-issue'), `OPE ${rank} orange`);
        assertIncludes(stripText(rank), 'Partenaire à affecter');
        assertEqual(strip(rank).querySelector('[data-rv-go]').textContent, 'Affecter');
      });
      assertFalse(assignSlot(0).hidden);
      assertTrue(assignSlot(0).classList.contains('is-issue'));
      assertIncludes(flat(assignSlot(0).textContent), 'À affecter');
      assertEqual(assignSlot(0).querySelector('.cp-assign-prop'), null, 'rien n\'est proposé');
      assertEqual(amountLabel(1), 'Montant partenaire 1 · UBX', 'le partenaire est nommé (la position 1 / 2 ne le disait pas)');
      assertEqual(assignSlot(0).querySelectorAll('[data-assign-pick]').length, 2, 'une puce par OPE');
      assertTrue(assignSlot(1).hidden, 'pas de partenaire 2 : rien à affecter');
    });

    it('« Affecter » ouvre l\'onglet Convention sur les puces à régler', async function () {
      await twoOpesWithPartner();
      strip(1).querySelector('[data-rv-go="assign"]').click();
      assertEqual(modalEl().dataset.activeTab, 'conventions');
      assertTrue(assignSlot(0).classList.contains('cp-flash'));
    });

    it('affecter UBX à l\'OPE 1 : son bandeau montre UBX, 500 € et 83 % ; l\'OPE 2 ne reçoit rien ; plus rien d\'orange ni de proposé', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      assertFalse(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '500');
      assertIncludes(stripText(1), '83 %', '500 ÷ 600');
      assertIncludes(stripText(2), 'Rien reversé depuis cette OPE');
      assertFalse(strip(2).classList.contains('is-issue'), 'un partenaire affecté ailleurs n\'est pas un souci pour l\'OPE 2');
      assertFalse(assignSlot(0).classList.contains('is-issue'));
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="1"]').getAttribute('aria-checked'), 'true');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'false');
      assertEqual(assignSlot(0).querySelector('.cp-assign-prop'), null, 'choisi : plus proposé');
    });

    it('le choix d\'une OPE est unique par défaut : en choisir une autre déplace le partenaire (il n\'est jamais sur deux OPE sans l\'avoir demandé)', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      pick(0, 2);
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="1"]').getAttribute('aria-checked'), 'false');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'true');
      assertIncludes(stripText(2), 'UBX');
      assertIncludes(stripText(1), 'Rien reversé depuis cette OPE');
      assertFalse(stripText(2).includes('≈'), 'pas de partage');
    });

    it('corriger la proposition : le partenaire 1 passe sur l\'OPE 2, qui reçoit alors deux partenaires (une OPE, deux partenaires) ; l\'OPE 1 n\'en reçoit plus', async function () {
      await twoOpesTwoPartners();
      pick(0, 2);
      assertIncludes(stripText(2), 'UBX');
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '200 %', '(500 + 300) ÷ 400 : dépasse l\'OPE, à voir');
      assertTrue(strip(2).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'Rien reversé depuis cette OPE');
      assertIncludes(flat(assignSlot(0).textContent), 'avec CNRS', 'la puce dit avec qui l\'OPE est partagée');
      assertIncludes(flat(assignSlot(1).textContent), 'avec UBX');
    });

    it('« + Partager avec une autre OPE » : le partenaire passe en puces à bascule, peut recevoir plusieurs OPE, son montant est réparti au prorata du Fonctionnement, signalé par « ≈ »', async function () {
      await twoOpesWithPartner(); // Fonctionnement 600 + 400 = 1 000 ; UBX = 500 €
      pick(0, 1);
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle]'), null, 'par défaut : puces à choix unique');
      assertEqual(assignSlot(0).querySelector('[data-assign-share]').textContent, '+ Partager avec une autre OPE');
      share(0);
      assertEqual(assignSlot(0).querySelectorAll('[data-assign-toggle]').length, 2, 'une puce à bascule par OPE');
      assertEqual(assignSlot(0).querySelector('[data-assign-single]').textContent, 'Une seule OPE');
      toggle(0, 2);
      assertIncludes(stripText(1), '≈');
      assertIncludes(stripText(1), '300', '500 × 600 ÷ 1 000');
      assertIncludes(stripText(2), '200', '500 × 400 ÷ 1 000');
      assertIncludes(stripText(1), '50 %', '300 ÷ 600');
      assertIncludes(stripText(2), '50 %', '200 ÷ 400');
      assertIncludes(flat(assignSlot(0).textContent), '≈ réparti au prorata du Fonctionnement');
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle="1"]').getAttribute('aria-pressed'), 'true');
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle="2"]').getAttribute('aria-pressed'), 'true');
    });

    it('en mode partage, la dernière OPE du partenaire ne se retire pas (il en faut au moins une) ; une autre se retire', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      share(0);
      toggle(0, 1);
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle="1"]').getAttribute('aria-pressed'), 'true', 'seule OPE du partenaire : elle reste');
      toggle(0, 2);
      toggle(0, 1);
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle="1"]').getAttribute('aria-pressed'), 'false');
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle="2"]').getAttribute('aria-pressed'), 'true');
    });

    it('« Une seule OPE » ramène le partenaire à sa première OPE et repasse aux puces à choix unique', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      share(0);
      toggle(0, 2);
      single(0);
      assertEqual(assignSlot(0).querySelector('[data-assign-toggle]'), null, 'retour au cas général');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="1"]').getAttribute('aria-checked'), 'true');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'false');
      assertFalse(stripText(1).includes('≈'));
      assertIncludes(stripText(2), 'Rien reversé depuis cette OPE');
    });

    it('le clavier suit : après un clic sur une puce, le focus reste sur elle (la zone est réécrite, le focus ne se perd pas)', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      assertTrue(document.activeElement === assignSlot(0).querySelector('[data-assign-pick="1"]'), 'focus sur la puce choisie');
      share(0);
      assertTrue(document.activeElement === assignSlot(0).querySelector('[data-assign-single]'), 'focus sur « Une seule OPE »');
    });

    it('deux partenaires : chacun a ses OPE, nommé dans le libellé de son montant', async function () {
      await twoOpesTwoPartners();
      assertEqual(amountLabel(2), 'Montant partenaire 2 · CNRS');
      pick(0, 1);
      pick(1, 2);
      assertIncludes(stripText(1), 'UBX');
      assertFalse(stripText(1).includes('CNRS'));
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '75 %', '300 ÷ 400');
    });

    it('retirer un partenaire de la convention le retire de ses OPE et des bandeaux', async function () {
      await twoOpesTwoPartners();
      pick(0, 1);
      pick(1, 2);
      modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"] [data-remove="1"]').click();
      assertFalse(stripText(1).includes('UBX'));
      // CNRS est devenu le partenaire 1 : plus d'OPE, à affecter de nouveau.
      assertEqual(amountLabel(1), 'Montant partenaire 1 · CNRS');
      assertIncludes(stripText(2), 'CNRS');
    });

    it('retirer l\'OPE 2 : le partenaire affecté à l\'OPE 3 passe à l\'OPE 2 avec ses montants, sans être perdu', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 600);
      addOpe();
      setFin('c2026_M10_Fonctionnement_2', 100);
      addOpe();
      setFin('c2026_M10_Fonctionnement_3', 400);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 200);
      pick(0, 3);
      assertIncludes(stripText(3), '50 %', '200 ÷ 400');
      card(2).querySelector('.cp-ope-del').click();
      const confirm = card(2).querySelector('[data-ope-confirm-go]');
      if (confirm) confirm.click();
      assertEqual(modalEl().querySelectorAll('.cp-ope').length, 2);
      assertIncludes(stripText(2), 'UBX', 'l\'ancienne OPE 3 est devenue l\'OPE 2 et garde son partenaire');
      assertIncludes(stripText(2), '50 %');
      assertEqual(assignSlot(0).querySelectorAll('[data-assign-pick]').length, 2);
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'true');
    });

    it('bulle d\'aide « ? » sur « OPE reversée »', async function () {
      await twoOpesWithPartner();
      assertEqual(assignSlot(0).querySelector('.help-icon').dataset.helpText, RV().HELP);
    });

    it('décocher la convention cache les bandeaux et les affectations, mais garde ce qui a été choisi si on la recoche', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      tickConvention(false);
      assertTrue(slot(1).hidden);
      tickConvention(true);
      assertIncludes(stripText(1), 'UBX');
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — tranches de versement (70 % puis 30 % au-delà de 20 000 €)', function () {
    it('convention de plus de 20 000 € : deux tranches proposées, 70 % et 30 % de ce que l\'OPE reverse, à verser', async function () {
      await oneOpeWithLine(90000);
      assertFalse(trBlock(1).hidden);
      const rows = trRows(1);
      assertEqual(rows.length, 2);
      assertIncludes(flat(rows[0].textContent), 'Tranche 1 · 70 %');
      assertIncludes(flat(rows[1].textContent), 'Tranche 2 · 30 %');
      assertEqual(trAmount(1, 0).value, '63000');
      assertEqual(trAmount(1, 1).value, '27000');
      assertIncludes(flat(rows[0].textContent), 'à verser');
      assertFalse(trAmount(1, 0).classList.contains('is-modified'), 'proposé par la règle : pas de couleur');
      assertTrue(trBlock(1).querySelector('[data-tr-warn]').hidden, 'les tranches couvrent le montant reversé');
      assertFalse(trBlock(1).classList.contains('is-issue'));
    });

    it('convention de 20 000 € ou moins : un versement unique de 100 %', async function () {
      await oneOpeWithLine(9000);
      assertEqual(trRows(1).length, 1);
      assertIncludes(flat(trRows(1)[0].textContent), 'Versement unique · 100 %');
      assertEqual(trAmount(1, 0).value, '9000');
    });

    it('le seuil suit le montant de la convention : en passant au-dessus de 20 000 € les tranches deviennent deux', async function () {
      await oneOpeWithLine(9000);
      setAmount(1, 30000);
      assertEqual(trRows(1).length, 2);
      assertEqual(trAmount(1, 0).value, '21000');
      setAmount(1, 20000);
      assertEqual(trRows(1).length, 1, '20 000 € pile : une seule fois');
    });

    it('rien d\'affiché sans partenaire reversé depuis l\'OPE, ni sans ligne OPE choisie (l\'avertissement « Non enregistré » prend le relais)', async function () {
      await twoOpesWithPartner();
      pick(0, 1);
      assertTrue(trBlock(1).hidden, 'sans ligne choisie : pas de tranches');
      assertFalse(saveBar(1).hidden);
      pickLine(1, 1);
      assertTrue(saveBar(1).hidden);
      pick(0, 2);
      assertTrue(trBlock(1).hidden, 'OPE 1 : aucun partenaire reversé : rien à verser');
      assertEqual(modalEl().querySelectorAll('[data-tr]:not([hidden])').length, 0);
    });

    it('montant corrigé : le champ passe en bleu (modifié) et un avertissement orange dit que les tranches ne couvrent plus le montant reversé', async function () {
      await oneOpeWithLine(90000);
      setTranche(1, 0, { amount: 50000 });
      assertTrue(trAmount(1, 0).classList.contains('is-modified'), 'bleu = modifié');
      assertFalse(trAmount(1, 1).classList.contains('is-modified'));
      assertTrue(trBlock(1).classList.contains('is-issue'), 'orange = souci');
      const warn = trBlock(1).querySelector('[data-tr-warn]');
      assertFalse(warn.hidden);
      assertIncludes(flat(warn.textContent), 'Les tranches font');
      assertIncludes(flat(warn.textContent), 'au lieu de');
      setTranche(1, 1, { amount: 40000 });
      assertTrue(trBlock(1).querySelector('[data-tr-warn]').hidden, '50 000 + 40 000 = 90 000 : couvert');
      assertFalse(trBlock(1).classList.contains('is-issue'));
    });

    it('la frappe n\'est pas coupée : le champ du montant garde son élément, son focus et sa valeur quand le calcul se rafraîchit', async function () {
      await oneOpeWithLine(90000);
      const input = trAmount(1, 0);
      input.focus();
      setValue(input, '5');
      fire(input, 'input');
      setFin('c2026_M10_Fonctionnement', 100001); // un autre champ : tout le bloc se recalcule
      assertTrue(trAmount(1, 0) === input, 'le même élément');
      assertEqual(input.value, '5', 'la valeur en cours de frappe n\'est pas réécrite');
      assertTrue(document.activeElement === input, 'le focus reste');
    });

    it('une date de versement : la tranche passe à « versée » ; vider la date la remet « à verser »', async function () {
      await oneOpeWithLine(90000);
      setTranche(1, 0, { date: '2027-03-15' });
      assertIncludes(flat(trRows(1)[0].textContent), 'versée');
      assertFalse(flat(trRows(1)[0].textContent).includes('à verser'));
      assertIncludes(flat(trRows(1)[1].textContent), 'à verser');
      assertEqual(dateIso(trDate(1, 0)), '2027-03-15');
      assertTrue(trDate(1, 0).value.indexOf('15/03/2027') === 0, 'jj/mm/aaaa, jamais mm/jj');
      setTranche(1, 0, { date: '' });
      assertIncludes(flat(trRows(1)[0].textContent), 'à verser');
    });

    it('une date à moitié tapée bloque l\'enregistrement et dit laquelle ; rien n\'est écrit', async function () {
      await oneOpeWithLine(90000);
      trDate(1, 1).value = '19/11';
      fire(trDate(1, 1), 'input');
      await save();
      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'Date de versement non valide');
      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'tranche 2, OPE 1');
      assertEqual(calls('AddRecord').length, 0, 'projet non enregistré');
      assertEqual(lineUpdates().length, 0);
      assertEqual(modalEl().dataset.activeTab, 'budget');
    });

    it('chaque OPE a ses tranches : la proposition d\'une OPE ne se mélange pas à celle d\'une autre', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      pickLine(2, 2);
      setAmount(1, 30000);
      setFin('c2026_M10_Fonctionnement', 40000);
      setFin('c2026_M10_Fonctionnement_2', 10000);
      assertEqual(trRows(1).length, 2);
      assertEqual(trAmount(1, 0).value, '21000', 'OPE 1 : 70 % de 30 000');
      assertEqual(trRows(2).length, 2, 'la convention (30 300 €) dépasse 20 000 € : les deux OPE ont deux tranches');
      assertEqual(trAmount(2, 0).value, '210', 'OPE 2 : 70 % de 300');
      setTranche(1, 0, { amount: 1 });
      assertEqual(trAmount(2, 0).value, '210', 'l\'autre OPE n\'a pas bougé');
      assertFalse(trAmount(2, 0).classList.contains('is-modified'));
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — enregistrement sur la ligne OPE et colonnes créées par le widget', function () {
    it('projet à une seule OPE sans ligne choisie : aucune colonne créée, rien écrit dans les lignes OPE (comportement d\'avant inchangé)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 500);
      await save();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertEqual(reversementColumns().length, 0);
      assertEqual(lineUpdates().length, 0);
      assertEqual(calls('AddRecord').length, 1);
    });

    it('le projet ne reçoit plus aucune colonne de reversement : le partenaire se range sur la ligne OPE, jamais dans Projets', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      pickLine(2, 2);
      await save();
      const fields = calls('AddRecord')[0].fields;
      assertDeepEqual(projectReversementKeys(fields), [], 'aucune colonne Partenaire_s_reversement_OPE* ni Reverse_a_partenaire* dans Projets');
      assertTrue(calls('AddColumn').every(call => call.table !== 'Projets' || call.colId.indexOf('Partenaire_s_reversement') !== 0), 'aucune colonne créée dans Projets pour ça');
    });

    it('sans convention de reversement : jamais de colonne ni d\'écriture, même avec des affectations faites puis la convention décochée', async function () {
      await twoOpesWithPartner();
      pickLine(1, 1);
      pick(0, 1);
      tickConvention(false);
      await save();
      assertEqual(reversementColumns().length, 0);
      assertEqual(lineUpdates().length, 0);
    });

    it('deux OPE, deux partenaires, lignes choisies : colonnes créées dans Lignes_OPE AVANT l\'écriture (Ref → Etablissements, colonne affichée Acronyme, bulle), un partenaire sur chaque ligne', async function () {
      await twoOpesTwoPartners(); // proposé : UBX → OPE 1, CNRS → OPE 2
      pickLine(1, 1);
      pickLine(2, 2);
      const defs = [];
      const ensure = window.CoreGrist.ensureColumns;
      window.CoreGrist.ensureColumns = async (table, columns) => { defs.push(...columns.map(col => Object.assign({ table }, col))); return ensure.call(window.CoreGrist, table, columns); };
      try {
        await save();
      } finally {
        window.CoreGrist.ensureColumns = ensure;
      }
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertDeepEqual(reversementColumns().map(call => call.colId), ['Reverse_a_partenaire'], 'une colonne suffit : un partenaire par ligne, la seconde et les tranches ne servent pas');
      const wanted = defs.filter(def => RV().COLUMNS.includes(def.id));
      assertEqual(wanted.length, 1);
      assertEqual(wanted[0].table, 'Lignes_OPE');
      assertEqual(wanted[0].type, 'Ref:Etablissements', 'une référence, jamais du texte');
      assertEqual(wanted[0].isFormula, false, 'jamais une colonne calculée : le widget l\'écrit');
      assertDeepEqual(wanted[0].display, { column: 'Acronyme' }, 'sans colonne affichée, Grist montrerait des numéros de ligne');
      assertEqual(wanted[0].description, RV().HELP, 'Description pour la bulle d\'aide');
      assertEqual(reversementColumns()[0].colInfo.type, 'Ref:Etablissements');
      const order = window.__TEST_CALLS__.map(call => call.type + ':' + call.table);
      assertTrue(order.lastIndexOf('AddColumn:Lignes_OPE') < order.indexOf('UpdateRecord:Lignes_OPE'), 'colonnes créées avant l\'écriture');
      assertTrue(order.indexOf('AddRecord:Projets') < order.indexOf('UpdateRecord:Lignes_OPE'), 'le projet est enregistré d\'abord');
      assertEqual(lineUpdates().length, 2);
      assertDeepEqual(lineUpdates().map(call => [call.id, call.fields.Reverse_a_partenaire]), [[1, 1], [2, 2]], 'UBX sur la ligne 1, CNRS sur la ligne 2');
    });

    it('une OPE, deux partenaires : les deux colonnes de la ligne sont créées et remplies', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickLine(1, 1);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 500);
      addPartner('CNRS');
      setAmount(2, 300);
      await save();
      assertDeepEqual(reversementColumns().map(call => call.colId), ['Reverse_a_partenaire', 'Reverse_a_partenaire_2']);
      assertEqual(lineUpdates().length, 1);
      assertEqual(lineUpdates()[0].fields.Reverse_a_partenaire, 1);
      assertEqual(lineUpdates()[0].fields.Reverse_a_partenaire_2, 2);
    });

    it('un partenaire sur deux OPE : le même établissement est inscrit sur les deux lignes', async function () {
      await twoOpesWithPartner();
      pickLine(1, 1);
      pickLine(2, 2);
      pick(0, 1);
      share(0);
      toggle(0, 2);
      await save();
      assertDeepEqual(lineUpdates().map(call => [call.id, call.fields.Reverse_a_partenaire]), [[1, 1], [2, 1]]);
    });

    it('sans ligne OPE choisie : rien n\'est écrit ni créé pour cette OPE (l\'avertissement l\'a dit) ; l\'OPE qui a sa ligne est écrite', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      await save();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertDeepEqual(lineUpdates().map(call => call.id), [1], 'seule la ligne choisie');
    });

    it('seuls les partenaires encore dans la convention sont inscrits', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      pickLine(2, 2);
      pick(0, 1);
      pick(1, 1);
      modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"] [data-remove="2"]').click();
      await save();
      assertDeepEqual(lineUpdates().map(call => [call.id, call.fields.Reverse_a_partenaire, call.fields.Reverse_a_partenaire_2]), [[1, 1, undefined]], 'CNRS retiré de la convention : jamais inscrit');
    });

    it('tranches : montant corrigé et date de versement créent les colonnes de tranches (Numeric, Date, bulle) et s\'écrivent sur la ligne ; le partenaire aussi', async function () {
      await oneOpeWithLine(90000);
      setTranche(1, 0, { amount: 60000, date: '2027-03-15' });
      const defs = [];
      const ensure = window.CoreGrist.ensureColumns;
      window.CoreGrist.ensureColumns = async (table, columns) => { defs.push(...columns.map(col => Object.assign({ table }, col))); return ensure.call(window.CoreGrist, table, columns); };
      try {
        await save();
      } finally {
        window.CoreGrist.ensureColumns = ensure;
      }
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      const byId = Object.fromEntries(defs.map(def => [def.id, def]));
      assertEqual(byId.Reversement_tranche_1_montant.type, 'Numeric');
      assertEqual(byId.Reversement_tranche_1_date.type, 'Date');
      assertEqual(byId.Reversement_tranche_1_montant.description, RV().HELP_TRANCHES);
      assertEqual(byId.Reverse_a_partenaire.type, 'Ref:Etablissements');
      assertEqual(byId.Reversement_tranche_2_montant, undefined, 'tranche 2 non utilisée : colonne non créée');
      const update = lineUpdates()[0];
      assertEqual(update.id, 1);
      assertEqual(update.fields.Reverse_a_partenaire, 1);
      assertEqual(update.fields.Reversement_tranche_1_montant, 60000);
      assertEqual(update.fields.Reversement_tranche_1_date, seconds('2027-03-15'));
      assertEqual(update.fields.Reversement_tranche_2_montant, undefined, 'colonne inexistante : jamais écrite');
    });

    it('tranche versée sans montant corrigé : le montant que la règle proposait est figé avec la date', async function () {
      await oneOpeWithLine(90000);
      setTranche(1, 1, { date: '2027-09-01' });
      await save();
      const fields = lineUpdates()[0].fields;
      assertEqual(fields.Reversement_tranche_2_montant, 27000);
      assertEqual(fields.Reversement_tranche_2_date, seconds('2027-09-01'));
      assertEqual(fields.Reversement_tranche_1_montant, undefined, 'tranche 1 : ni corrigée ni versée, rien de stocké');
    });

    it('les montants de l\'import UB Invest ne sont jamais écrits : seules les colonnes du reversement partent dans la ligne OPE', async function () {
      await oneOpeWithLine(90000);
      setTranche(1, 0, { amount: 60000, date: '2027-03-15' });
      await save();
      lineUpdates().forEach(call => Object.keys(call.fields).forEach(key => assertTrue(RV().COLUMNS.includes(key), `colonne inattendue écrite dans Lignes_OPE : ${key}`)));
    });

    it('colonnes déjà là : rien n\'est recréé, et une ligne dont rien ne change n\'est pas réécrite', async function () {
      await giveLines({ 1: { Reverse_a_partenaire: 1 }, 2: { Reverse_a_partenaire: 2 } });
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      await save();
      assertEqual(reversementColumns().length, 0, 'aucune colonne à créer');
      assertEqual(lineUpdates().length, 0, 'rien n\'a changé : les lignes OPE ne sont pas réécrites');
    });

    it('ouverture d\'un projet déjà affecté : les puces, les bandeaux et les tranches reprennent ce que la ligne OPE porte', async function () {
      await giveLines({
        1: { Reverse_a_partenaire: 1, Reversement_tranche_1_montant: 360, Reversement_tranche_1_date: seconds('2027-03-15') },
        2: { Reverse_a_partenaire: 2 }
      });
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '83 %');
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '75 %');
      assertEqual(assignSlot(0).querySelector('[data-assign-pick="1"]').getAttribute('aria-checked'), 'true');
      assertEqual(assignSlot(1).querySelector('[data-assign-pick="2"]').getAttribute('aria-checked'), 'true');
      assertEqual(assignSlot(0).querySelector('.cp-assign-prop'), null, 'déjà enregistré : plus proposé');
      assertEqual(trRows(1).length, 1, '800 € de convention : un versement unique');
      assertEqual(trAmount(1, 0).value, '360', 'le montant stocké (corrigé) l\'emporte sur la règle (500)');
      assertTrue(trAmount(1, 0).classList.contains('is-modified'));
      assertEqual(dateIso(trDate(1, 0)), '2027-03-15');
      assertIncludes(flat(trRows(1)[0].textContent), 'versée');
    });

    it('projet existant sans rien d\'inscrit : l\'affectation « une OPE = un partenaire » est proposée puis inscrite à l\'enregistrement', async function () {
      await giveLines({});
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertTrue(!!assignSlot(0).querySelector('.cp-assign-prop'), 'proposé');
      await save();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertDeepEqual(lineUpdates().map(call => [call.id, call.fields.Reverse_a_partenaire]), [[1, 1], [2, 2]]);
      const stored = await window.grist.docApi.fetchTable('Lignes_OPE');
      assertEqual(stored.Reverse_a_partenaire[stored.id.indexOf(1)], 1, 'la ligne OPE porte maintenant le partenaire');
    });

    it('rouvrir un autre projet n\'hérite d\'aucune tranche ni d\'aucun partenaire du précédent', async function () {
      await giveLines({ 1: { Reverse_a_partenaire: 1, Reversement_tranche_1_montant: 360, Reversement_tranche_1_date: seconds('2027-03-15') }, 2: { Reverse_a_partenaire: 2 } });
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertEqual(dateIso(trDate(1, 0)), '2027-03-15');
      window.ProjectModal.open();
      tickConvention(true);
      assertIncludes(stripText(1), 'Aucun partenaire', 'projet neuf : aucun partenaire hérité');
      setFin('c2026_M10_Fonctionnement', 100000);
      pickLine(1, 3);
      addPartner('UBX');
      setAmount(1, 90000);
      assertEqual(dateIso(trDate(1, 0)), '', 'aucune date du projet précédent');
      assertEqual(trAmount(1, 0).value, '63000', 'ni montant corrigé : la règle');
      assertFalse(trAmount(1, 0).classList.contains('is-modified'));
    });

    it('changer de ligne OPE reprend les tranches de la nouvelle ligne (une date de versement appartient à sa ligne)', async function () {
      await giveLines({ 1: { Reverse_a_partenaire: 1, Reversement_tranche_1_montant: 360, Reversement_tranche_1_date: seconds('2027-03-15') } });
      await projectEleven({ Convention_montant_partenaire_2: 0 });
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertEqual(dateIso(trDate(1, 0)), '2027-03-15');
      pickLine(1, 3);
      assertEqual(dateIso(trDate(1, 0)), '', 'la ligne 3 n\'a rien reçu');
      assertEqual(trAmount(1, 0).value, '500', 'montant proposé par la règle');
    });

    it('retirer l\'OPE 2 d\'un projet existant ne touche pas sa ligne OPE (le reversement reste à elle) et n\'écrit plus rien pour ce rang', async function () {
      await giveLines({ 1: { Reverse_a_partenaire: 1 }, 2: { Reverse_a_partenaire: 2 } });
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      card(2).querySelector('.cp-ope-del').click();
      const confirm = card(2).querySelector('[data-ope-confirm-go]');
      if (confirm) confirm.click();
      setFin('c2026_M10_Fonctionnement', 1000);
      await save();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertTrue(lineUpdates().every(call => call.id !== 2), 'la ligne de l\'OPE retirée n\'est pas réécrite');
    });

    it('au chargement et à l\'ouverture de la modale, aucune colonne n\'est créée ni écrite : seul un enregistrement depuis la modale, avec une valeur à inscrire, en crée', async function () {
      await projectEleven();
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      pickLine(1, 1);
      pick(0, 2);
      setTranche(1, 0, { amount: 1 });
      assertEqual(calls('AddColumn').filter(call => call.table === 'Lignes_OPE').length, 0, 'ouvrir et manipuler la modale ne crée rien dans Lignes_OPE');
      assertEqual(lineUpdates().length, 0);
      assertEqual(calls('AddColumn').filter(call => RV().COLUMNS.includes(call.colId)).length, 0);
    });

    it('un projet ancien sans ces colonnes s\'ouvre et s\'enregistre sans erreur, sans écrire une colonne que Grist ne connaît pas', async function () {
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      setValue(modalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que l'enregistrement part
      await save();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertEqual(projectReversementKeys(calls('UpdateRecord').find(call => call.table === 'Projets').fields).length, 0);
      assertEqual(lineUpdates().length, 0);
      assertEqual(reversementColumns().length, 0);
    });

    it('sans droit de créer des colonnes : le projet est enregistré, l\'affectation n\'est simplement pas écrite, et on le dit une fois', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      pickLine(2, 2);
      const real = window.CoreGrist.ensureColumns;
      window.CoreGrist.ensureColumns = async (table, columns) => {
        if (columns.some(col => RV().COLUMNS.includes(col.id))) throw new Error('Grist refuse : pas le droit de modifier la structure');
        return real.call(window.CoreGrist, table, columns);
      };
      try {
        await save();
      } finally {
        window.CoreGrist.ensureColumns = real;
      }
      assertEqual(calls('AddRecord').length, 1, 'le projet est bien enregistré');
      assertEqual(lineUpdates().length, 0, 'aucune écriture sur les lignes');
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '', 'pas d\'erreur « Création impossible » : le projet, lui, est enregistré');
    });

    it('écriture d\'une ligne refusée : le projet reste enregistré, sans erreur de création', async function () {
      await oneOpeWithLine(9000);
      const api = window.CoreGrist.gristInstance.docApi, real = api.applyUserActions;
      api.applyUserActions = async actions => {
        if (actions.some(action => action[0] === 'UpdateRecord' && action[1] === 'Lignes_OPE')) throw new Error('Grist refuse : ligne protégée');
        return real.call(api, actions);
      };
      try {
        await save();
      } finally {
        api.applyUserActions = real;
      }
      assertEqual(calls('AddRecord').length, 1, 'le projet est enregistré');
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — mise en page à 1 100 px (CSS et police réels du widget)', function () {
    it('une partie masquée ne prend aucune place : pas de barre orange vide sous le bandeau quand la ligne est choisie, ni de bloc de tranches sans partenaire', async function () {
      await oneOpeWithLine(90000);
      await withModalCss(async () => {
        showTab('budget');
        assertTrue(strip(1).getBoundingClientRect().height > 0, 'le bandeau est à l\'écran');
        assertTrue(saveBar(1).hidden);
        assertEqual(getComputedStyle(saveBar(1)).display, 'none', 'la barre « Non enregistré » masquée est invisible (display:flex ne doit pas l\'emporter sur hidden)');
        assertEqual(saveBar(1).getBoundingClientRect().height, 0);
      });
      await twoOpesWithPartner();
      pickLine(1, 1);
      pick(0, 2);
      await withModalCss(async () => {
        showTab('budget');
        assertTrue(strip(2).getBoundingClientRect().height > 0, 'le bandeau est à l\'écran');
        assertTrue(trBlock(1).hidden);
        assertEqual(getComputedStyle(trBlock(1)).display, 'none');
        assertEqual(trBlock(1).getBoundingClientRect().height, 0);
      });
    });

    it('la carte OPE, son bandeau, ses tranches et l\'onglet Convention ne débordent pas, avec deux partenaires et des tranches', async function () {
      await twoOpesTwoPartners();
      pickLine(1, 1);
      pickLine(2, 2);
      setAmount(1, 90000);
      setFin('c2026_M10_Fonctionnement', 100000);
      pick(0, 1);
      share(0);
      toggle(0, 2);
      setTranche(1, 0, { amount: 12345, date: '2027-03-15' });
      await withModalCss(async () => {
        showTab('budget');
        assertTrue(Math.abs(modalEl().querySelector('.cp-box').getBoundingClientRect().width - 900) < 2, 'la boîte de la modale fait 900 px (la fiche projet est plus large que les autres fenêtres depuis l\'audit F6 : le tableau du budget à six années y tient)');
        [1, 2].forEach(rank => {
          noOverflow(slot(rank), `bloc de l'OPE ${rank}`);
          [strip(rank), trBlock(rank)].forEach(part => noOverflow(part, `partie du bloc de l'OPE ${rank}`));
          assertTrue(strip(rank).getBoundingClientRect().height <= 60, `bandeau de l'OPE ${rank} sur plusieurs lignes : ${strip(rank).getBoundingClientRect().height} px`);
          trRows(rank).forEach((row, index) => {
            assertTrue(row.getBoundingClientRect().height <= 48, `tranche ${index + 1} de l'OPE ${rank} sur plusieurs lignes : ${row.getBoundingClientRect().height} px`);
            Array.from(row.children).forEach(cell => inside(cell, row, `cellule de la tranche ${index + 1} de l'OPE ${rank}`));
            noOverflow(row, `tranche ${index + 1} de l'OPE ${rank}`);
          });
        });
        showTab('conventions');
        [0, 1].forEach(index => {
          noOverflow(assignSlot(index), `affectation ${index + 1}`);
          Array.from(assignSlot(index).querySelectorAll('button')).forEach(button => inside(button, assignSlot(index), `puce de l'affectation ${index + 1}`));
        });
      });
    });

    it('le bloc des tranches coûte au plus 90 px par carte (la carte ne grossit pas au-delà)', async function () {
      await oneOpeWithLine(90000);
      await withModalCss(async () => {
        showTab('budget');
        const block = trBlock(1).getBoundingClientRect().height;
        assertTrue(block > 40 && block <= 90, `bloc des tranches : ${block} px`);
      });
    });
  });
})();
