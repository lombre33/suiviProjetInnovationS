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

  // La règle qui répartit le montant d'UB Invest dans la fiche du projet n'est pas validée par Antoine (fil expert, 10/12/2026) : en production « Prendre UB Invest : X € » n'écrit rien (suite « règle non validée »),
  // ces scénarios lèvent l'interrupteur le temps du test.
  const itRule = (title, body) => it(title, async function () { const before = window.CoreOpes.shareRule.validated; window.CoreOpes.shareRule.validated = true; try { await body.call(this); } finally { window.CoreOpes.shareRule.validated = before; } });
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

    it('nom d\'UB Invest plus COURT que le titre de Grist (le cas d\'Antoine, 10/12 : « Assurance verte » face à « Assurance verte et réduction des pesticides… ») : une seule ligne, l\'acronyme ; jamais « Prendre UB Invest » sur le titre ; prendre ce nom comme acronyme règle le dossier et laisse le titre intact', async function () {
      await open(fabLab(), KEY);
      assertFalse(/Titre complet différent/.test(K().norm(group(KEY).textContent)), 'aucune alerte de titre : UB Invest ne donne pas de titre complet : ' + K().norm(group(KEY).textContent).slice(0, 300));
      assertTrue(!fixButton(KEY, TITLE_UB) && !fixButton(KEY, TITLE_GRIST), 'aucun bouton sur le titre');
      assertTrue(!!fixButton(KEY, ACR_UB) && !!fixButton(KEY, ACR_GRIST), 'l\'acronyme a ses deux boutons : ' + fixButtons(KEY).map(item => item.textContent).join(' | '));
      const first = await clickFix(KEY, ACR_UB);
      assertTrue(first.modal, 'le nom pris comme acronyme règle aussi le dossier : la fenêtre « Écrire » s\'ouvre, rien ne reste orange');
      assertEqual(blockedButtons().length, 0, 'plus rien de bloqué');
      await confirmAndWrite();
      const writes = projetsWith(first.from, 1);
      assertEqual(writes.length, 1, 'une écriture sur le projet : ' + JSON.stringify(dataWrites(first.from)).slice(0, 400));
      assertEqual(writes[0].fields.Acronyme, EXPORT_NAME);
      assertFalse('Projet' in writes[0].fields, 'le titre de Grist est gardé : jamais remplacé par le nom court d\'UB Invest');
      assertTrue(/✓|⚠/.test(feedback()), 'un message visible : « ' + feedback() + ' »');
      K().unloadPage();
    });

    // Règle générale (Antoine, 10/12/2026 : « si le nom UB Invest et l'acronyme de Grist correspondent, pas d'alerte sur le nom du tout » ; « UB Invest n'a pas de titres complets ») : le nom d'UB Invest est UN nom,
    // comparé à l'acronyme (ou à un nom retenu). Jamais « Titre complet différent » s'il correspond ; jamais « Prendre UB Invest » pour remplacer un titre par un nom plus court.
    it('règle générale du nom : le nom d\'UB Invest se compare à l\'acronyme de Grist, jamais au titre complet — tableau de cas (acronyme, titre, nom d\'UB Invest)', async function () {
      const LONG_TITLE = 'Assurance verte et réduction des pesticides : vers une preuve de concept en conditions réelles';
      const cases = [
        { why: 'nom = acronyme, titre long : aucune alerte de nom', acr: 'Assurance verte', title: LONG_TITLE, ub: 'Assurance verte', gap: false, title_gap: false, acr_gap: false },
        { why: 'nom = acronyme à la casse et aux accents près : aucune alerte', acr: 'PHENIRS4Stevia', title: 'Projet PHENIRS 4 Stévia', ub: 'phenirs4stevia', gap: false, title_gap: false, acr_gap: false },
        { why: 'nom plus court que le titre et ≠ acronyme : une ligne « Acronyme », jamais de bouton sur le titre', acr: 'ASSURVERTE', title: LONG_TITLE, ub: 'Assurance verte', gap: true, title_gap: false, acr_gap: true },
        { why: 'nom = titre complet (≠ acronyme) : pas d\'alerte de titre, l\'acronyme dit l\'écart', acr: 'AV', title: 'Assurance verte', ub: 'Assurance verte', gap: true, title_gap: false, acr_gap: true },
        { why: 'nom plus long, ne correspond à rien (NanOVEctors_Lysoso / Nouvelles céramiques) : UNE ligne « Acronyme différent », jamais « Titre complet différent » en double ni sa pastille', acr: 'Fab Lab', title: 'Fab Lab', ub: 'Fab Lab Coh@bit', gap: true, title_gap: false, acr_gap: true },
        { why: 'acronyme ET titre identiques, nom d\'UB Invest autre (cas NanOVEctors_Lysoso, capture d\'Antoine) : une seule ligne', acr: 'NanOVEctors_Lysoso', title: 'NanOVEctors_Lysoso', ub: 'Nouvelles céramiques', gap: true, title_gap: false, acr_gap: true }
      ];
      for (const item of cases) {
        const key = window.ImportHistoriqueLogic.normalize(item.ub);
        await open({
          Projets: K().PROJETS().map(row => (row.id === 1 ? Object.assign({}, row, { Acronyme: item.acr, Projet: item.title }) : row)),
          Lignes_OPE: K().withAmounts(),
          Import_Financements: K().ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: item.ub }) : row))
        }, key);
        const text = K().norm(group(key).textContent), shown = fixButtons(key).map(button => button.textContent).join(' | ');
        assertEqual(/Titre complet différent/.test(text), item.title_gap, `${item.why} : ligne « Titre complet différent » — ${text.slice(0, 250)}`);
        assertTrue(!/Titre différent/.test(text), `${item.why} : jamais la pastille « Titre différent » — ${text.slice(0, 250)}`);
        assertEqual(/Acronyme différent/.test(text), item.acr_gap, `${item.why} : ligne « Acronyme différent » — ${text.slice(0, 250)}`);
        assertEqual(!!fixButton(key, TITLE_UB), item.title_gap, `${item.why} : « Prendre UB Invest » sur le titre — ${shown}`);
        assertEqual(!!fixButton(key, TITLE_GRIST), item.title_gap, `${item.why} : « Garder Grist » sur le titre — ${shown}`);
        if (!item.gap) assertEqual(blockedButtons().filter(button => /titre|acronyme|nom/i.test(button.title || '')).length, 0, `${item.why} : rien de bloqué par le nom`);
        K().unloadPage();
      }
    });

    it('le nom d\'UB Invest est l\'acronyme de Grist : aucune alerte de nom, ni « Titre complet différent » ni « Acronyme différent » (le titre de Grist, lui, est plus long)', async function () {
      const tables = fabLab({ titleSame: true });
      tables.Projets = tables.Projets.map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: EXPORT_NAME, Projet: GIST_ACR }) : item));
      await open(tables, KEY);
      const text = K().norm(group(KEY).textContent);
      assertTrue(!/Titre complet différent|Acronyme différent|Titre différent/.test(text), 'aucune alerte sur le nom : ' + text.slice(0, 300));
      assertEqual(blockedButtons().length, 0, 'rien de bloqué par le nom');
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

    it('dossier mis de côté (⏱ Plus tard) : la raison est dite, « Reprendre ce dossier » le renvoie vers « À régler », avec ce qui reste dit avec les mots de la page (l\'acronyme, pas un titre complet)', async function () {
      await open(fabLab(), KEY); // le nom d'UB Invest n'est pas l'acronyme de Grist : le dossier a un point à régler
      const L = window.ImportHistoriqueLogic;
      assertTrue(await IH().applyChoices('test : plus tard', stores => { stores.edits.set(L.laterKey(KEY), '1'); return true; }), 'mis de côté');
      await CG_REFRESH();
      const box = blockedBox(KEY); // « Noter IdEx sur OPE-ALPHA » ne peut pas s'écrire tant que le dossier est mis de côté
      assertTrue(!!box, 'un bouton orange : ' + K().norm(group(KEY).textContent).slice(-500));
      assertIncludes(shownWhy(KEY), 'mis de côté', 'la raison : « ' + shownWhy(KEY) + ' »');
      assertIncludes(K().norm(box.textContent), 'Reprendre ce dossier');
      noMuteWords(KEY);
      K().click(box);
      await waitFor(() => { const again = blockedBox(KEY); return !!again && again.getAttribute('data-cg-bkind') === 'todo'; }, 'après « Reprendre » : le dossier est à régler, avec son bouton', 6000);
      assertIncludes(shownWhy(KEY), 'acronyme', 'la raison dit ce qui reste, avec la ligne qui le règle : « ' + shownWhy(KEY) + ' »');
      assertFalse(/titre complet/i.test(shownWhy(KEY)), 'jamais un « titre complet » qu\'UB Invest n\'a pas : « ' + shownWhy(KEY) + ' »');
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

    it('nom d\'UB Invest plus LONG que le titre de Grist (aucune correspondance) : une seule ligne « Acronyme différent » ; « Prendre UB Invest » écrit l\'acronyme, le titre complet n\'est pas touché', async function () {
      const tables = fabLab();
      tables.Projets = tables.Projets.map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: 'Fab Lab', Projet: 'Fab Lab' }) : item));
      await open(tables, KEY);
      assertTrue(!fixButton(KEY, TITLE_UB) && !fixButton(KEY, TITLE_GRIST), 'aucun bouton sur le titre (une information, une fois) : ' + fixButtons(KEY).map(item => item.textContent).join(' | '));
      const { from, modal } = await clickFix(KEY, ACR_UB);
      assertTrue(modal, 'la fenêtre s\'ouvre');
      await confirmAndWrite();
      const fields = Object.assign({}, ...projetsWith(from, 1).map(call => call.fields));
      assertEqual(fields.Acronyme, EXPORT_NAME);
      assertTrue(fields.Projet === undefined || fields.Projet === 'Fab Lab', 'le titre complet de Grist n\'est pas remplacé par le nom d\'UB Invest : ' + JSON.stringify(fields));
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
          k.exp(90, RH, RH_OPE, 'InnovationS', Object.assign({ Montant_attribue: (options && options.amount) || 140000, Ligne_budgetaire: 'INNOVATIONS · RH' }, options && options.noYears ? {} : { Attribue_2022: (options && options.amount) || 140000 })),
          k.exp(91, 'Autre projet RH', RH_OPE, 'InnovationS', { Montant_attribue: 160000, Attribue_2022: 160000, Ligne_budgetaire: 'INNOVATIONS · RH' })
        ])
      };
    };
    // Le retour : la ligne de bilan au-dessus du tableau (elle survit au redessin : la ligne corrigée disparaît dès que l'écart est réglé) ou, pour un échec, le message à côté du bouton.
    const resText = key => { const notice = root().querySelector('#cg-notice:not([hidden])'), node = group(key) && group(key).querySelector('.cg-res'); return K().norm(`${notice ? notice.textContent : ''} ${node ? node.textContent : ''}`); };

    it('TANT QUE la règle de répartition n\'est pas validée (CoreOpes.shareRule.validated = faux, le défaut) : aucun « Prendre UB Invest : X € » ne s\'écrit, la raison est dite à côté du bouton, aucune colonne n\'est créée', async function () {
      assertFalse(window.CoreOpes.shareRule.validated, 'le défaut du widget : règle non validée');
      await open(rhTables(), RH_KEY());
      const text = K().norm(group(RH_KEY()).textContent);
      assertFalse(!!fixButton(RH_KEY(), /^Prendre UB Invest : 140 000/), 'aucun bouton qui écrit ce montant : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      assertIncludes(text, 'n\'est pas validée', 'la raison est dite : ' + text.slice(0, 500));
      const from = window.__TEST_CALLS__.length;
      await sleep(300);
      assertEqual(dataWrites(from).length, 0, 'rien n\'est écrit');
      assertFalse(window.__TEST_CALLS__.slice(from).some(call => /Sans_masse/.test(JSON.stringify(call))), 'aucune colonne « sans masse » créée');
      K().unloadPage();
    });

    itRule('part de ce projet à 0 € dans Grist, 140 000 € chez UB Invest : une phrase claire, UN bouton qui écrit, jamais « Choix à faire » seul ni une fiche à ouvrir', async function () {
      await open(rhTables(), RH_KEY());
      const text = K().norm(group(RH_KEY()).textContent);
      assertIncludes(text, 'UB Invest attribue 140 000 € de cette OPE à ce projet ; dans Grist, la fiche du projet n\'a aucun budget sur cette OPE', 'la phrase : ' + text.slice(0, 600));
      assertTrue(!!fixButton(RH_KEY(), /^Prendre UB Invest : 140 000/), 'bouton « Prendre UB Invest : 140 000 € » : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      assertFalse(!!fixButton(RH_KEY(), /Ouvrir/), 'plus de bouton « Ouvrir la fiche budget » : le montant s\'écrit d\'un clic (Antoine, 10/12 : « la modif ne peut pas être faite par un bouton d\'action ? »)');
      const gap = Array.from(group(RH_KEY()).querySelectorAll('.cg-gap')).find(item => /aucun budget/.test(K().norm(item.textContent)));
      assertTrue(!!gap && gap.querySelectorAll('[data-cg-fix]').length === 1, 'l\'écart a son bouton qui écrit');
      K().unloadPage();
    });

    itRule('« Prendre UB Invest : 140 000 € » écrit la fiche au rang de l\'OPE (Personnel pour une ligne RH), le dit, et reste annulable (valeur d\'avant au journal)', async function () {
      await open(rhTables(), RH_KEY());
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      await waitFor(() => /✓/.test(resText(RH_KEY())), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = projetsWith(from, 50);
      assertEqual(writes.length, 1, JSON.stringify(dataWrites(from)).slice(0, 300));
      assertDeepEqual(writes[0].fields, { c2022_M00_Sans_masse: 140000 }, 'la colonne « sans masse » du rang 1, année 2022 (jamais une masse devinée)');
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => call.type === 'AddColumn' && call.table === 'Projets' && /M00_Sans_masse/.test(JSON.stringify(call))), 'la colonne est créée au premier usage : ' + JSON.stringify(window.__TEST_CALLS__.slice(from).filter(call => call.type === 'AddColumn')).slice(0, 300));
      assertIncludes(resText(RH_KEY()), '140 000', 'le message dit le montant : ' + resText(RH_KEY()));
      assertIncludes(resText(RH_KEY()), 'annulable', 'le message dit que c\'est annulable : ' + resText(RH_KEY()));
      const journal = window.__TEST_CALLS__.slice(from).filter(call => /Import_Journal/.test(JSON.stringify(call)));
      assertTrue(journal.length > 0 && /c2022_M00_Sans_masse/.test(JSON.stringify(journal)), 'la valeur d\'avant est au journal (lot annulable) : ' + JSON.stringify(journal).slice(0, 300));
      K().unloadPage();
    });

    itRule('l\'OPE est au rang 2 du projet : la case écrite est celle du rang 2 (…_2), pas celle de l\'OPE 1', async function () {
      await open(rhTables({ rank: 2 }), RH_KEY());
      const from = window.__TEST_CALLS__.length;
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      assertDeepEqual(projetsWith(from, 50)[0].fields, { c2022_M00_Sans_masse_2: 140000 }, 'rang 2 : colonne suffixée _2');
      K().unloadPage();
    });

    itRule('Grist refuse l\'écriture : « ✕ Non écrit » avec la raison exacte est visible, le bouton devient « Réessayer »', async function () {
      await open(rhTables(), RH_KEY());
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne c2022_M00_Sans_masse en lecture seule';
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

    itRule('la fiche répartit déjà le budget sur plusieurs masses : « Prendre UB Invest » écrit le reste dans « sans masse » (140 000 − 50 000 déjà saisis), sans toucher à aucune masse saisie, jamais « Ouvrir la fiche budget »', async function () {
      await open(rhTables({ typed: { c2022_M10_Fonctionnement: 20000, c2022_M30_Personnel: 30000 } }), RH_KEY());
      assertFalse(!!fixButton(RH_KEY(), /Ouvrir/), 'aucun « Ouvrir » : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      await waitFor(() => /✓/.test(resText(RH_KEY())), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertDeepEqual(projetsWith(from, 50)[0].fields, { c2022_M00_Sans_masse: 90000 }, 'le reste (UB Invest − masses saisies) dans « sans masse » ; Fonctionnement et Personnel ne sont pas touchés');
      K().unloadPage();
    });

    // --- 10/12/2026, 3e cas d'Antoine (« même problème ici », OPE-2022-0452 partagée ×2) : UB Invest attribue 1 175 300 € à ce projet sans le répartir par année, la fiche n'a aucun budget sur l'OPE, et le seul correctif
    // était « Ouvrir la fiche budget ». Le bouton « Prendre UB Invest : 1 175 300 € » écrit tout le montant ; le reste non réparti va sur l'année de l'OPE (2022), et le message le dit.
    itRule('OPE sans répartition par année chez UB Invest : « Prendre UB Invest : 1 175 300 € » écrit tout le montant sur l\'année de l\'OPE, le dit, annulable ; jamais « Ouvrir la fiche budget »', async function () {
      await open(rhTables({ noYears: true, amount: 1175300 }), RH_KEY());
      assertFalse(!!fixButton(RH_KEY(), /Ouvrir/), 'aucun bouton « Ouvrir » : ' + fixButtons(RH_KEY()).map(item => item.textContent).join(' | '));
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(RH_KEY(), /^Prendre UB Invest : 1 175 300/));
      await waitFor(() => projetsWith(from, 50).length > 0, 'l\'écriture part', 8000);
      await waitFor(() => /✓/.test(resText(RH_KEY())), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertDeepEqual(projetsWith(from, 50)[0].fields, { c2022_M00_Sans_masse: 1175300 }, 'tout le montant sur l\'année de l\'OPE (2022), colonne « sans masse » (jamais une masse devinée : Personnel n\'est pas la bonne colonne)');
      assertIncludes(resText(RH_KEY()), 'ne répartit pas', 'le message dit que la répartition par année manque : ' + resText(RH_KEY()));
      assertIncludes(resText(RH_KEY()), '2022', resText(RH_KEY()));
      assertIncludes(resText(RH_KEY()), 'annulable', resText(RH_KEY()));
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call)) && /c2022_M00_Sans_masse/.test(JSON.stringify(call))), 'la valeur d\'avant est au journal');
      K().unloadPage();
    });

    // --- 10/12/2026 (Antoine : « dans le cadre des imports, pas besoin de passer par la modale, l'outil fait les ajouts directement dans Grist ») : un dossier d'UB Invest SANS N° OPE, absent de Grist ou proche d'un projet. -----
    const BARE_NAME = '2025_SCIENCE DE LEDUCATION ET FORMATION_DIPLOMES_PORTRAITS_RENCONTRES', SAME_TITLE = 'formation des personnels à l\'innovation 2027', LIKE = 'Programmation 2027 - formation innovation';
    const bareExp = (id, name, programme) => K().exp(id, name, '', '', { Programme: programme || 'FARE', Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' });
    const bareTables = (options) => {
      const k = K(), tables = k.stressTables(), alias = options && options.alias;
      tables.Import_Financements = tables.Import_Financements.concat([bareExp(91, BARE_NAME), bareExp(92, SAME_TITLE, (options && options.programme) || 'FARE')]);
      tables.Projets = tables.Projets.concat([k.proj(70, LIKE, Object.assign({ Projet: alias ? 'Un autre titre complet' : SAME_TITLE + ' (Bordeaux)', Programme: 1 }, alias ? { Noms_UB_Invest: SAME_TITLE } : {}))]);
      return tables;
    };
    const norm = value => window.ImportHistoriqueLogic.normalize(value);
    const addsOf = (from, table) => window.__TEST_CALLS__.slice(from).filter(call => call.type === 'AddRecord' && call.table === table);
    const projectModalShown = () => { const modal = document.getElementById('cp-project-modal'); return !!modal && !modal.classList.contains('cp-hidden'); };

    it('dossier sans N° OPE absent de Grist : « Créer dans Grist : … » écrit le projet TOUT DE SUITE (titre complet, acronyme, programme), sans fenêtre, le dit, et le lot est annulable (journal)', async function () {
      const key = norm(BARE_NAME);
      await open(bareTables(), key);
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(key, /^Créer dans Grist : 2025_SCIENCE/));
      await waitFor(() => addsOf(from, 'Projets').length > 0, 'le projet s\'écrit dans Grist', 8000);
      await waitFor(() => /✓/.test(resText(key)), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const added = addsOf(from, 'Projets')[0].fields;
      assertEqual(added.Projet, BARE_NAME, 'titre complet de l\'export');
      assertEqual(added.Acronyme, window.ImportHistoriqueLogic.defaultAcronyme(BARE_NAME), 'acronyme par défaut, jamais coupé');
      assertEqual(added.Programme, 1, 'programme FARE');
      assertFalse(projectModalShown(), 'aucune fenêtre de création');
      assertIncludes(resText(key), 'créé dans Grist', resText(key));
      assertIncludes(resText(key), 'annulable', resText(key));
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call)) && /ajout/.test(JSON.stringify(call)) && /Projets/.test(JSON.stringify(call))), 'l\'ajout est au journal du lot (annulable dans l\'import)');
      await waitFor(() => !fixButton(key, /^Créer dans Grist/), 'une fois créé, le dossier n\'est plus « absent de Grist »', 8000);
      K().unloadPage();
    });

    it('Grist refuse la création du projet : « ✕ Non écrit » avec la raison exacte, rien n\'est écrit, le bouton devient « Réessayer »', async function () {
      const key = norm(BARE_NAME);
      await open(bareTables(), key);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'droits insuffisants sur la table Projets';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /AddRecord/.test(action[0]) && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(fixButton(key, /^Créer dans Grist : 2025_SCIENCE/));
        await waitFor(() => /✕/.test(resText(key)), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(addsOf(from, 'Projets').length, 0, 'rien n\'est écrit');
      assertIncludes(resText(key), reason, 'la raison exacte : ' + resText(key));
      assertTrue(Array.from(group(key).querySelectorAll('[data-cg-fix]')).some(item => /Réessayer/.test(item.textContent)), 'un bouton « Réessayer »');
      assertFalse(projectModalShown(), 'aucune fenêtre');
      K().unloadPage();
    });

    // --- 10/12/2026 (Antoine, « Suivi zoonoses » : dossier sans N° OPE « Absent de Grist » alors que le projet existe : « juste afficher la ligne d'import, l'UI de l'onglet Import, via un bouton dans Structure ») ----
    // « Rattacher à un projet de Grist… » ouvre, SOUS le dossier, sa ligne d'import avec la liste « Quel projet de Grist ? » ; choisir un projet puis Valider ÉCRIT le lien tout de suite (aucune fenêtre « Écrire »).
    const ATTACH = /^Rattacher à un projet de Grist/;
    const embedOf = key => group(key).querySelector(`[data-cg-embed="${key}"]`);
    const editorOf = key => { const host = embedOf(key); return host ? host.querySelector('#ih-edit [data-ih-type="status"]') : null; };
    const rowsInImport = () => (IH().state.table ? IH().state.table.rows.map(row => row.key) : []);
    it('Absent de Grist : « Rattacher à un projet de Grist… » ouvre la ligne d\'import du dossier (même sans N° OPE) avec sa liste de projets ; choisir un projet ÉCRIT le lien tout de suite et le dit', async function () {
      const key = norm(BARE_NAME);
      await open(bareTables(), key);
      assertTrue(!!fixButton(key, ATTACH), 'le bouton est sur le dossier absent de Grist : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      assertTrue(!!fixButton(key, /^Créer dans Grist/), '« Créer dans Grist » reste proposé à côté');
      assertFalse(!!fixButton(key, /Ouvrir/), 'jamais un « Ouvrir »');
      const importRowsBefore = rowsInImport().length;
      K().click(fixButton(key, ATTACH));
      await waitFor(() => !!editorOf(key), 'la ligne d\'import prêtée s\'ouvre avec sa liste « Quel projet de Grist ? »', 8000);
      const options = Array.from(editorOf(key).querySelectorAll('option'));
      assertTrue(options.some(option => option.value === 'p:70'), 'la liste porte les projets de Grist (dont le projet 70) : ' + options.length + ' choix');
      assertFalse(options.some(option => /nouveau projet|ligne fille|Écarter|file d.attente/i.test(option.textContent)), 'seulement des projets : ce dossier n\'est pas écrit par « Écrire »');
      assertTrue(/Quel projet de Grist/.test(K().norm(embedOf(key).textContent)), 'c\'est la fenêtre de l\'import : « Quel projet de Grist ? »');
      assertDeepEqual(rowsInImport(), [key], 'pendant le prêt, le tableau ne contient que ce dossier');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      editorOf(key).value = 'p:70';
      editorOf(key).dispatchEvent(new Event('change', { bubbles: true }));
      K().click(embedOf(key).querySelector('[data-ih-edit-ok]'));
      await waitFor(() => projetsWith(from, 70).length > 0, 'le lien s\'écrit dans Grist', 8000);
      await waitFor(() => /✓/.test(resText(key)) || /même projet/.test(K().norm(embedOf(key) ? embedOf(key).textContent : '')), 'un message visible le dit', 6000);
      refreshOff();
      assertDeepEqual(projetsWith(from, 70)[0].fields, { Dossiers_UB_Invest: BARE_NAME }, 'le nom brut d\'UB Invest est relié au projet choisi, rien d\'autre');
      assertFalse(projectModalShown(), 'aucune fenêtre de projet');
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call)) && /Dossiers_UB_Invest/.test(JSON.stringify(call))), 'au journal du lot (annulable)');
      await waitFor(() => !fixButton(key, ATTACH), 'relié : plus « Absent de Grist »', 8000);
      K().click(group(key).querySelector('[data-cg-sembed]') || document.body); // referme / rouvre : le tableau d'import n'a jamais gardé ce dossier
      K().unloadPage();
    });

    it('le prêt d\'une ligne d\'un dossier sans N° OPE ne touche pas au tableau de l\'import : jamais écrit par « Écrire », jamais compté, rien au brouillon', async function () {
      const key = norm(BARE_NAME);
      await open(bareTables(), key);
      K().click(fixButton(key, ATTACH));
      await waitFor(() => !!editorOf(key), 'la ligne s\'ouvre', 8000);
      const dossiersDeLImport = IH().state.entries.length;
      assertTrue(dossiersDeLImport > 0 && !IH().state.entries.some(entry => entry.key === key), 'le dossier sans N° OPE n\'est pas parmi les dossiers de l\'import');
      assertEqual(IH().state.table.plan.actionCount, 0, 'aucune écriture prévue par « Écrire » pour ce dossier');
      assertFalse(IH().state.decisions.has(key), 'rien au brouillon pour ce dossier');
      K().click(group(key).querySelector('[data-cg-sembed]'));
      await waitFor(() => !embedOf(key), 'la ligne est rendue', 6000);
      assertEqual(IH().state.table.projects, dossiersDeLImport, 'le tableau de l\'import redevient celui de tous ses dossiers');
      assertFalse(rowsInImport().includes(key), 'le dossier sans N° OPE n\'y est pas');
      K().unloadPage();
    });

    it('Grist refuse le rattachement : l\'erreur exacte se lit sous le dossier, rien n\'est écrit, le dossier reste « Absent de Grist » avec son bouton', async function () {
      const key = norm(BARE_NAME);
      await open(bareTables(), key);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'droits insuffisants sur la table Projets';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Projets' && JSON.stringify(action).includes('Dossiers_UB_Invest'))) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(fixButton(key, ATTACH));
        await waitFor(() => !!editorOf(key), 'la ligne s\'ouvre', 8000);
        editorOf(key).value = 'p:70';
        editorOf(key).dispatchEvent(new Event('change', { bubbles: true }));
        K().click(embedOf(key).querySelector('[data-ih-edit-ok]'));
        await waitFor(() => K().norm(embedOf(key) ? embedOf(key).textContent : '').includes(reason), 'l\'erreur exacte est écrite dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(projetsWith(from, 70).length, 0, 'rien n\'est écrit');
      assertTrue(!!fixButton(key, ATTACH) || !!embedOf(key), 'le dossier n\'est pas devenu « trouvé » à tort');
      K().unloadPage();
    });

    // --- 10/12/2026 12:11 (Antoine : « pourquoi le faire en deux étapes ? ») : « C'est le même projet » puis « Garder Grist » / « Prendre UB Invest » = deux clics pour une seule décision. Chaque projet de Grist proposé a SA ligne
    // avec ses deux boutons ; chaque bouton relie le dossier à ce projet ET règle le nom en une seule écriture (un lot annulable). L'écart d'acronyme n'existe plus une fois le dossier relié.
    // (Le cas « Acronyme identique » garde le seul bouton « C'est le même projet » : suite-controle-aucune-fenetre.js ; un lien déjà posé avant ce correctif garde « Pas le même projet » : test plus bas.)
    const KEEP_BTN = /^Garder Grist : Programmation 2027/, TAKE_BTN = /^Prendre UB Invest : formation des personnels/, NOT_SAME = /^Pas le même projet/;
    const OLD_STEP = /^C'est le même projet/;
    const greenOk = key => /Aucun écart/.test(K().norm(group(key).textContent));
    const journalOf = async lot => { const table = await window.grist.docApi.fetchTable('Import_Journal'); return table.id.map((id, index) => Object.keys(table).reduce((row, col) => Object.assign(row, { [col]: table[col][index] }), {})).filter(row => row.Lot === lot); };
    it('un dossier sans N° OPE proche d\'un projet de Grist : UNE ligne par projet, « Garder Grist » et « Prendre UB Invest » sur la même ligne, plus d\'étape « C\'est le même projet » entre les deux, aucun « Ouvrir »', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables(), key);
      assertFalse(!!fixButton(key, OLD_STEP), 'plus de « C\'est le même projet » quand les acronymes diffèrent : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      assertFalse(!!fixButton(key, /Ouvrir/), 'aucun « Ouvrir » : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      const keep = fixButton(key, KEEP_BTN), take = fixButton(key, TAKE_BTN);
      assertTrue(!!keep && !!take, 'les deux boutons sont là : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      assertEqual(keep.closest('.cg-gf'), take.closest('.cg-gf'), 'sur la MÊME ligne (un projet, ses deux gestes)');
      const row = keep.closest('.cg-gap');
      assertTrue(!!row.querySelector('.cg-gt .cg-ref[data-cg-project="70"]'), 'le projet proposé est nommé, cliquable, dans la phrase de la ligne : ' + K().norm(row.textContent));
      assertTrue(!!fixButton(key, /^Rattacher à un projet de Grist/) && !!fixButton(key, /^Créer dans Grist/), 'et « Aucun de ces projets » reste : rattacher ou créer');
      K().unloadPage();
    });

    it('« Garder Grist : … » relie le dossier ET retient le nom en UNE écriture (un lot annulable), le dit, sans fenêtre ; l\'écart n\'existe plus', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables(), key);
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(key, KEEP_BTN));
      await waitFor(() => projetsWith(from, 70).length > 0, 'le lien et le nom s\'écrivent', 8000);
      await waitFor(() => /✓/.test(resText(key)), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertEqual(projetsWith(from, 70).length, 1, 'UNE seule écriture : ' + JSON.stringify(projetsWith(from, 70)));
      assertDeepEqual(projetsWith(from, 70)[0].fields, { Dossiers_UB_Invest: SAME_TITLE, Noms_UB_Invest: SAME_TITLE }, 'le dossier est relié ET le nom d\'UB Invest retenu, rien d\'autre (l\'acronyme de Grist ne bouge pas)');
      assertIncludes(resText(key), 'garde son acronyme', resText(key));
      assertFalse(projectModalShown(), 'aucune fenêtre');
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call)) && /Dossiers_UB_Invest/.test(JSON.stringify(call)) && /Noms_UB_Invest/.test(JSON.stringify(call))), 'la valeur d\'avant des DEUX colonnes est au journal (annulable)');
      await waitFor(() => !fixButton(key, KEEP_BTN) && !fixButton(key, TAKE_BTN), 'plus aucun bouton à cliquer : le dossier est relié et son nom réglé', 8000);
      assertFalse(!!fixButton(key, ACR_UB) || !!fixButton(key, ACR_GRIST), 'aucun écart d\'acronyme reste à régler');
      assertFalse(!!fixButton(key, /Ouvrir/), 'toujours aucun « Ouvrir »');
      assertEqual(await acrOf(70), LIKE, 'l\'acronyme de Grist est intact');
      K().unloadPage();
    });

    it('« Prendre UB Invest : … » relie le dossier ET écrit son nom comme acronyme en UNE écriture, annulable : le lot remet exactement le lien et l\'acronyme d\'avant', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables(), key);
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(key, TAKE_BTN));
      await waitFor(() => projetsWith(from, 70).length > 0, 'le lien et l\'acronyme s\'écrivent', 8000);
      await waitFor(() => /✓/.test(resText(key)), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertEqual(projetsWith(from, 70).length, 1, 'UNE seule écriture : ' + JSON.stringify(projetsWith(from, 70)));
      assertDeepEqual(projetsWith(from, 70)[0].fields, { Dossiers_UB_Invest: SAME_TITLE, Acronyme: SAME_TITLE });
      assertEqual(await acrOf(70), SAME_TITLE, 'l\'acronyme du projet est le nom d\'UB Invest');
      assertIncludes(resText(key), 'devient', resText(key));
      await waitFor(() => !fixButton(key, KEEP_BTN) && !fixButton(key, TAKE_BTN), 'plus aucun bouton à cliquer', 8000);
      // Annulable : le plan d'annulation du lot remet le lien vide et l'acronyme d'avant.
      const lot = /lot (LOT-[0-9T]+)/.exec(resText(key));
      assertTrue(!!lot, 'le message donne le lot : ' + resText(key));
      const rows = await journalOf(lot[1]), projets = await window.grist.docApi.fetchTable('Projets');
      const current = projets.id.map((id, index) => ({ id, Acronyme: projets.Acronyme[index], Dossiers_UB_Invest: projets.Dossiers_UB_Invest ? projets.Dossiers_UB_Invest[index] : '' }));
      const undo = window.ImportHistoriqueLogic.planUndo(rows, lot[1], { Projets: current });
      assertDeepEqual(undo.actions.map(action => [action[0], action[1], action[2], action[3]]), [['UpdateRecord', 'Projets', 70, { Dossiers_UB_Invest: '', Acronyme: LIKE }]], 'annuler le lot remet le lien vide et l\'acronyme d\'avant');
      K().unloadPage();
    });

    it('Grist refuse d\'écrire : « ✕ » avec la raison exacte, rien n\'est écrit, le dossier reste à relier (« Garder Grist » et « Prendre UB Invest » restent, « Réessayer »)', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables(), key);
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'droits insuffisants sur Projets.Dossiers_UB_Invest';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => action[0] === 'UpdateRecord' && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(fixButton(key, TAKE_BTN));
        await waitFor(() => /✕/.test(resText(key)), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(projetsWith(from, 70).length, 0, 'rien n\'est écrit');
      assertIncludes(resText(key), reason, 'la raison exacte : ' + resText(key));
      assertFalse(greenOk(key), 'jamais « Aucun écart » après un échec');
      assertTrue(!!fixButton(key, KEEP_BTN), 'l\'autre geste reste proposé : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      assertEqual(await acrOf(70), LIKE, 'l\'acronyme est intact');
      K().unloadPage();
    });

    it('un lien posé AVANT ce correctif (« C\'est le même projet » seul) : l\'écart d\'acronyme reste orange avec « Prendre UB Invest » / « Garder Grist » ET « Pas le même projet », qui détache le dossier (Dossiers_UB_Invest vidé du nom)', async function () {
      const key = norm(SAME_TITLE);
      const tables = bareTables(); tables.Projets = tables.Projets.map(item => (item.id === 70 ? Object.assign({}, item, { Dossiers_UB_Invest: SAME_TITLE }) : item));
      await open(tables, key);
      assertTrue(!!fixButton(key, ACR_UB) && !!fixButton(key, ACR_GRIST), 'l\'écart reste à régler : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      assertFalse(greenOk(key), 'jamais « Aucun écart » : les acronymes diffèrent');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(key, NOT_SAME));
      await waitFor(() => projetsWith(from, 70).length > 0, 'le détachement s\'écrit', 8000);
      await waitFor(() => !!fixButton(key, KEEP_BTN), 'les deux gestes du projet proposé reviennent', 8000);
      refreshOff();
      assertDeepEqual(projetsWith(from, 70)[0].fields, { Dossiers_UB_Invest: '' }, 'le nom est retiré de la colonne');
      assertFalse(projectModalShown(), 'aucune fenêtre');
      K().unloadPage();
    });

    // --- 10/12/2026 (Antoine, NanOVEctors_Lysoso / Nouvelles céramiques : « pas les mêmes montants, pas les mêmes OPE et pourtant le changement de l'un change l'autre, ça fait 3 fois que je corrige ») ---------------
    // Deux projets de Grist dont les noms sont CROISÉS par rapport à UB Invest : chacun porte l'acronyme de l'autre. Le dossier se retrouve par son N° OPE (jamais par le nom), l'écriture d'un acronyme ne touche que SON projet.
    const CROSS_A = 'Nouvelles céramiques', CROSS_B = 'NanOVEctors_Lysoso', OPE_A = 'OPE-2024-0426', OPE_B = 'OPE-2025-0792';
    const crossTables = () => {
      const k = K(), tables = k.stressTables();
      tables.Lignes_OPE = tables.Lignes_OPE.concat([k.lg(80, OPE_A, { Montant_attribue: 14000 }), k.lg(81, OPE_B, { Montant_attribue: 13000 })]);
      // Grist : le projet de l'OPE 0426 s'appelle « NanOVEctors_Lysoso », celui de l'OPE 0792 « Nouvelles céramiques » ; UB Invest dit l'inverse.
      tables.Projets = tables.Projets.concat([k.proj(80, CROSS_B, { Ligne_OPE: ['L', 80] }), k.proj(81, CROSS_A, { Ligne_OPE: ['L', 81] })]);
      tables.Import_Financements = tables.Import_Financements.concat([k.exp(95, CROSS_A, OPE_A, 'InnovationS', { Montant_attribue: 14000 }), k.exp(96, CROSS_B, OPE_B, 'InnovationS', { Montant_attribue: 13000 })]);
      return tables;
    };
    const acrWrites = from => dataWrites(from).filter(call => call.table === 'Projets' && call.fields && call.fields.Acronyme !== undefined);
    const A_UB = /^Prendre UB Invest : Nouvelles céramiques/, B_UB = /^Prendre UB Invest : NanOVEctors_Lysoso/;
    // Les lignes du journal du lot (Import_Journal) pour une table : une ligne par opération de l'import (les migrations du widget au démarrage n'y sont pas).
    const journalOps = (from, table) => window.__TEST_CALLS__.slice(from).filter(call => call.type === 'AddRecord' && call.table === 'Import_Journal' && call.fields && new RegExp(table).test(JSON.stringify(call.fields)));
    const openRow = async key => { if (!group(key) || !fixButtons(key).length) { K().click(K().byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`)); await waitFor(() => !!group(key) && fixButtons(key).length > 0, key + ' : le dossier est déplié', 6000); } };
    it('noms CROISÉS (projet de l\'OPE 0426 nommé comme le dossier de l\'OPE 0792 et inversement) : chaque dossier est rapproché par son N° OPE ; « Écrire maintenant » sur l\'un n\'écrit QUE son projet (jamais le choix posé plus tôt sur l\'autre), l\'autre reste intact puis s\'écrit à son tour', async function () {
      const keyA = norm(CROSS_A), keyB = norm(CROSS_B);
      await open(crossTables(), keyB);
      // Chaque dossier est devant SON projet (par l'OPE).
      assertIncludes(K().norm(group(keyB).textContent), OPE_B, 'le dossier « ' + CROSS_B + ' » porte son OPE : ' + K().norm(group(keyB).textContent).slice(0, 300));
      // 1. Un choix est posé sur le dossier B (« Prendre UB Invest ») puis laissé en attente : « Retour » dans la fenêtre.
      const pending = await clickFix(keyB, B_UB);
      assertTrue(pending.modal, 'la fenêtre « Écrire » s\'ouvre pour B');
      K().click(writeModal().querySelector('[data-ih-write-cancel]'));
      await waitFor(() => !modalOpen(), 'retour : la fenêtre se ferme', 4000);
      // 2. « Écrire maintenant » sur le dossier A : seul le projet de l'OPE 0426 (id 80) est écrit.
      await openRow(keyA);
      const from = window.__TEST_CALLS__.length;
      const { modal } = await clickFix(keyA, A_UB);
      assertTrue(modal, 'la fenêtre « Écrire » s\'ouvre pour A');
      assertFalse(/NanOVEctors_Lysoso/.test(K().norm(writeModal().textContent)) && /OPE-2025-0792/.test(K().norm(writeModal().textContent)), 'la fenêtre n\'annonce pas l\'écriture de l\'autre dossier : ' + K().norm(writeModal().textContent).slice(0, 400));
      await confirmAndWrite();
      assertDeepEqual(acrWrites(from).map(call => [Number(call.id), call.fields.Acronyme]), [[80, CROSS_A]], 'SEUL le projet de l\'OPE ' + OPE_A + ' (id 80) reçoit son acronyme, jamais celui de l\'OPE ' + OPE_B + ' (choix en attente) : ' + JSON.stringify(dataWrites(from).filter(call => call.table === 'Projets')).slice(0, 600));
      assertEqual(journalOps(from, 'Projets').length, 1, 'le lot du journal n\'écrit qu\'UN projet (ce dossier) : ' + JSON.stringify(journalOps(from, 'Projets')).slice(0, 400));
      // 3. Le choix du dossier B est toujours en attente (« à écrire »), intact : « Écrire maintenant » sur B l'écrit à son tour, sur SON projet (id 81) seulement.
      await CG_REFRESH();
      if (!group(keyB) || !K().norm(group(keyB).textContent).includes(OPE_B)) K().click(K().byId('cg-stbl').querySelector(`[data-cg-srow="${keyB}"]`));
      await waitFor(() => !!group(keyB) && K().norm(group(keyB).textContent).includes(OPE_B), 'le dossier B est déplié (son OPE s\'affiche)', 6000);
      assertFalse(new RegExp(OPE_A).test(K().norm(group(keyB).textContent)), 'le dossier B ne montre pas l\'OPE de l\'autre');
      assertIncludes(K().norm(group(keyB).textContent), 'à écrire', 'le choix du dossier B attend toujours : ' + K().norm(group(keyB).textContent).slice(0, 400));
      const second = window.__TEST_CALLS__.length;
      K().click(group(keyB).querySelector('[data-cg-write]'));
      await waitFor(modalOpen, 'la fenêtre « Écrire » s\'ouvre pour B', 8000);
      await confirmAndWrite();
      assertDeepEqual(acrWrites(second).map(call => [Number(call.id), call.fields.Acronyme]), [[81, CROSS_B]], 'seul le projet de l\'OPE ' + OPE_B + ' (id 81) reçoit son acronyme : ' + JSON.stringify(dataWrites(second).filter(call => call.table === 'Projets')).slice(0, 400));
      K().unloadPage();
    });

    // --- 10/12/2026 12:16 (Antoine, avant/après « qui tourne en boucle ») : les DEUX projets de Grist portent le MÊME acronyme « Nouvelles céramiques » ; UB Invest nomme l'un « NanOVEctors_Lysoso » (OPE 0792) et
    // l'autre « Nouvelles céramiques » (OPE 0426). Après « Écrire maintenant » sur 0792, Antoine voyait LES DEUX projets nommés « NanOVEctors_Lysoso ». L'écriture se fait par l'id de ligne Grist : une seule ligne bouge.
    const sameAcrTables = () => {
      const k = K(), tables = k.stressTables();
      tables.Lignes_OPE = tables.Lignes_OPE.concat([k.lg(80, OPE_A, { Montant_attribue: 14000 }), k.lg(81, OPE_B, { Montant_attribue: 13000 })]);
      tables.Projets = tables.Projets.concat([k.proj(80, CROSS_A, { Ligne_OPE: ['L', 80] }), k.proj(81, CROSS_A, { Ligne_OPE: ['L', 81] })]);
      tables.Import_Financements = tables.Import_Financements.concat([k.exp(95, CROSS_A, OPE_A, 'InnovationS', { Montant_attribue: 14000 }), k.exp(96, CROSS_B, OPE_B, 'InnovationS', { Montant_attribue: 13000 })]);
      return tables;
    };
    // La table du mock, relue comme Grist la rend (colonnes) : l'acronyme d'une ligne de Projets, par son id.
    const acrOf = async id => { const table = await window.grist.docApi.fetchTable('Projets'); return table.Acronyme[table.id.indexOf(id)]; };
    it('MÊME acronyme dans Grist sur deux projets (OPE 0426 et OPE 0792) : « Écrire maintenant » sur le dossier de l\'OPE 0792 ne change QUE ce projet (id 81), l\'autre garde son acronyme et reste « Aucun écart »', async function () {
      const keyA = norm(CROSS_A), keyB = norm(CROSS_B);
      await open(sameAcrTables(), keyB);
      const from = window.__TEST_CALLS__.length;
      const { modal } = await clickFix(keyB, B_UB);
      assertTrue(modal, 'la fenêtre « Écrire » s\'ouvre');
      await confirmAndWrite();
      assertDeepEqual(acrWrites(from).map(call => [Number(call.id), call.fields.Acronyme]), [[81, CROSS_B]], 'une seule ligne écrite : ' + JSON.stringify(dataWrites(from).filter(call => call.table === 'Projets')).slice(0, 500));
      assertEqual(await acrOf(80), CROSS_A, 'le projet de l\'OPE 0426 garde « ' + CROSS_A + ' »');
      assertEqual(await acrOf(81), CROSS_B, 'le projet de l\'OPE 0792 prend « ' + CROSS_B + ' »');
      // La page, relue : le dossier de l'OPE 0426 n'a aucun écart d'acronyme (il ne propose rien d'écrire).
      await CG_REFRESH();
      K().click(K().byId('cg-stbl').querySelector(`[data-cg-srow="${keyA}"]`));
      await waitFor(() => !!group(keyA), 'le dossier « ' + CROSS_A + ' » est déplié', 6000);
      const textA = K().norm(group(keyA).textContent);
      assertTrue(!/Acronyme différent/.test(textA), 'aucun écart d\'acronyme sur le dossier de l\'OPE 0426 : ' + textA.slice(0, 400));
      assertTrue(!fixButtons(keyA).some(item => /Prendre UB Invest|Garder Grist/.test(item.textContent)), 'rien à écrire sur lui : ' + fixButtons(keyA).map(item => item.textContent).join(' | '));
      K().unloadPage();
    });

    // Un dossier sans N° OPE retrouvé : « Écrire » ne l'écrit jamais (l'import ne traite que les lignes avec N° OPE), donc programme, titre complet et acronyme s'écrivent tout de suite dans la fiche du projet.
    const PROG_UB ={ gap: /Programme/, text: /^Prendre UB Invest/ };
    it('dossier sans N° OPE retrouvé, programme différent : « Prendre UB Invest : SAT » écrit le programme du projet tout de suite (lot annulable) et le dit', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables({ alias: true, programme: 'SAT' }), key);
      assertFalse(!!fixButton(key, /Ouvrir/), 'aucun « Ouvrir » : ' + fixButtons(key).map(item => item.textContent).join(' | '));
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(fixButton(key, PROG_UB));
      await waitFor(() => projetsWith(from, 70).length > 0, 'le programme s\'écrit', 8000);
      await waitFor(() => /✓/.test(resText(key)), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertDeepEqual(projetsWith(from, 70)[0].fields, { Programme: 2 }, 'le programme SAT (id 2) du projet');
      assertIncludes(resText(key), 'Programme', resText(key));
      assertIncludes(resText(key), 'annulable', resText(key));
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call)) && /Programme/.test(JSON.stringify(call))), 'la valeur d\'avant est au journal');
      K().unloadPage();
    });

    it('dossier sans N° OPE retrouvé par un nom retenu : le titre complet de Grist n\'est jamais comparé à ce nom, aucune alerte de titre (le dossier n\'attend rien)', async function () {
      const key = norm(SAME_TITLE);
      await open(bareTables({ alias: true }), key);
      const text = K().norm(group(key).textContent);
      assertTrue(!/Titre complet différent|Titre différent/.test(text), 'aucune alerte de titre : ' + text.slice(0, 300));
      assertTrue(!fixButton(key, TITLE_UB) && !fixButton(key, TITLE_GRIST), 'aucun bouton sur le titre');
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

    // --- 10/12/2026 12:30 (Antoine, SPARK) : « les écritures croisées passées ont renommé des projets Grist en « Advancing Ebselen » ». Trois projets de Grist portent ce nom ; UB Invest nomme les trois dossiers
    // « Advancing Ebselen », « Clinical diagnostic tool » et « Long-read sequencing ». Le journal de l'import a gardé l'acronyme d'avant des deux projets écrasés : un bandeau le dit, UN clic les rétablit en un lot annulable.
    const SPARK_NAMES = ['Advancing Ebselen', 'Clinical diagnostic tool', 'Long-read sequencing'];
    const sparkTables = options => {
      const k = K(), journal = (id, from, to, extra) => Object.assign({ id: id + 900, Lot: 'LOT-2026-12-09T10-00-00', Horodatage: '2026-12-09T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: id, Operation: 'modif', Apres: JSON.stringify({ Acronyme: to }), Avant: JSON.stringify({ Acronyme: from }), Annule: false }, extra);
      return {
        Projets: [
          k.proj(1, SPARK_NAMES[0], { Ligne_OPE: ['L', 1] }),
          k.proj(2, SPARK_NAMES[0], { Projet: 'Clinical diagnostic tool : outil de diagnostic clinique', Ligne_OPE: ['L', 2] }),
          k.proj(3, SPARK_NAMES[0], { Projet: 'Long-read sequencing : séquençage de longs fragments', Ligne_OPE: ['L', 3] })
        ],
        Programmes: [{ id: 1, Programme: 'SPARK' }],
        Lignes_OPE: [k.lg(1, 'OPE-2026-0690', { Montant_attribue: 75000 }), k.lg(2, 'OPE-2026-0697', { Montant_attribue: 75000 }), k.lg(3, 'OPE-2026-0701', { Montant_attribue: 75000 })],
        Import_Financements: [
          k.exp(1, SPARK_NAMES[0], 'OPE-2026-0690', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' }),
          k.exp(2, SPARK_NAMES[1], 'OPE-2026-0697', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' }),
          k.exp(3, SPARK_NAMES[2], 'OPE-2026-0701', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' })
        ],
        Import_Journal: options && options.noJournal ? [{ id: 1, Lot: 'LOT-AUTRE', Horodatage: '2026-12-01T10:00:00.000Z', Table_modifiee: 'Lignes_OPE', Ligne: 1, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }]
          : [journal(2, SPARK_NAMES[1], SPARK_NAMES[0]), journal(3, SPARK_NAMES[2], SPARK_NAMES[0])]
      };
    };
    const owBar = () => root().querySelector('#cg-owbar:not([hidden])');
    const openSpark = async options => { const kit = K(); kit.unloadPage(); await kit.loadPage(sparkTables(options), { schema: true }); kit.toStructureOpen(); };
    const noticeText = () => { const notice = root().querySelector('#cg-notice:not([hidden])'); return notice ? K().norm(notice.textContent) : ''; };

    it('SPARK (Antoine, 10/12) : le bandeau compte les 2 acronymes écrasés, un clic remet « Clinical diagnostic tool » et « Long-read sequencing » en un lot annulable, le projet 1 n\'est pas touché', async function () {
      await openSpark();
      assertTrue(!!owBar(), 'le bandeau orange est là');
      assertIncludes(K().norm(owBar().textContent), '2 acronymes écrasés', K().norm(owBar().textContent));
      assertIncludes(K().norm(owBar().textContent), '« Advancing Ebselen » redevient « Clinical diagnostic tool »', K().norm(owBar().textContent));
      const button = owBar().querySelector('[data-cg-owall]');
      assertIncludes(K().norm(button.textContent), 'Rétablir les acronymes d\'avant (2)');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(button);
      await waitFor(() => dataWrites(from).filter(call => call.table === 'Projets').length >= 2, 'les deux acronymes s\'écrivent', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = dataWrites(from).filter(call => call.table === 'Projets');
      assertDeepEqual(writes.map(call => [Number(call.id), call.fields]).sort((a, b) => a[0] - b[0]), [[2, { Acronyme: SPARK_NAMES[1] }], [3, { Acronyme: SPARK_NAMES[2] }]], 'chaque projet retrouve SON acronyme, aucune autre colonne, le projet 1 n\'est pas écrit : ' + JSON.stringify(writes).slice(0, 300));
      assertEqual(await acrOf(1), SPARK_NAMES[0], 'le projet 1 garde « Advancing Ebselen »');
      assertEqual(await acrOf(2), SPARK_NAMES[1]);
      assertEqual(await acrOf(3), SPARK_NAMES[2]);
      assertIncludes(noticeText(), '2 acronymes d\'avant rétablis', noticeText());
      assertIncludes(noticeText(), 'annulable', noticeText());
      await waitFor(() => !owBar(), 'le bandeau disparaît : plus rien d\'écrasé, et il ne propose JAMAIS de défaire sa propre réparation', 6000);
      // Annulable : la valeur d'avant est au journal, et le plan d'annulation du lot remet exactement les acronymes écrasés.
      const L = window.ImportHistoriqueLogic, journalCalls = window.__TEST_CALLS__.slice(from).filter(call => /Import_Journal/.test(JSON.stringify(call)) && /Projets/.test(JSON.stringify(call)));
      assertTrue(journalCalls.length > 0, 'le lot est au journal : ' + JSON.stringify(window.__TEST_CALLS__.slice(from)).slice(0, 300));
      const journalTable = await window.grist.docApi.fetchTable('Import_Journal'), rows = journalTable.id.map((id, index) => Object.keys(journalTable).reduce((row, col) => Object.assign(row, { [col]: journalTable[col][index] }), {}));
      const lot = rows.map(row => row.Lot).filter(name => /^LOT-/.test(name) && name !== 'LOT-2026-12-09T10-00-00').pop();
      assertTrue(!!lot, 'un nouveau lot est au journal : ' + rows.map(row => row.Lot).join(','));
      const projets = await window.grist.docApi.fetchTable('Projets'), asRows = projets.id.map((id, index) => ({ id, Acronyme: projets.Acronyme[index] }));
      const undo = L.planUndo(rows, lot, { Projets: asRows });
      assertDeepEqual(undo.actions.map(action => [action[0], action[1], action[2], action[3]]).sort((a, b) => a[2] - b[2]), [['UpdateRecord', 'Projets', 2, { Acronyme: SPARK_NAMES[0] }], ['UpdateRecord', 'Projets', 3, { Acronyme: SPARK_NAMES[0] }]], 'annuler le lot remet les acronymes écrasés');
      K().unloadPage();
    });

    it('Grist refuse l\'écriture des acronymes écrasés : « ✕ Acronymes non rétablis » avec la raison exacte, rien n\'est écrit, le bouton devient « Réessayer »', async function () {
      await openSpark();
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Acronyme en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(owBar().querySelector('[data-cg-owall]'));
        await waitFor(() => /✕/.test(noticeText()), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(dataWrites(from).filter(call => call.table === 'Projets').length, 0, 'rien n\'est écrit');
      assertIncludes(noticeText(), reason, 'la raison exacte : ' + noticeText());
      assertIncludes(K().norm(owBar().querySelector('[data-cg-owall]').textContent), 'Réessayer');
      assertEqual(await acrOf(2), SPARK_NAMES[0], 'les acronymes sont intacts');
      K().unloadPage();
    });

    it('un acronyme modifié entre l\'affichage du bandeau et le clic n\'est pas écrasé : il est laissé tel quel et dit', async function () {
      await openSpark();
      const button = owBar().querySelector('[data-cg-owall]');
      const table = await window.grist.docApi.fetchTable('Projets');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Projets', 2, { Acronyme: 'Renommé pendant ce temps' }]]); // quelqu'un le renomme ailleurs
      const from = window.__TEST_CALLS__.length;
      K().click(button);
      await waitFor(() => /✓|✕/.test(noticeText()) && dataWrites(from).some(call => call.table === 'Projets'), 'la page répond', 8000);
      assertEqual(await acrOf(2), 'Renommé pendant ce temps', 'le projet 2 n\'est pas écrasé une seconde fois');
      assertEqual(await acrOf(3), SPARK_NAMES[2], 'le projet 3 est rétabli');
      assertIncludes(noticeText(), 'laissé tel quel', noticeText());
      assertTrue(!!table, 'table lue');
      K().unloadPage();
    });

    it('un journal sans écriture sur les acronymes : aucun bandeau (rien n\'est inventé, le Dashboard ne propose rien sans preuve)', async function () {
      await openSpark({ noJournal: true });
      assertFalse(!!owBar(), 'pas de bandeau sans preuve du journal');
      K().unloadPage();
    });

    // --- 10/12/2026 15:07 (Antoine, « 24h de l'innovation mars 2027 ») : budget de 15 000 € saisi sur l'OPE n° 1 de la fiche, ligne OPE-2026-0673 rangée sur l'OPE n° 2 ; Structure voit l'OPE, Montants dit « sans OPE ».
    // « Si un projet a une OPE 2 ou plus sans OPE 1, c'est un bug qui aurait dû être identifié » : le contrôle de gestion le dit, et UN clic remet l'OPE en OPE 1 (la ligne monte, le budget reste), sans rien ouvrir, en un lot annulable.
    const RANG_NAME = 'Les 24h de l\'innovation mars 2027';
    const rangTables = options => {
      const k = K(), empty = () => ({ Ligne_OPE: null, Ligne_OPE_2: null, Ligne_OPE_3: null, Ligne_OPE_4: null, c2026_M10_Fonctionnement: null, c2026_M10_Fonctionnement_2: null, Commentaire_ligne_OPE: '', Commentaire_ligne_OPE_2: '' });
      const projets = [
        k.proj(1, RANG_NAME, Object.assign(empty(), { Ligne_OPE_2: ['L', 1], c2026_M10_Fonctionnement: 15000, Commentaire_ligne_OPE_2: 'à suivre en mars' })),
        k.proj(2, 'PROJET-EN-ORDRE', Object.assign(empty(), { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 20000 }))
      ];
      const lignes = [k.lg(1, 'OPE-2026-0673', { Montant_attribue: 15000 }), k.lg(2, 'OPE-2026-0100', { Montant_attribue: 20000 })];
      const imports = [k.exp(1, RANG_NAME, 'OPE-2026-0673', 'InnovationS', { Montant_attribue: 15000 }), k.exp(2, 'PROJET-EN-ORDRE', 'OPE-2026-0100', 'InnovationS', { Montant_attribue: 20000 })];
      if (options && options.stuck) {
        projets.push(k.proj(3, 'DEUX-BUDGETS', Object.assign(empty(), { Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 5000, c2026_M10_Fonctionnement_2: 9000 })));
        lignes.push(k.lg(3, 'OPE-2026-0200', { Montant_attribue: 9000 }));
        imports.push(k.exp(3, 'DEUX-BUDGETS', 'OPE-2026-0200', 'InnovationS', { Montant_attribue: 9000 }));
      }
      return { Projets: projets, Programmes: [{ id: 1, Programme: 'FARE' }], Lignes_OPE: lignes, Import_Financements: imports, Import_Journal: [] };
    };
    const rgBar = () => root().querySelector('#cg-rgbar:not([hidden])');
    const rgButton = () => rgBar() && rgBar().querySelector('button[data-cg-rangs]');
    const projetRow = async id => { const table = await window.grist.docApi.fetchTable('Projets'), at = table.id.indexOf(id); return Object.keys(table).reduce((row, col) => Object.assign(row, { [col]: table[col][at] }), {}); };
    const unitsOf = name => window.ControlGestionPage.state.model.units.filter(unit => unit.projects.some(project => project.acronyme === name));
    const openRang = async options => { const kit = K(); kit.unloadPage(); await kit.loadPage(rangTables(options), { schema: true }); await waitFor(() => !!rgBar(), 'le bandeau des OPE mal rangées est affiché', 6000); };

    it('Antoine, « 24h de l\'innovation » : Montants dit « sans OPE » (budget en OPE 1, ligne en OPE 2) ; le bandeau le dit avec son bouton ; UN clic range la ligne en OPE 1, le budget reste, un message ✓ le dit, Montants retrouve l\'OPE, le lot est annulable', async function () {
      await openRang();
      assertEqual(unitsOf(RANG_NAME).length, 2, 'avant : deux lignes dans Montants (budget d\'un côté, ligne OPE de l\'autre)');
      assertTrue(unitsOf(RANG_NAME).some(unit => unit.noLine), 'avant : « sans OPE »');
      assertIncludes(K().norm(rgBar().textContent), '1 projet', K().norm(rgBar().textContent));
      assertIncludes(K().norm(rgBar().textContent), RANG_NAME, 'le bandeau nomme le projet');
      assertIncludes(K().norm(rgBar().textContent), 'sans OPE 1');
      assertIncludes(K().norm(rgButton().textContent), 'Remettre en ordre (1)');
      assertFalse(/Ouvrir/.test(K().norm(rgBar().textContent)), 'rien à ouvrir : le correctif écrit');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(rgButton());
      await waitFor(() => dataWrites(from).filter(call => call.table === 'Projets').length >= 1, 'le projet s\'écrit', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = dataWrites(from).filter(call => call.table === 'Projets');
      assertEqual(writes.length, 1, 'un seul projet est écrit (le projet en ordre n\'est pas touché) : ' + JSON.stringify(writes).slice(0, 300));
      assertEqual(Number(writes[0].id), 1);
      const row = await projetRow(1);
      assertDeepEqual(row.Ligne_OPE, ['L', 1], 'la ligne est en OPE 1');
      assertTrue(!row.Ligne_OPE_2 || row.Ligne_OPE_2.length <= 1, 'plus rien en OPE 2 : ' + JSON.stringify(row.Ligne_OPE_2));
      assertEqual(row.c2026_M10_Fonctionnement, 15000, 'le budget saisi reste où il est');
      assertEqual(row.Commentaire_ligne_OPE, 'à suivre en mars', 'ce que l\'OPE 2 portait de plus la suit');
      assertDeepEqual((await projetRow(2)).Ligne_OPE, ['L', 2], 'le projet en ordre n\'est pas touché');
      assertIncludes(noticeText(), '1 projet remis en ordre', noticeText());
      assertIncludes(noticeText(), 'annulable', noticeText());
      await waitFor(() => !rgBar(), 'le bandeau disparaît : plus rien de mal rangé', 6000);
      await waitFor(() => unitsOf(RANG_NAME).length === 1, 'Montants relit les tables', 6000);
      const unit = unitsOf(RANG_NAME)[0];
      assertFalse(unit.noLine, 'plus « sans OPE »');
      assertDeepEqual(unit.codes, ['OPE-2026-0673']);
      assertEqual(unit.attP, 15000, 'le budget de la fiche est maintenant sur l\'OPE : plus d\'écart avec UB Invest');
      assertTrue(!unit.cases.includes('sans-ope') && !unit.cases.includes('budget'), 'plus aucune anomalie : ' + unit.cases.join(','));
      // Annulable : le plan d'annulation du lot remet exactement le projet comme avant.
      const L = window.ImportHistoriqueLogic, journalTable = await window.grist.docApi.fetchTable('Import_Journal');
      const rows = journalTable.id.map((id, index) => Object.keys(journalTable).reduce((acc, col) => Object.assign(acc, { [col]: journalTable[col][index] }), {}));
      const lot = rows.map(item => item.Lot).filter(name => /^LOT-/.test(name)).pop();
      assertTrue(!!lot, 'un lot est au journal : ' + rows.map(item => item.Lot).join(','));
      const projetsNow = await window.grist.docApi.fetchTable('Projets'), asRows = projetsNow.id.map((id, index) => Object.keys(projetsNow).reduce((acc, col) => Object.assign(acc, { [col]: projetsNow[col][index] }), {}));
      const undo = L.planUndo(rows, lot, { Projets: asRows });
      const restore = undo.actions.find(action => action[1] === 'Projets' && action[2] === 1);
      assertTrue(!!restore, 'annuler le lot remet le projet : ' + JSON.stringify(undo.actions).slice(0, 300));
      assertDeepEqual(restore[3].Ligne_OPE_2, ['L', 1], 'la ligne retrouve son rang d\'avant'); assertTrue(!restore[3].Ligne_OPE || restore[3].Ligne_OPE.length <= 1, 'l\'OPE 1 retrouve son vide');
      K().unloadPage();
    });

    it('le même bandeau est dans la vue Structure (une seule fois), avec le même bouton', async function () {
      await openRang();
      K().toStructureOpen();
      assertTrue(!!rgBar(), 'le bandeau est dans Structure');
      assertEqual(root().querySelectorAll('#cg-rgbar').length, 1);
      assertIncludes(K().norm(rgButton().textContent), 'Remettre en ordre (1)');
      K().unloadPage();
    });

    it('Grist refuse l\'écriture : « ✕ OPE non remises en ordre » avec la raison exacte, rien n\'est écrit, le bouton devient « Réessayer »', async function () {
      await openRang();
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Ligne_OPE en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Projets')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length;
      try {
        K().click(rgButton());
        await waitFor(() => /✕/.test(noticeText()), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(dataWrites(from).filter(call => call.table === 'Projets').length, 0, 'rien n\'est écrit');
      assertIncludes(noticeText(), reason, 'la raison exacte : ' + noticeText());
      assertIncludes(K().norm(rgButton().textContent), 'Réessayer');
      assertDeepEqual((await projetRow(1)).Ligne_OPE_2, ['L', 1], 'le projet est intact');
      K().unloadPage();
    });

    it('un projet dont l\'OPE 1 et l\'OPE 2 ont chacune saisi un budget différent : dit avec sa raison, jamais fusionné au hasard ; son seul bouton ouvre la fiche (le widget ne peut pas choisir), l\'autre projet se range seul', async function () {
      await openRang({ stuck: true });
      assertIncludes(K().norm(rgBar().textContent), 'DEUX-BUDGETS');
      assertIncludes(K().norm(rgBar().textContent), 'chacune saisi une valeur différente'); assertIncludes(K().norm(rgBar().textContent), 'c2026 M10 Fonctionnement', 'la colonne en conflit est nommée');
      assertTrue(!!rgBar().querySelector('.cg-act[data-cg-project="3"]'), 'zéro impasse : « Ouvrir la fiche » est là');
      assertIncludes(K().norm(rgButton().textContent), 'Remettre en ordre (1)', 'le bouton ne range que ce qui se range');
      assertEqual(rgButton().getAttribute('data-cg-rangs'), '1');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(rgButton());
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 8000);
      refreshOff();
      assertEqual(dataWrites(from).filter(call => call.table === 'Projets').map(call => Number(call.id)).join(','), '1', 'seul le projet 1 est écrit');
      const stuck = await projetRow(3);
      assertDeepEqual(stuck.Ligne_OPE_2, ['L', 3], 'le projet bloqué n\'est pas touché'); assertEqual(stuck.c2026_M10_Fonctionnement, 5000); assertEqual(stuck.c2026_M10_Fonctionnement_2, 9000);
      await waitFor(() => !!rgBar() && !rgBar().querySelector('button[data-cg-rangs]'), 'il ne reste que le projet à ranger à la main', 6000);
      K().unloadPage();
    });

  });
})();
