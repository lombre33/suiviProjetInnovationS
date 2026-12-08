/**
 * Non-regression suite : « Écrire maintenant » du Contrôle de gestion, de bout en bout — 08/12/2026.
 *
 * Antoine (08/12, récidive du point 21) : « je vois un correctif, ça affiche « Écrire maintenant » ; je clique dessus, puis sur « Écrire 1 action dans Grist » ; il ne se passe rien, erreur
 * silencieuse, non seulement ça n'a pas marché mais on ne sait pas pourquoi. » Cas : écart d'acronyme « Fab Lab Coh@bit Emploi Etudiant » (Grist) / « Fab Lab Coh@bit » (UB Invest).
 *
 * Cause trouvée en reproduisant : le titre complet de Grist différait AUSSI de l'export (case orange du tableau d'import) ; le dossier restait « À régler », donc « Écrire » ne l'écrivait pas
 * (la fenêtre écrivait un autre projet, ou rien), alors que le contrôle proposait « Écrire maintenant » à côté du correctif d'acronyme et ne parlait pas du titre.
 *
 * Règles générales, pour CHAQUE sorte de correctif que le contrôle propose (acronyme, titre, programme, OPE déplacée, création…) :
 *   1. « Écrire maintenant » n'est proposé que si « Écrire » écrira vraiment ce dossier ; sinon « À régler d'abord » dit pourquoi (la cause est lisible dans la bande) ;
 *   2. clic sur le correctif → fenêtre « Écrire dans Grist » → « Écrire maintenant » → case « J'ai relu » → « Écrire » → la table (le mock de Grist) a changé
 *      ET un message visible le dit dans la page ;
 *   3. si l'écriture échoue, l'erreur exacte s'affiche (jamais de silence), même quand la relecture qui suit échoue aussi.
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const IH = () => window.ImportHistoriquePage;
  const root = () => K().byId('cg-root');
  const writeModal = () => root().querySelector('#ih-write-modal');
  const modalOpen = () => { const modal = writeModal(); return !!modal && !modal.hidden; };
  const writeNowButtons = () => Array.from(root().querySelectorAll('button[data-cg-write]'));
  const blockedButtons = () => Array.from(root().querySelectorAll('button[data-cg-blocked]'));
  const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots|_grist_Tables_column/.test(JSON.stringify(call)));
  const visible = el => !!el && !el.hidden;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const group = key => K().byId('cg-stbl').querySelector(`tbody[data-cg-sgrp="${key}"]`);
  const fixButtons = key => Array.from(group(key).querySelectorAll('[data-cg-fix]'));
  // Un bouton se désigne par son texte, et au besoin par la phrase d'écart de sa ligne : « Prendre UB Invest : X » existe pour l'acronyme ET pour le titre complet (le côté est dit, la ligne dit le champ).
  const ACR_UB = { gap: /Acronyme différent/, text: /^Prendre UB Invest/ }, ACR_GRIST = { gap: /Acronyme différent/, text: /^Garder Grist/ };
  const TITLE_UB = { gap: /Titre complet différent/, text: /^Prendre UB Invest/ }, TITLE_GRIST = { gap: /Titre complet différent/, text: /^Garder Grist/ };
  const labelMatches = (item, label) => (label instanceof RegExp ? label.test(item.textContent) : label.text.test(item.textContent) && label.gap.test((item.closest('.cg-gap') || item).textContent));
  const fixButton = (key, label) => fixButtons(key).find(item => labelMatches(item, label));

  // Le retour visible d'une écriture : la ligne d'import prêtée (✓ / ⚠ / ✕) ou, pour un geste immédiat, le bouton lui-même (« Créé ✓ »…). Jamais vide.
  const feedback = () => {
    const line = root().querySelector('.ih-embed-result, .ih-banner');
    if (visible(line)) return K().norm(line.textContent);
    const done = Array.from(root().querySelectorAll('[data-cg-fix]')).map(item => K().norm(item.textContent)).find(text => /✓|✕|Non appliqué|Non posé/.test(text));
    return done || '';
  };

  // Les tables, comme dans l'application : après une écriture, elles sont relues (événement `project-created`) et la comparaison se redessine.
  const refreshOn = () => window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
  const refreshOff = () => window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);

  async function open(tables, key, options) {
    const kit = K();
    kit.unloadPage(); // rien ne reste d'un test précédent (brouillon, choix, page d'import)
    await kit.loadPage(tables, { schema: true, embed: !!(options && options.embed) });
    kit.toStructureOpen();
    kit.click(kit.byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`));
    assertTrue(!!group(key), `${key} : le dossier est dans la page`);
  }
  // Clique le correctif ; rend ce qui s'est passé : la fenêtre « Écrire » s'est ouverte (`modal`) ou pas.
  async function clickFix(key, label) {
    const button = fixButton(key, label);
    if (!button) throw new Error(`${key} : pas de bouton ${label} ; boutons : ` + fixButtons(key).map(item => item.textContent).join(' | '));
    const from = window.__TEST_CALLS__.length, before = button.textContent;
    K().click(button);
    // La page a réagi quand le bouton est redessiné (choix posé) ou a changé de texte (geste immédiat) : des boutons « À régler d'abord » sont déjà là avant le clic (les correctifs réglés par « Écrire » en portent un).
    await waitFor(() => !button.isConnected || button.disabled || button.textContent !== before, `${key} ${label} : la page réagit au clic`, 8000);
    await waitFor(() => modalOpen() || writeNowButtons().length > 0 || blockedButtons().length > 0, `${key} ${label} : la page propose d'écrire ou dit ce qui reste`, 8000);
    // Le correctif posé ouvre la fenêtre tout seul quand le dossier sera écrit : on lui laisse le temps (lecture du tableau d'import) avant de dire qu'elle n'est pas là.
    try { await waitFor(modalOpen, `${key} ${label} : la fenêtre s'ouvre`, 3500); } catch (err) { /* pas de fenêtre : le test le dit */ }
    return { from, modal: modalOpen() };
  }
  // « Retour » puis « Écrire maintenant » : la fenêtre se rouvre.
  async function reopenFromBand(key) {
    if (modalOpen()) K().click(writeModal().querySelector('[data-ih-write-cancel]'));
    await waitFor(() => writeNowButtons().length > 0, `${key} : « Écrire maintenant » est à côté du correctif`, 4000);
    K().click(writeNowButtons()[0]);
    await waitFor(modalOpen, `${key} : « Écrire maintenant » ouvre la fenêtre`, 8000);
  }
  // Coche « J'ai relu », clique « Écrire N action(s) dans Grist », attend la fin de l'écriture ; rend le texte de la fenêtre.
  async function confirmAndWrite() {
    const modal = writeModal(), summary = K().norm(modal.textContent);
    const ack = modal.querySelector('#ih-ack');
    if (!ack) throw new Error('pas de case « J\'ai relu » : ' + summary.slice(0, 500));
    ack.checked = true; ack.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => !!writeModal().querySelector('#ih-write') && !writeModal().querySelector('#ih-write').disabled, 'la case relue active « Écrire »', 4000);
    refreshOn();
    IH().state.result = null;
    K().click(writeModal().querySelector('#ih-write'));
    await waitFor(() => !!IH().state.result && !IH().state.writing, 'l\'écriture se termine', 10000);
    await sleep(600); // la relecture des tables et le redessin de la comparaison
    refreshOff();
    return summary;
  }

  // Le brouillon a changé hors de la page (le test pose un choix dans l'import) : la comparaison est recalculée comme à l'ouverture suivante.
  const CG_REFRESH = async () => { await sleep(500); window.ControlGestionPage.state.structure = null; window.ControlGestionPage.render(); await sleep(100); };
  const projetsWith = (from, id) => dataWrites(from).filter(call => call.table === 'Projets' && Number(call.id) === id);

  describe('Contrôle de gestion — « Écrire maintenant » de bout en bout : un correctif posé s\'écrit vraiment, ou dit pourquoi pas', function () {
    // --- Le cas d'Antoine : l'acronyme de Grist est plus long que le nom de l'export (« …Emploi Etudiant » / « … »). --------------------------------------------------------------
    const GIST_ACR = 'Fab Lab Coh@bit Emploi Etudiant', EXPORT_NAME = 'Fab Lab Coh@bit', KEY = 'fab lab coh bit';
    const fabLab = options => {
      const k = K(), titleSame = !!(options && options.titleSame);
      return {
        Projets: k.PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: GIST_ACR, Projet: titleSame ? EXPORT_NAME : GIST_ACR }) : item)),
        Lignes_OPE: k.withAmounts(),
        Import_Financements: k.ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: EXPORT_NAME }) : row))
      };
    };

    it('acronyme seul différent : le correctif s\'écrit (Acronyme dans Projets) et le dit dans la page', async function () {
      await open(fabLab({ titleSame: true }), KEY);
      assertEqual(blockedButtons().length, 0, 'rien de bloqué');
      const { from, modal } = await clickFix(KEY, ACR_UB);
      assertTrue(modal, 'la fenêtre « Écrire » s\'ouvre : le dossier sera écrit');
      await reopenFromBand(KEY);
      assertIncludes(K().norm(writeModal().textContent), 'Acronyme', 'la fenêtre dit qu\'un acronyme est écrit : ' + K().norm(writeModal().textContent).slice(0, 300));
      await confirmAndWrite();
      const writes = projetsWith(from, 1);
      assertEqual(writes.length, 1, 'une écriture sur le projet : ' + JSON.stringify(dataWrites(from)).slice(0, 400));
      assertEqual(writes[0].fields.Acronyme, EXPORT_NAME, 'l\'acronyme est celui de l\'export');
      assertTrue(feedback().length > 0 && /✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    it('acronyme ET titre différents (le cas d\'Antoine) : « Écrire maintenant » n\'est PAS proposé, la bande dit ce qui bloque ; une fois le titre tranché, ça s\'écrit', async function () {
      await open(fabLab(), KEY);
      assertTrue(!!fixButton(KEY, TITLE_GRIST) && !!fixButton(KEY, TITLE_UB), 'le titre différent a ses deux boutons « Garder Grist : … » et « Prendre UB Invest : … » : ' + fixButtons(KEY).map(item => item.textContent).join(' | '));
      assertIncludes(K().norm(group(KEY).textContent), 'Titre complet différent');
      const first = await clickFix(KEY, ACR_UB);
      assertFalse(first.modal, 'pas de fenêtre « Écrire » : elle écrirait un autre projet en silence');
      assertEqual(writeNowButtons().length, 0, 'pas d\'« Écrire maintenant » trompeur');
      assertTrue(blockedButtons().length >= 1, 'à la place : « Régler ce dossier »');
      assertIncludes(K().norm(blockedButtons()[0].textContent), 'Régler ce dossier');
      assertIncludes(blockedButtons()[0].title, 'titre complet', 'le bouton dit ce qui bloque : ' + blockedButtons()[0].title);
      assertIncludes(K().norm(group(KEY).querySelector('.cg-bwhy').textContent), 'titre complet', 'la raison est visible, pas seulement en infobulle');
      assertIncludes(K().norm(group(KEY).querySelector('.cg-impbar').textContent), 'titre complet', 'la bande aussi : ' + K().norm(group(KEY).querySelector('.cg-impbar').textContent));
      assertEqual(dataWrites(first.from).length, 0, 'rien n\'est écrit');
      // On tranche le titre (garder celui de Grist) : le dossier devient prêt, la fenêtre s'ouvre, tout s'écrit.
      const second = await clickFix(KEY, TITLE_GRIST);
      assertTrue(second.modal, 'le titre tranché : la fenêtre « Écrire » s\'ouvre | bloqués=' + blockedButtons().map(b => b.title).join(' ; ') + ' | edits=' + JSON.stringify(Array.from(IH().state.edits)) + ' | bande=' + K().norm(group(KEY).querySelector('.cg-impbar').textContent));
      await confirmAndWrite();
      const writes = projetsWith(first.from, 1);
      assertEqual(writes.length, 1, 'une écriture sur le projet : ' + JSON.stringify(dataWrites(first.from)).slice(0, 400));
      assertEqual(writes[0].fields.Acronyme, EXPORT_NAME);
      assertFalse('Projet' in writes[0].fields, 'le titre de Grist est gardé : il n\'est pas réécrit');
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    // --- 08/12 14:37 (Antoine : « j'ai fait une modif et elle ne se fait pas, et je n'ai pas de bouton pour la pousser ») : « Posé au brouillon » + « Pas écrit », sans raison ni geste. ----------------------------
    // Règle générale : après un choix posé, le correctif porte TOUJOURS « Écrire maintenant » (qui écrit vraiment) OU la raison dite en toutes lettres avec un bouton orange qui règle ce qui bloque.
    // Jamais « Pas écrit », jamais un bouton muet ; la raison est visible (pas seulement en infobulle).
    const LONG = 'learning by doing CHU x UBM - Innovation au Coeur des Services', LONG_ACR = 'Innovation au Coeur des Services';
    const longProject = () => {
      const k = K();
      return {
        Projets: k.PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: LONG_ACR, Projet: LONG }) : item)),
        Lignes_OPE: k.withAmounts(),
        Import_Financements: k.ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: LONG }) : row))
      };
    };
    const LONG_KEY = () => window.ImportHistoriqueLogic.normalize(LONG);
    const blockedBox = key => group(key).querySelector('[data-cg-blocked]');
    const noMuteWords = key => { const text = K().norm(group(key).textContent); assertTrue(!/Pas écrit/.test(text), 'jamais « Pas écrit » : ' + text.slice(0, 300)); };
    const shownWhy = key => { const why = group(key).querySelector('.cg-bwhy'); return why ? K().norm(why.textContent) : ''; };

    it('titre long (70 caractères) : prendre UB Invest pour l\'acronyme s\'écrit (la longueur ne change rien) et le dit', async function () {
      await open(longProject(), LONG_KEY());
      const { from, modal } = await clickFix(LONG_KEY(), ACR_UB);
      assertTrue(modal, 'la fenêtre « Écrire » s\'ouvre : le dossier sera écrit');
      noMuteWords(LONG_KEY());
      await confirmAndWrite();
      const writes = projetsWith(from, 1);
      assertEqual(writes.length, 1, JSON.stringify(dataWrites(from)).slice(0, 300));
      assertEqual(writes[0].fields.Acronyme, LONG, 'l\'acronyme de l\'export, en entier');
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    it('dossier écarté de l\'import : la raison est dite, le bouton « Remettre dans l\'import » règle le blocage, puis ça s\'écrit', async function () {
      await open(longProject(), LONG_KEY());
      assertTrue(await IH().applyChoices('test : dossier écarté', stores => { stores.decisions.set(LONG_KEY(), { mode: 'skip' }); return true; }), 'le dossier est écarté');
      await CG_REFRESH();
      const first = await clickFix(LONG_KEY(), ACR_UB);
      assertFalse(first.modal, 'écarté : pas de fenêtre « Écrire »');
      assertEqual(writeNowButtons().length, 0, 'pas d\'« Écrire maintenant » trompeur');
      const box = blockedBox(LONG_KEY());
      assertTrue(!!box, 'un bouton orange à la place : ' + K().norm(group(LONG_KEY()).textContent).slice(0, 400));
      assertIncludes(K().norm(box.textContent), 'Remettre dans l\'import');
      assertIncludes(shownWhy(LONG_KEY()), 'écarté', 'la raison est lisible dans la page : « ' + shownWhy(LONG_KEY()) + ' »');
      noMuteWords(LONG_KEY());
      const from = window.__TEST_CALLS__.length;
      K().click(box);
      await waitFor(() => modalOpen(), 'le dossier remis dans l\'import : la fenêtre « Écrire » s\'ouvre', 8000);
      await confirmAndWrite();
      assertEqual(projetsWith(from, 1).length, 1, 'Projets est écrit : ' + JSON.stringify(dataWrites(from)).slice(0, 300));
      assertEqual(projetsWith(from, 1)[0].fields.Acronyme, LONG);
      K().unloadPage();
    });

    it('dossier mis de côté (⏱ Plus tard) : la raison est dite, « Reprendre ce dossier » le renvoie vers « À régler », avec ce qui reste', async function () {
      await open(fabLab(), KEY); // acronyme ET titre différents : le dossier a un point à régler
      const L = window.ImportHistoriqueLogic;
      assertTrue(await IH().applyChoices('test : plus tard', stores => { stores.edits.set(L.laterKey(KEY), '1'); return true; }), 'mis de côté');
      await CG_REFRESH();
      await clickFix(KEY, ACR_UB);
      const box = blockedBox(KEY);
      assertTrue(!!box, 'un bouton orange : ' + K().norm(group(KEY).textContent).slice(0, 400));
      assertIncludes(shownWhy(KEY), 'mis de côté', 'la raison : « ' + shownWhy(KEY) + ' »');
      assertIncludes(K().norm(box.textContent), 'Reprendre ce dossier');
      noMuteWords(KEY);
      K().click(box);
      await waitFor(() => { const again = blockedBox(KEY); return !!again && again.getAttribute('data-cg-bkind') === 'todo'; }, 'après « Reprendre » : le dossier est à régler, avec son bouton', 6000);
      assertIncludes(shownWhy(KEY), 'titre complet', 'la raison dit ce qui reste : « ' + shownWhy(KEY) + ' »');
      assertFalse(L.laterKey && IH().state.edits.has(L.laterKey(KEY)), 'le « Plus tard » est retiré du brouillon');
      K().unloadPage();
    });

    it('rien ne peut s\'écrire (colonne Acronyme en formule) : la raison est dite, « Annuler ce choix » retire le choix du brouillon', async function () {
      const original = window.CoreGrist.isFormulaColumn;
      window.CoreGrist.isFormulaColumn = (table, column) => (table === 'Projets' && column === 'Acronyme') || original.call(window.CoreGrist, table, column);
      try {
        await open(longProject(), LONG_KEY());
        const first = await clickFix(LONG_KEY(), ACR_UB);
        assertFalse(first.modal, 'colonne non écrivable : pas de fenêtre « Écrire »');
        const box = blockedBox(LONG_KEY());
        assertTrue(!!box, 'un bouton orange : ' + K().norm(group(LONG_KEY()).textContent).slice(0, 400));
        assertIncludes(K().norm(box.textContent), 'Annuler ce choix');
        assertIncludes(shownWhy(LONG_KEY()), 'ne peut pas s\'écrire', 'la raison : « ' + shownWhy(LONG_KEY()) + ' »');
        noMuteWords(LONG_KEY());
        K().click(box);
        await waitFor(() => !IH().state.edits.has(LONG_KEY() + '|acr'), 'le choix posé est retiré du brouillon', 6000);
        assertTrue(!blockedBox(LONG_KEY()) || !/ne peut pas s'écrire/.test(shownWhy(LONG_KEY())), 'plus de blocage affiché pour un choix retiré');
      } finally { window.CoreGrist.isFormulaColumn = original; }
      K().unloadPage();
    });

    it('prendre le titre d\'UB Invest : le titre ET l\'acronyme sont écrits', async function () {
      await open(fabLab(), KEY);
      await clickFix(KEY, ACR_UB);
      const { from, modal } = await clickFix(KEY, TITLE_UB);
      assertTrue(modal, 'la fenêtre s\'ouvre');
      await confirmAndWrite();
      const fields = Object.assign({}, ...projetsWith(from, 1).map(call => call.fields));
      assertEqual(fields.Acronyme, EXPORT_NAME); assertEqual(fields.Projet, EXPORT_NAME);
      K().unloadPage();
    });

    it('nom coupé par l\'import : « Prendre UB Invest : nom complet » (dans le bandeau) écrit l\'acronyme ENTIER dans Projets et le dit', async function () {
      const k = K(), FULL = '2025_INSTITUT EVERING_Création de portraits de la recherche', CUT = window.ImportHistoriqueLogic.legacyAcronyme(FULL), key = window.ImportHistoriqueLogic.normalize(FULL);
      const tables = {
        Projets: k.PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: CUT, Projet: FULL }) : item)),
        Lignes_OPE: k.withAmounts(),
        Import_Financements: k.ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: FULL }) : row))
      };
      await open(tables, key);
      const row = k.byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`);
      assertIncludes(K().norm(row.textContent), 'Acronyme coupé', 'la ligne le dit');
      assertTrue(!/Acronyme différent|Acronyme identique/.test(K().norm(row.textContent)), 'jamais « Acronyme différent » pour un nom coupé : ' + K().norm(row.textContent).slice(0, 300));
      const { from, modal } = await clickFix(key, /Prendre UB Invest/);
      assertTrue(modal, 'la fenêtre « Écrire » s\'ouvre');
      assertIncludes(K().norm(writeModal().textContent), 'Acronyme', 'la fenêtre dit qu\'un acronyme est écrit : ' + K().norm(writeModal().textContent).slice(0, 400));
      await confirmAndWrite();
      const writes = projetsWith(from, 1);
      assertEqual(writes.length, 1, JSON.stringify(dataWrites(from)).slice(0, 400));
      assertEqual(writes[0].fields.Acronyme, FULL, 'l\'acronyme entier, plus jamais coupé');
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    // --- Les autres correctifs qui se posent au brouillon. ----------------------------------------------------------------------------------------------------------------------
    it('programme : « Mettre dans « SAT » » s\'écrit (Programme du projet) et le dit', async function () {
      await open(undefined, 'projet beta');
      const { from, modal } = await clickFix('projet beta', /Prendre UB Invest : SAT/);
      assertTrue(modal || writeNowButtons().length > 0);
      await reopenFromBand('projet beta');
      await confirmAndWrite();
      const writes = projetsWith(from, 2);
      assertTrue(writes.length >= 1 && writes.some(call => 'Programme' in call.fields), 'le programme du projet est écrit : ' + JSON.stringify(dataWrites(from)).slice(0, 500));
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    it('OPE déplacée : « Déplacer ici » s\'écrit (la ligne OPE change de projet) et le dit', async function () {
      const k = K(), move = {
        Projets: k.PROJETS().map(item => (item.id === 5 ? Object.assign({}, item, { Ligne_OPE_2: ['L', 11], Projet_Parent_le_cas_echeant_: 7 }) : item)),
        Lignes_OPE: k.withAmounts().concat([k.lg(11, 'OPE-OTHER', { Montant_attribue: 1000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 })]),
        Import_Financements: k.ROWS().concat([k.exp(40, 'Projet Gamma', 'OPE-OTHER', 'InnovationS')])
      };
      await open(move, 'projet gamma');
      const { from } = await clickFix('projet gamma', /Déplacer OPE-OTHER ici/);
      await reopenFromBand('projet gamma');
      await confirmAndWrite();
      const writes = dataWrites(from).filter(call => call.table === 'Projets');
      assertTrue(writes.some(call => Number(call.id) === 3 && JSON.stringify(call.fields).includes('11')), 'Gamma reçoit la ligne OPE-OTHER : ' + JSON.stringify(writes).slice(0, 500));
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    // --- Les correctifs réglés par « Écrire » (libellés clairs du 08/12) : « Créer dans Grist : OPE-… », « Relier … à ce projet », « Rattacher … aussi à ce projet ». ------------------------
    // Chacun est un bouton qui dit son geste ; un clic ouvre la fenêtre « Écrire » de ce dossier, « Écrire » change la table et un message visible le dit ; un échec dit la raison exacte.
    const autoButtonOf = (key, label) => Array.from(group(key).querySelectorAll('button[data-cg-write]')).find(item => label.test(item.textContent));
    const gammaOpen = async () => { await open(undefined, 'projet gamma'); return autoButtonOf('projet gamma', /Créer dans Grist : OPE-GAMMA2/); };

    it('« Créer dans Grist : OPE-GAMMA2 » : un bouton, la fenêtre « Écrire » s\'ouvre, « Écrire » crée la ligne OPE (la table change) et le dit', async function () {
      const button = await gammaOpen();
      assertTrue(!!button, 'le correctif réglé par « Écrire » est un bouton qui dit son geste : ' + Array.from(group('projet gamma').querySelectorAll('button')).map(item => item.textContent).join(' | '));
      assertFalse(/Automatique/.test(K().norm(group('projet gamma').textContent)), 'plus de pastille « Automatique »');
      const from = window.__TEST_CALLS__.length;
      K().click(button);
      await waitFor(() => modalOpen() || blockedButtons().length > 0, 'le bouton ouvre la fenêtre « Écrire » ou dit ce qui reste à régler', 8000);
      assertTrue(modalOpen(), 'la fenêtre « Écrire » s\'ouvre | bloqués=' + blockedButtons().map(item => item.title).join(' ; '));
      assertIncludes(K().norm(writeModal().textContent), 'OPE-GAMMA2', 'la fenêtre dit quelle ligne OPE est créée');
      await confirmAndWrite();
      const added = window.__TEST_CALLS__.slice(from).filter(call => /AddRecord/.test(JSON.stringify(call)) && /OPE-GAMMA2/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots/.test(JSON.stringify(call)));
      assertTrue(added.length >= 1, 'la ligne OPE-GAMMA2 est créée dans Lignes_OPE : ' + JSON.stringify(window.__TEST_CALLS__.slice(from)).slice(0, 600));
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    it('« Créer dans Grist : OPE-GAMMA2 » : Grist refuse l\'écriture → un message ✕ avec la raison exacte, rien n\'est créé', async function () {
      const button = await gammaOpen();
      assertTrue(!!button, 'le bouton est là');
      K().click(button);
      await waitFor(modalOpen, 'la fenêtre « Écrire » s\'ouvre', 8000);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'droits insuffisants sur Lignes_OPE';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /AddRecord/.test(action[0]) && action[1] === 'Lignes_OPE')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try { await confirmAndWrite(); } finally { api.applyUserActions = original; }
      assertEqual(window.__TEST_CALLS__.slice(from).filter(call => /AddRecord/.test(JSON.stringify(call)) && /OPE-GAMMA2/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots/.test(JSON.stringify(call))).length, 0, 'rien n\'est créé');
      const line = feedback();
      assertTrue(/✕/.test(line), 'un message ✕ visible : « ' + line + ' »');
      assertIncludes(line, reason, 'la raison exacte de Grist : ' + line);
      K().unloadPage();
    });

    it('un dossier qui reste « À régler » : le correctif réglé par « Écrire » garde son geste lisible et « À régler d\'abord » dit pourquoi (jamais un bouton muet)', async function () {
      await open(fabLab(), KEY);
      const gap = Array.from(group(KEY).querySelectorAll('.cg-gap')).find(row => /Noter IdEx/.test(row.textContent));
      assertTrue(!!gap, 'le correctif « Noter IdEx sur OPE-ALPHA » est là : ' + K().norm(group(KEY).textContent).slice(0, 300));
      assertTrue(!!gap.querySelector('.cg-flabel') && !!gap.querySelector('button[data-cg-blocked]'), 'le geste est dit, avec « À régler d\'abord »');
      assertTrue(gap.querySelector('button[data-cg-blocked]').title.length > 20, 'le bouton dit ce qui bloque : ' + gap.querySelector('button[data-cg-blocked]').title);
      K().unloadPage();
    });

    // --- Les gestes immédiats (écrits tout de suite, sans fenêtre). -----------------------------------------------------------------------------------------------------------
    it('geste immédiat « Ajouter « Programmation inconnue » » : la table Programmes change', async function () {
      K().unloadPage();
      await K().loadPage(undefined, { schema: true });
      K().toStructure();
      const button = K().pgOf('Programmation inconnue').querySelector('button.cg-act');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(button);
      await waitFor(() => dataWrites(from).length > 0, 'l\'écriture part', 8000);
      refreshOff();
      assertEqual(dataWrites(from)[0].table, 'Programmes');
      assertDeepEqual(dataWrites(from)[0].fields, { Programme: 'Programmation inconnue' });
      K().unloadPage();
    });

    // --- 08/12 14:33 (Antoine : « le nom complet tronqué, c'était pas juste un bug d'affichage : ton code a cassé des noms entiers ? ») : l'import coupait l'acronyme des projets qu'il créait à 40 caractères. -------------
    // Un seul bouton les rétablit tous, en un lot annulable ; seule la colonne Acronyme est écrite (le titre complet n'a jamais été coupé).
    const CUT_NAMES = [
      '2025_INSTITUT EVERING_Création de portraits de la recherche et de la formation sur le site',
      '2024_LABORATOIRE ARCHIMEDE_Plateforme mutualisée de calcul pour les équipes de recherche',
      '2026_ECOLE DOCTORALE SCIENCES_Accompagnement des doctorants vers les métiers de la recherche'
    ];
    const cutTables = () => {
      const k = K(), L = window.ImportHistoriqueLogic, key = L.normalize(CUT_NAMES[0]);
      return {
        key,
        tables: {
          Projets: k.PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: L.legacyAcronyme(CUT_NAMES[0]), Projet: CUT_NAMES[0] }) : item)).concat([
            k.proj(61, 'x', { Acronyme: L.legacyAcronyme(CUT_NAMES[1]), Projet: CUT_NAMES[1] }), k.proj(62, 'y', { Acronyme: L.legacyAcronyme(CUT_NAMES[2]), Projet: CUT_NAMES[2] })
          ]),
          Lignes_OPE: k.withAmounts(),
          Import_Financements: k.ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: CUT_NAMES[0] }) : row))
        }
      };
    };
    const cutBar = () => root().querySelector('#cg-cutbar:not([hidden])');
    it('« Rétablir les acronymes entiers (3) » : le bandeau compte les noms coupés (dossier retrouvé ou non), un clic les rétablit en un lot, le titre complet n\'est pas touché', async function () {
      const { key, tables } = cutTables();
      await open(tables, key);
      assertTrue(!!cutBar(), 'le bandeau orange est là');
      assertIncludes(K().norm(cutBar().textContent), '3 acronymes coupés', K().norm(cutBar().textContent));
      const button = cutBar().querySelector('[data-cg-cutall]');
      assertIncludes(K().norm(button.textContent), 'Rétablir les acronymes entiers (3)');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(button);
      await waitFor(() => dataWrites(from).filter(call => call.table === 'Projets').length >= 3, 'les trois acronymes s\'écrivent', 8000);
      await waitFor(() => /✓/.test(resText(key)), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = dataWrites(from).filter(call => call.table === 'Projets');
      const byId = new Map(writes.map(call => [Number(call.id), call.fields]));
      assertDeepEqual(Array.from(byId.keys()).sort((a, b) => a - b), [1, 61, 62], 'les trois projets : ' + JSON.stringify(writes).slice(0, 300));
      CUT_NAMES.forEach((name, index) => assertDeepEqual(byId.get([1, 61, 62][index]), { Acronyme: name.split(/\s+-\s+/)[0].trim() }, `projet ${[1, 61, 62][index]} : l\'acronyme ENTIER, aucune autre colonne (le titre n\'est pas réécrit)`));
      assertIncludes(resText(key), '3 noms rétablis', resText(key));
      assertIncludes(resText(key), 'annulable', 'le message dit que le lot est annulable : ' + resText(key));
      await waitFor(() => !cutBar(), 'le bandeau disparaît quand il n\'y a plus de nom coupé', 6000);
      K().unloadPage();
    });

    it('Grist refuse l\'écriture des noms coupés : « ✕ Acronymes non rétablis » avec la raison exacte, rien n\'est écrit, le bouton devient « Réessayer »', async function () {
      const { key, tables } = cutTables();
      await open(tables, key);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Acronyme en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(cutBar().querySelector('[data-cg-cutall]'));
        await waitFor(() => /✕/.test(resText(key)), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(dataWrites(from).filter(call => call.table === 'Projets').length, 0, 'rien n\'est écrit');
      assertIncludes(resText(key), reason, 'la raison exacte : ' + resText(key));
      assertIncludes(K().norm(cutBar().querySelector('[data-cg-cutall]').textContent), 'Réessayer');
      K().unloadPage();
    });

    it('aucun nom coupé : pas de bandeau', async function () {
      await open(fabLab({ titleSame: true }), KEY);
      assertFalse(!!cutBar(), 'rien à rétablir : le bandeau n\'existe pas');
      K().unloadPage();
    });

    // --- Un écart de montant se règle d'un clic (Antoine, 08/12/2026 14:14 et 14:39 : « Chef de projet Alumni » et « Pilotage RH InnovationS », OPE partagée ×2 : « part de ce projet 0 € dans Grist, X € dans UB Invest »,
    // « Choix à faire » sans bouton). Règle générale : un écart de montant a une phrase claire ET des boutons qui agissent ; « Prendre UB Invest : X € » écrit la fiche du projet au bon rang (le rang de l'OPE, la masse
    // de la ligne : Personnel pour une ligne RH), tout de suite, et le dit.
    const RH = 'Pilotage RH InnovationS', RH_OPE = 'OPE-2022-0452', RH_KEY = () => window.ImportHistoriqueLogic.normalize(RH);
    const rhTables = options => {
      const k = K(), rank = (options && options.rank) || 1, col = rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE', cell = year => `c${year}_M30_Personnel${rank > 1 ? '_' + rank : ''}`;
      return {
        Projets: k.PROJETS().concat([
          k.proj(50, RH, Object.assign({ [col]: ['L', 51] }, (options && options.typed) || {})),
          k.proj(51, 'Autre projet RH', { Ligne_OPE: ['L', 51], c2022_M30_Personnel: 160000, c2022_M10_Fonctionnement_2: 0, [cell(2022)]: 0 })
        ]),
        Lignes_OPE: k.withAmounts().concat([k.lg(51, RH_OPE, { Type_ligne_OPE: 'RH', Bailleur: ['L', 1], Montant_attribue: 300000, Attribue_2022: 300000 })]),
        Import_Financements: k.ROWS().concat([
          k.exp(90, RH, RH_OPE, 'InnovationS', { Montant_attribue: 140000, Attribue_2022: 140000, Ligne_budgetaire: 'INNOVATIONS · RH' }),
          k.exp(91, 'Autre projet RH', RH_OPE, 'InnovationS', { Montant_attribue: 160000, Attribue_2022: 160000, Ligne_budgetaire: 'INNOVATIONS · RH' })
        ])
      };
    };
    // Le retour : la ligne de bilan au-dessus du tableau (elle survit au redessin : la ligne corrigée disparaît dès que l'écart est réglé) ou, pour un échec, le message à côté du bouton.
    const resText = key => { const notice = root().querySelector('#cg-notice:not([hidden])'), node = group(key) && group(key).querySelector('.cg-res'); return K().norm(`${notice ? notice.textContent : ''} ${node ? node.textContent : ''}`); };

    it('part de ce projet à 0 € dans Grist, 140 000 € chez UB Invest : une phrase claire, deux boutons qui agissent, jamais « Choix à faire » seul', async function () {
      await open(rhTables(), RH_KEY());
      const text = K().norm(group(RH_KEY()).textContent);
      assertIncludes(text, 'UB Invest attribue 140 000 € de cette OPE à ce projet ; dans Grist, la fiche du projet n\'a aucun budget sur cette OPE', 'la phrase : ' + text.slice(0, 600));
      assertTrue(!!fixButton(RH_KEY(), /^Prendre UB Invest : 140 000/), 'bouton « Prendre UB Invest : 140 000 € » : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      assertTrue(!!fixButton(RH_KEY(), /Ouvrir la fiche budget/), 'bouton « Ouvrir la fiche budget »');
      const gap = Array.from(group(RH_KEY()).querySelectorAll('.cg-gap')).find(item => /aucun budget/.test(K().norm(item.textContent)));
      assertTrue(!!gap && gap.querySelectorAll('[data-cg-fix]').length >= 2, 'l\'écart a ses boutons');
      K().unloadPage();
    });

    it('« Prendre UB Invest : 140 000 € » écrit la fiche au rang de l\'OPE (Personnel pour une ligne RH), le dit, et reste annulable (valeur d\'avant au journal)', async function () {
      await open(rhTables(), RH_KEY());
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      await waitFor(() => /✓/.test(resText(RH_KEY())), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = projetsWith(from, 50);
      assertEqual(writes.length, 1, JSON.stringify(dataWrites(from)).slice(0, 300));
      assertDeepEqual(writes[0].fields, { c2022_M30_Personnel: 140000 }, 'la case du rang 1, masse Personnel, année 2022');
      assertIncludes(resText(RH_KEY()), '140 000', 'le message dit le montant : ' + resText(RH_KEY()));
      assertIncludes(resText(RH_KEY()), 'annulable', 'le message dit que c\'est annulable : ' + resText(RH_KEY()));
      const journal = window.__TEST_CALLS__.slice(from).filter(call => /Import_Journal/.test(JSON.stringify(call)));
      assertTrue(journal.length > 0 && /c2022_M30_Personnel/.test(JSON.stringify(journal)), 'la valeur d\'avant est au journal (lot annulable) : ' + JSON.stringify(journal).slice(0, 300));
      K().unloadPage();
    });

    it('l\'OPE est au rang 2 du projet : la case écrite est celle du rang 2 (…_2), pas celle de l\'OPE 1', async function () {
      await open(rhTables({ rank: 2 }), RH_KEY());
      const from = window.__TEST_CALLS__.length;
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      assertDeepEqual(projetsWith(from, 50)[0].fields, { c2022_M30_Personnel_2: 140000 }, 'rang 2 : colonne suffixée _2');
      K().unloadPage();
    });

    it('Grist refuse l\'écriture : « ✕ Non écrit » avec la raison exacte est visible, le bouton devient « Réessayer »', async function () {
      await open(rhTables(), RH_KEY());
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne c2022_M30_Personnel en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => action[0] === 'UpdateRecord' && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
        await waitFor(() => /✕/.test(resText(RH_KEY())), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(projetsWith(from, 50).length, 0, 'rien n\'est écrit');
      assertIncludes(resText(RH_KEY()), reason, 'la raison exacte : ' + resText(RH_KEY()));
      assertTrue(Array.from(group(RH_KEY()).querySelectorAll('[data-cg-fix]')).some(item => /Réessayer/.test(item.textContent)), 'un bouton « Réessayer »');
      K().unloadPage();
    });

    it('la fiche répartit déjà le budget sur plusieurs masses : « Prendre UB Invest » n\'est pas proposé, la raison est dite, « Ouvrir la fiche budget » reste', async function () {
      await open(rhTables({ typed: { c2022_M10_Fonctionnement: 20000, c2022_M30_Personnel: 30000 } }), RH_KEY());
      assertFalse(!!fixButton(RH_KEY(), /^Prendre UB Invest/), 'pas de bouton qui écraserait deux masses');
      assertTrue(!!fixButton(RH_KEY(), /Ouvrir la fiche budget/), '« Ouvrir la fiche budget » reste : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      const gap = Array.from(group(RH_KEY()).querySelectorAll('.cg-gap')).find(item => /fiche du projet en porte/.test(K().norm(item.textContent)));
      assertTrue(!!gap, 'la phrase dit ce que porte la fiche : ' + K().norm(group(RH_KEY()).textContent).slice(0, 500));
      K().unloadPage();
    });

    // --- Quand l'écriture échoue, on le lit, avec la raison de Grist. ---------------------------------------------------------------------------------------------------------
    it('Grist refuse l\'écriture : un message ✕ avec la raison exacte est visible dans la page (jamais de silence), rien n\'est changé', async function () {
      await open(fabLab({ titleSame: true }), KEY);
      await clickFix(KEY, ACR_UB);
      await reopenFromBand(KEY);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Acronyme non écrivable : c\'est une formule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => action[0] === 'UpdateRecord' && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try { await confirmAndWrite(); } finally { api.applyUserActions = original; }
      assertEqual(projetsWith(from, 1).length, 0, 'rien n\'est écrit dans Projets');
      const line = feedback();
      assertTrue(/✕/.test(line), 'un message ✕ visible : « ' + line + ' »');
      assertIncludes(line, 'colonne Acronyme non écrivable', 'la raison exacte de Grist : ' + line);
      K().unloadPage();
    });

    it('la relecture qui suit l\'écriture échoue aussi : l\'erreur s\'affiche quand même (aucune exception avalée)', async function () {
      await open(fabLab({ titleSame: true }), KEY);
      await clickFix(KEY, ACR_UB);
      await reopenFromBand(KEY);
      const rejections = [];
      const onReject = event => { rejections.push(String((event.reason && event.reason.message) || event.reason)); event.preventDefault(); };
      window.addEventListener('unhandledrejection', onReject);
      const original = window.CoreGrist.getTable;
      let armed = false;
      window.CoreGrist.getTable = function (...args) { if (armed) return Promise.reject(new Error('Grist ne répond plus')); return original.apply(this, args); };
      const api = window.CoreGrist.gristInstance.docApi, applyOriginal = api.applyUserActions;
      api.applyUserActions = function (actions, ...rest) { armed = true; return applyOriginal.call(api, actions, ...rest); }; // dès la première écriture, toute relecture échoue
      try { await confirmAndWrite(); } finally { api.applyUserActions = applyOriginal; window.CoreGrist.getTable = original; window.removeEventListener('unhandledrejection', onReject); }
      assertEqual(rejections.length, 0, 'aucune promesse rejetée sans être traitée : ' + rejections.join(' | '));
      const host = root().querySelector('[data-cg-embed]');
      assertTrue(feedback().length > 0, 'un message est visible même si la relecture échoue : « ' + feedback() + ' » | phase=' + IH().state.phase + ' | result=' + JSON.stringify(IH().state.result).slice(0, 200) + ' | hôte=' + (host ? K().norm(host.textContent).slice(0, 300) : 'absent') + ' | page=' + K().norm(root().textContent).slice(-400));
      K().unloadPage();
    });

  });
})();
