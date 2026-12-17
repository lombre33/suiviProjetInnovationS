/**
 * Non-regression suite : modale projet, la petite croix qui retire une pièce jointe (15/12/2026, Antoine : « pouvoir supprimer les pdf/pj depuis ici dans la
 * modale via petite croix », capture des champs « Notification signée » et « Convention de reversement »).
 *
 * Règle testée (générale, pas seulement les deux champs d'aujourd'hui) : TOUT champ pièce jointe de la fiche (`[data-cp-attachments]`, trouvé dans la page,
 * jamais une liste écrite ici) porte une croix par fichier ; la croix retire le fichier de la cellule Grist (jamais du document), par le numéro de ligne, tout de
 * suite et sans confirmation ; le retrait passe par la pile commune (Ctrl+Z / Ctrl+Y, même fenêtre ouverte) ; la ligne le dit à sa place (« retiré · Annuler »),
 * un refus de Grist s'affiche avec sa raison exacte et « Réessayer » ; aucune hauteur en plus, même avec des noms de fichier de 140 caractères.
 * Aucun vrai Grist : le faux Grist des tests (tests/mock-grist.js) ; _grist_Attachments y donne les noms de fichier.
 */
(function () {
  'use strict';

  const U = () => window.CoreUndo;
  const modal = () => document.getElementById('cp-project-modal');
  const containers = () => Array.from(modal().querySelectorAll('[data-cp-attachments]'));
  const field = col => modal().querySelector(`[data-cp-attachments="${col}"]`);
  const rows = col => Array.from(field(col).querySelectorAll('.cp-attachment'));
  const rowNames = col => rows(col).map(row => row.querySelector('.cp-attachment-link, .cp-attachment-name').textContent);
  const crossOf = (col, index) => rows(col)[index].querySelector('[data-cp-attachment-remove]');
  const undoBtnOf = (col, index) => rows(col)[index].querySelector('[data-cp-attachment-undo]');
  const writes = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord');
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));

  // Les valeurs de départ de chaque champ : (numéros de fichier, noms) ; une colonne par champ trouvé dans la fiche.
  const NAMES = { 501: 'Notification_Projet_TERHUMEN-3.pdf', 502: 'Contrat d\'engagement - TERHUMEN BL PB NL.pdf', 503: '2025-420_Convention_TERHUMEN_Ub_UBM.pdf', 504: 'VT261208_TERHUMEN.pdf' };
  const LONG = n => `Convention_de_reversement_${'très-longue-pièce-jointe-'.repeat(5)}${n}.pdf`; // ≈ 140 caractères

  // Ouvre la fiche de CONVENTIX avec, dans CHAQUE champ pièce jointe de la page, les fichiers `start[colonne]` (par défaut : deux fichiers).
  async function openWithFiles(start = {}, names = NAMES) {
    window.ProjectModal.open(); // une fois sans projet : sert à trouver les champs pièce jointe de la fiche
    const columns = containers().map(el => el.dataset.cpAttachments);
    assertTrue(columns.length >= 2, 'la fiche a au moins deux champs pièce jointe');
    const raw = await window.grist.docApi.fetchTable('Projets');
    const at = raw.Acronyme.indexOf('CONVENTIX');
    columns.forEach((col, i) => { raw[col] = raw.id.map((id, j) => (j === at ? ['L', ...(start[col] || (i === 0 ? [501, 502] : [503, 504, 501]))] : null)); });
    window.__mockSetTable('Projets', raw);
    window.__mockSetTable('_grist_Attachments', { id: Object.keys(names).map(Number), fileName: Object.values(names) });
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    U()._reset();
    const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
    window.ProjectModal.open(record);
    await waitFor(() => columns.every(col => field(col).querySelector('.cp-attachment')), 'fichiers affichés');
    return { columns, record, at, rowId: record.id };
  }
  // Valeur de la cellule dans le faux Grist (ce que Grist contient vraiment).
  async function cellOf(col, at) { return (await window.grist.docApi.fetchTable('Projets'))[col][at]; }
  const key = (k, extra) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, ctrlKey: true, bubbles: true, cancelable: true }, extra || {})));
  async function removeAt(col, index) {
    const before = rows(col).length;
    crossOf(col, index).click();
    await waitFor(() => rows(col).length === before && rows(col)[index].querySelector('[data-cp-attachment-undo]'), 'ligne « retiré »');
  }
  // Pose le CSS réel de la fiche le temps de `fn` (mesures de hauteur et de largeur).
  async function withCss(fn) {
    const styles = [];
    for (const href of ['../style.css', '../css/creation-projet.css']) {
      const style = document.createElement('style');
      style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
      document.head.appendChild(style);
      styles.push(style);
    }
    try { await fn(); } finally { styles.forEach(style => style.remove()); }
  }

  describe('Modale projet — croix de retrait des pièces jointes : affichage', function () {
    it('chaque fichier de CHAQUE champ pièce jointe porte une croix grise nommée d\'après le fichier ; une croix par fichier, jamais de croix sans fichier', async function () {
      const { columns } = await openWithFiles();
      columns.forEach(col => {
        const names = rowNames(col);
        assertTrue(names.length >= 2, `${col} : des fichiers affichés`);
        rows(col).forEach((row, i) => {
          const cross = row.querySelector('[data-cp-attachment-remove]');
          assertTrue(!!cross, `${col} : une croix sur « ${names[i]} »`);
          assertEqual(cross.getAttribute('aria-label'), `Retirer ${names[i]}`, 'nom accessible : le fichier visé');
          assertEqual(cross.tagName, 'BUTTON'); assertEqual(cross.type, 'button', 'jamais un bouton de formulaire');
        });
        assertEqual(field(col).querySelectorAll('[data-cp-attachment-remove]').length, names.length, `${col} : exactement une croix par fichier`);
      });
    });

    it('pas de croix à la création (aucune ligne Grist à écrire) ni sur un champ vide : « Aucun fichier. » seul', async function () {
      await window.CoreGrist.loadAllTables();
      window.ProjectModal.open();
      containers().forEach(el => { assertEqual(el.textContent, 'Aucun fichier.'); assertEqual(el.querySelectorAll('button').length, 0); });
      const { columns } = await openWithFiles({});
      window.ProjectModal.open(window.CoreState.getTable('Projets').find(p => p.Acronyme === 'NOTIFY'));
      await tick();
      columns.forEach(col => assertEqual(field(col).textContent, 'Aucun fichier.', `${col} : champ vide, ni croix ni message de plus`));
    });

    it('un clic sur le nom ouvre toujours la visionneuse (le lien garde son rôle à côté de la croix), un clic sur la croix ne l\'ouvre pas', async function () {
      const { columns } = await openWithFiles();
      const opened = [];
      const original = window.PdfViewer.open;
      window.PdfViewer.open = options => { opened.push(options.title); };
      try {
        rows(columns[0])[0].querySelector('a').click();
        assertEqual(opened.length, 1, 'le nom ouvre la visionneuse');
        assertEqual(opened[0], NAMES[501]);
        crossOf(columns[0], 1).click();
        await tick();
        assertEqual(opened.length, 1, 'la croix n\'ouvre rien');
      } finally { window.PdfViewer.open = original; }
    });
  });

  describe('Modale projet — croix de retrait des pièces jointes : écriture', function () {
    it('la croix retire le fichier de la cellule, par le numéro de ligne, pour chaque champ : une seule écriture, sur la seule colonne du champ, l\'autre champ intact', async function () {
      const { columns, at, rowId } = await openWithFiles();
      for (const col of columns) {
        const before = await cellOf(col, at);
        const others = columns.filter(c => c !== col);
        const othersBefore = await Promise.all(others.map(c => cellOf(c, at)));
        window.__TEST_CALLS__.length = 0;
        await removeAt(col, 0);
        const calls = writes();
        assertEqual(calls.length, 1, `${col} : une seule écriture`);
        assertEqual(calls[0].table, 'Projets'); assertEqual(calls[0].id, rowId, 'par le numéro de ligne Grist');
        assertDeepEqual(Object.keys(calls[0].fields), [col], 'seule la colonne de ce champ');
        assertDeepEqual(calls[0].fields[col], ['L', ...before.slice(2)], 'le premier fichier en moins, les autres dans le même ordre');
        assertDeepEqual(await cellOf(col, at), ['L', ...before.slice(2)], 'la table du faux Grist a changé');
        for (let i = 0; i < others.length; i += 1) assertDeepEqual(await cellOf(others[i], at), othersBefore[i], `${others[i]} : intact`);
        assertEqual(window.__TEST_CALLS__.filter(c => c.table === '_grist_Attachments').length, 0, 'le fichier reste dans le document : rien n\'est supprimé de _grist_Attachments');
      }
    });

    it('un message visible le dit, à la place du fichier : « nom retiré · Annuler » ; les autres fichiers gardent leur croix ; rien n\'apparaît ailleurs', async function () {
      const { columns } = await openWithFiles();
      const col = columns[1];
      const names = rowNames(col);
      await removeAt(col, 1);
      const row = rows(col)[1];
      assertEqual(rows(col).length, names.length, 'toujours une ligne par fichier : aucune ligne de plus');
      assertEqual(row.querySelector('.cp-attachment-name').textContent, names[1]);
      assertIncludes(row.textContent, 'retiré');
      assertEqual(row.querySelector('[data-cp-attachment-undo]').textContent, 'Annuler');
      assertEqual(row.querySelector('a'), null, 'plus de lien vers un fichier retiré');
      assertTrue(!!crossOf(col, 0) && !!crossOf(col, 2), 'les autres fichiers gardent leur croix');
      assertEqual(row.getAttribute('role'), 'status', 'annoncé aux lecteurs d\'écran');
    });

    it('retirer le dernier fichier écrit une liste vide, jamais « supprimer la ligne » ; la ligne « retiré » reste pour pouvoir annuler', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[0]; // deux fichiers
      await removeAt(col, 0);
      await removeAt(col, 1);
      assertDeepEqual(await cellOf(col, at), ['L'], 'liste vide');
      assertEqual(writes().length, 2, 'une écriture par retrait');
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'RemoveRecord').length, 0, 'aucune ligne supprimée');
      assertEqual(field(col).querySelectorAll('[data-cp-attachment-undo]').length, 2, 'les deux lignes « retiré » restent, chacune avec son « Annuler »');
    });

    it('chaque clic est un geste unique : la fiche ne bloque jamais (pas de confirmation, pas de fenêtre), et deux retraits de suite ne se perdent pas', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[1]; // trois fichiers
      crossOf(col, 0).click();
      await waitFor(() => !field(col).querySelector('.is-gone [data-cp-attachment-undo]') ? false : true, 'premier retrait');
      assertEqual(document.querySelectorAll('[role="alertdialog"], dialog[open]').length, 0, 'aucune confirmation');
      crossOf(col, 1).click();
      await waitFor(() => field(col).querySelectorAll('.is-gone [data-cp-attachment-undo]').length === 2, 'second retrait');
      assertDeepEqual(await cellOf(col, at), ['L', 501], 'le troisième fichier seul reste dans la cellule');
    });

    it('« Enregistrer » ne touche jamais aux colonnes pièce jointe : le fichier retiré reste retiré, les autres restent', async function () {
      const { columns, at, rowId } = await openWithFiles();
      await removeAt(columns[0], 0);
      window.__TEST_CALLS__.length = 0;
      setValue(modal().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que la fiche s'enregistre
      await modal().querySelector('[data-cp-save]').onclick();
      const saved = writes().filter(c => c.table === 'Projets' && c.id === rowId);
      assertTrue(saved.length >= 1, 'la fiche s\'enregistre');
      saved.forEach(call => columns.forEach(col => assertFalse(col in call.fields, `« Enregistrer » n'écrit pas ${col}`)));
      assertDeepEqual(await cellOf(columns[0], at), ['L', 502], 'le retrait fait avant reste');
    });

    it('les pages sont prévenues (Kanban, Administratif…) : l\'évènement « project-created » part avec la source « piece-jointe », même si la fiche reste ouverte', async function () {
      const { columns } = await openWithFiles();
      const seen = [];
      const listener = event => seen.push(event.detail && event.detail.source);
      window.addEventListener('project-created', listener);
      try {
        await removeAt(columns[0], 0);
        assertDeepEqual(seen, ['piece-jointe']);
        assertFalse(modal().classList.contains('cp-hidden'), 'la fiche reste ouverte');
      } finally { window.removeEventListener('project-created', listener); }
    });

    it('le retrait est écrit tout de suite, la fiche s\'enregistre ou s\'annule ensuite : fermer sans enregistrer ne remet pas le fichier (c\'est dit sur la ligne, « Annuler » est là)', async function () {
      const { columns, at } = await openWithFiles();
      await removeAt(columns[0], 0);
      modal().classList.add('cp-hidden');
      assertDeepEqual(await cellOf(columns[0], at), ['L', 502]);
    });
  });

  describe('Modale projet — croix de retrait des pièces jointes : annuler (Ctrl+Z)', function () {
    it('le retrait est un pas de la pile commune, nommé d\'après le fichier ; « Annuler » sur la ligne le défait (vrai Ctrl+Z) et le rétablit (Ctrl+Y)', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[0];
      const original = await cellOf(col, at);
      await removeAt(col, 0);
      assertEqual(U().state().undo.length, 1, 'un pas sur la pile');
      assertIncludes(U().state().undo[0].label, NAMES[501], 'nommé d\'après le fichier');
      undoBtnOf(col, 0).click();
      await waitFor(() => crossOf(col, 0), 'fichier remis');
      assertDeepEqual(await cellOf(col, at), original, 'la cellule est revenue exactement comme avant');
      assertEqual(U().state().undo.length, 0); assertEqual(U().state().redo.length, 1, 'c\'est une vraie annulation : Ctrl+Y la rétablit');
      assertEqual(rows(col).length, 2); assertEqual(field(col).querySelectorAll('.is-gone').length, 0);
      key('y');
      await waitFor(() => undoBtnOf(col, 0), 'fichier retiré de nouveau');
      assertDeepEqual(await cellOf(col, at), ['L', 502]);
    });

    it('Ctrl+Z (et Cmd+Z) fonctionne FICHE OUVERTE, focus sur la page ou ailleurs ; Ctrl+Y / Ctrl+Maj+Z rétablit ; la ligne suit chaque fois', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[0];
      const original = await cellOf(col, at);
      await removeAt(col, 0);
      document.activeElement && document.activeElement.blur();
      key('z');
      await waitFor(() => crossOf(col, 0), 'Ctrl+Z : fichier remis');
      assertDeepEqual(await cellOf(col, at), original);
      key('z', { shiftKey: true });
      await waitFor(() => undoBtnOf(col, 0), 'Ctrl+Maj+Z : retiré de nouveau');
      assertDeepEqual(await cellOf(col, at), ['L', 502]);
      key('z', { ctrlKey: false, metaKey: true });
      await waitFor(() => crossOf(col, 0), 'Cmd+Z : fichier remis');
      assertDeepEqual(await cellOf(col, at), original);
    });

    it('un champ de saisie garde son annuler natif : Ctrl+Z tapé dans un champ ne remet pas le fichier', async function () {
      const { columns, at } = await openWithFiles();
      await removeAt(columns[0], 0);
      const input = modal().querySelector('#cp-Acronyme');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await tick(); await tick();
      assertDeepEqual(await cellOf(columns[0], at), ['L', 502], 'le fichier reste retiré');
      assertEqual(U().state().undo.length, 1, 'la pile n\'a pas bougé');
    });

    it('Ctrl+Z ne défait QUE les retraits faits dans la fiche : un autre dernier pas de la pile n\'est pas touché derrière la fiche', async function () {
      const { columns, at, rowId } = await openWithFiles();
      await removeAt(columns[0], 0);
      U()._gesture();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Projets', rowId, { Acronyme: 'RENOMME' }]]);
      assertEqual(U().state().undo.length, 2);
      key('z');
      await tick(); await tick();
      assertEqual(U().state().undo.length, 2, 'le dernier pas n\'est pas un retrait de la fiche : rien n\'est défait derrière la fenêtre');
      assertDeepEqual(await cellOf(columns[0], at), ['L', 502]);
    });

    it('deux retraits de suite ne forment qu\'un pas (la pile fusionne une même cellule réécrite) : Ctrl+Z remet les deux, et les DEUX lignes reviennent', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[1];
      const original = await cellOf(col, at);
      await removeAt(col, 0);
      await removeAt(col, 1);
      assertEqual(U().state().undo.length, 1, 'un seul pas');
      key('z');
      await waitFor(() => field(col).querySelectorAll('.is-gone').length === 0, 'les deux lignes reviennent');
      assertDeepEqual(await cellOf(col, at), original);
      assertEqual(field(col).querySelectorAll('[data-cp-attachment-remove]').length, 3);
    });

    it('« Annuler » quand d\'autres changements ont suivi : la liste est réécrite avec le fichier à sa place d\'origine, sans défaire ces changements', async function () {
      const { columns, at, rowId } = await openWithFiles();
      const col = columns[1]; // 503, 504, 501
      await removeAt(col, 0);
      U()._gesture();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Projets', rowId, { Acronyme: 'RENOMME' }]]);
      undoBtnOf(col, 0).click();
      await waitFor(() => crossOf(col, 0), 'fichier remis');
      assertDeepEqual(await cellOf(col, at), ['L', 503, 504, 501], 'à sa place d\'origine');
      assertEqual((await window.grist.docApi.fetchTable('Projets')).Acronyme[at], 'RENOMME', 'l\'autre changement reste');
      assertIncludes(U().state().undo[U().state().undo.length - 1].label, NAMES[503], 'un nouveau pas, lui aussi annulable');
      key('z'); // refait disparaître le fichier : « Annuler » était un pas comme un autre
      await waitFor(() => undoBtnOf(col, 0), 'Ctrl+Z défait la remise');
      assertDeepEqual(await cellOf(col, at), ['L', 504, 501]);
      key('y'); // et Ctrl+Y rétablit la remise
      await waitFor(() => crossOf(col, 0), 'Ctrl+Y rétablit la remise');
      assertDeepEqual(await cellOf(col, at), ['L', 503, 504, 501]);
    });

    it('une fiche rouverte sur un autre projet ne garde rien du précédent : plus de ligne « retiré », plus de pas rattaché', async function () {
      const { columns } = await openWithFiles();
      await removeAt(columns[0], 0);
      window.ProjectModal.open(window.CoreState.getTable('Projets').find(p => p.Acronyme === 'NOTIFY'));
      await tick();
      columns.forEach(col => { assertEqual(field(col).textContent, 'Aucun fichier.'); assertEqual(field(col).querySelectorAll('.is-gone').length, 0); });
      key('z'); await tick(); await tick();
      assertEqual(U().state().undo.length, 1, 'Ctrl+Z derrière une autre fiche ne défait pas le retrait du projet d\'avant');
    });
  });

  describe('Modale projet — croix de retrait des pièces jointes : refus de Grist (zéro impasse)', function () {
    async function failing(fn) {
      const api = window.grist.docApi, original = api.applyUserActions;
      api.applyUserActions = async () => { throw new Error('Blocked by table access rules (test)'); };
      try { await fn(); } finally { api.applyUserActions = original; }
    }

    it('un refus d\'écriture ne reste jamais silencieux : la ligne dit la raison exacte en orange, le fichier reste dans la cellule, « Réessayer » règle', async function () {
      const { columns, at } = await openWithFiles();
      const col = columns[0];
      const original = await cellOf(col, at);
      await failing(async () => {
        crossOf(col, 0).click();
        await waitFor(() => rows(col)[0].classList.contains('is-failed'), 'refus affiché');
      });
      const row = rows(col)[0];
      assertEqual(row.getAttribute('role'), 'alert');
      assertIncludes(row.textContent, 'retrait impossible');
      assertIncludes(row.textContent, 'Blocked by table access rules (test)', 'la raison exacte, pas un message générique');
      assertEqual(row.querySelector('.cp-attachment-name').textContent, NAMES[501], 'le fichier concerné est nommé');
      assertDeepEqual(await cellOf(col, at), original, 'rien n\'a été écrit');
      assertEqual(U().state().undo.length, 0, 'aucun pas sur la pile');
      const retry = row.querySelector('[data-cp-attachment-remove]');
      assertEqual(retry.textContent, 'Réessayer', 'un bouton qui règle le problème');
      retry.click();
      await waitFor(() => rows(col)[0].querySelector('[data-cp-attachment-undo]'), 'retrait réussi au second essai');
      assertDeepEqual(await cellOf(col, at), ['L', 502]);
    });

    it('une remise refusée dit aussi sa raison sur la ligne et propose « Réessayer » ; le fichier reste retiré tant que Grist refuse', async function () {
      const { columns, at, rowId } = await openWithFiles();
      const col = columns[1];
      await removeAt(col, 0);
      U()._gesture();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Projets', rowId, { Acronyme: 'RENOMME' }]]); // « Annuler » passera par une réécriture
      await failing(async () => {
        undoBtnOf(col, 0).click();
        await waitFor(() => rows(col)[0].classList.contains('is-failed'), 'refus affiché');
      });
      const row = rows(col)[0];
      assertIncludes(row.textContent, 'remise impossible'); assertIncludes(row.textContent, 'Blocked by table access rules (test)');
      assertEqual(row.querySelector('[data-cp-attachment-undo]').textContent, 'Réessayer');
      assertDeepEqual(await cellOf(col, at), ['L', 504, 501]);
      row.querySelector('[data-cp-attachment-undo]').click();
      await waitFor(() => crossOf(col, 0), 'remise réussie au second essai');
      assertDeepEqual(await cellOf(col, at), ['L', 503, 504, 501]);
    });
  });

  describe('Modale projet — croix de retrait des pièces jointes : mise en page (CSS réel, noms de 140 caractères)', function () {
    it('aucune hauteur de plus : le champ garde la même hauteur avec les croix, après un retrait, et même avec des noms de 140 caractères', async function () {
      await withCss(async () => {
        const names = { 501: LONG(1), 502: LONG(2), 503: LONG(3), 504: LONG(4) };
        const { columns } = await openWithFiles({}, names);
        const col = columns[1];
        const heights = () => columns.map(c => field(c).getBoundingClientRect().height);
        const before = heights();
        assertTrue(before.every(h => h > 0), 'la fiche est affichée');
        await removeAt(col, 0);
        const after = heights();
        columns.forEach((c, i) => assertEqual(after[i], before[i], `${c} : même hauteur avant et après le retrait`));
        // Chaque ligne tient sur UNE ligne de texte (pas de retour à la ligne, pas de débordement), la croix reste dans le champ.
        columns.forEach(c => {
          const box = field(c).getBoundingClientRect();
          rows(c).forEach(row => {
            const r = row.getBoundingClientRect();
            assertTrue(r.height <= 20, `${c} : une ligne de fichier ≤ 20 px (${r.height})`);
            assertTrue(row.scrollWidth <= row.clientWidth + 1, `${c} : rien ne déborde de la ligne`);
            assertTrue(r.right <= box.right + 1 && r.left >= box.left - 1, `${c} : la ligne reste dans le champ`);
            const label = row.querySelector('.cp-attachment-link, .cp-attachment-name');
            assertTrue(label.getAttribute('title').length > 100, 'le nom entier est en infobulle quand il est coupé');
          });
        });
      });
    });

    it('la croix est discrète : petite (≤ 18 px), sans fond ni cadre au repos, grise, jamais cachée (visible aussi sans souris)', async function () {
      await withCss(async () => {
        const { columns } = await openWithFiles();
        const cross = crossOf(columns[0], 0);
        const box = cross.getBoundingClientRect();
        assertTrue(box.width <= 18 && box.height <= 18 && box.width >= 12, `taille ${box.width}×${box.height}`);
        const rest = getComputedStyle(cross);
        assertEqual(rest.backgroundColor, 'rgba(0, 0, 0, 0)', 'aucun fond au repos');
        assertTrue(Number(rest.opacity) < 1 && Number(rest.opacity) > 0, 'grise, jamais cachée (visible aussi sans souris)');
      });
    });

    it('une ligne « retiré » prend la même place que le fichier (pas de pas vertical) et se lit grise, nom barré, « Annuler » en bleu', async function () {
      await withCss(async () => {
        const { columns } = await openWithFiles();
        const col = columns[0];
        const rowBefore = rows(col)[0].getBoundingClientRect().height;
        await removeAt(col, 0);
        const row = rows(col)[0];
        assertEqual(row.getBoundingClientRect().height, rowBefore, 'même hauteur de ligne');
        assertEqual(getComputedStyle(row.querySelector('.cp-attachment-name')).textDecorationLine, 'line-through');
        assertEqual(getComputedStyle(row.querySelector('[data-cp-attachment-undo]')).color, 'rgb(37, 88, 196)', '« Annuler » en bleu d\'accent (l\'encre bleue unique)');
        assertTrue(getComputedStyle(row.querySelector('.cp-attachment-name')).color !== getComputedStyle(rows(col)[1].querySelector('.cp-attachment-link')).color, 'le nom retiré n\'a plus la couleur d\'un lien');
      });
    });
  });
}());
