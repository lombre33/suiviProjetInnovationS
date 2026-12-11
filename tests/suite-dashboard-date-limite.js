/**
 * Non-regression suite : « Date limite de financement » dans la liste du Dashboard, avec les chaînes de prolongations (07/12/2026, point 3 bis d'Antoine).
 *
 * Antoine : « quand il y a des réattributions, la date de fin change : un nouveau projet est créé avec le projet initial en parent, sa date limite de financement est saisie à la main, plus tardive ;
 * l'OPE se met à jour quelque temps après, et les dates s'alignent. Dans le récap du Dashboard, j'ai besoin de la date telle que saisie à la main sur le projet parent (le cas échéant : ceux
 * importés n'en ont pas), puis sur chaque ligne de prolongation la nouvelle date ; et la date qui s'affiche quand on ne déplie pas, c'est celle qui va le plus loin (dernière prolongation). »
 * Colonne propre « Date limite de financement », distincte de la fin de l'OPE (lignes OPE, UB Invest). Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const P = () => window.DashboardPage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const list = () => byId('db-list');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const PROG = [{ id: 1, Programme: 'Programme A' }];
  const LIGNES = [{ id: 1, N_OPE: 'OPE-A', totalCPConsomme: 80, Consomme_AE: 80, Montant_attribue: 130, Attribue_2026: 130, Bailleur: ['L', 1], Date_fin_OPE: UTC(2027, 12, 31) }, { id: 2, N_OPE: 'OPE-B', totalCPConsomme: 1, Consomme_AE: 1, Montant_attribue: 30, Attribue_2026: 30, Bailleur: ['L', 1], Date_fin_OPE: UTC(2027, 12, 31) }];
  const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: `${acr} complet`, Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'initiale', c2026_M10_Fonctionnement: 100 }, extra);
  const prolong = (id, parent, extra) => project(id, 'ALPHA', Object.assign({ Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: parent, c2026_M10_Fonctionnement: 10 }, extra));
  const iso = date => (date ? new Date(date * 1000).toISOString().slice(0, 10) : '');

  // ------------------------------------------------------------------------------------------------------------------------------------
  describe('Dashboard — date limite de financement des chaînes de prolongations (modèle)', function () {
    const compute = (projets, state) => L().compute(L().buildDataset({ projets, programmes: PROG, lignes: LIGNES, depenses: [] }), Object.assign({ years: [2026] }, state));
    const entries = model => model.groups.flatMap(group => group.projects);
    const motherOf = model => entries(model).find(entry => entry.project.id === 1);

    it('chaque ligne porte sa date saisie à la main (vide pour un projet importé : l\'import n\'écrit jamais cette date)', function () {
      const model = compute([project(1, 'ALPHA', { Date_limite_financement: UTC(2026, 6, 30) }), project(2, 'BETA'), project(3, 'GAMMA', { Date_limite_financement: 0 })]);
      const byAcr = Object.fromEntries(entries(model).map(entry => [entry.project.acronyme, entry.project.limit]));
      assertDeepEqual(byAcr, { ALPHA: '2026-06-30', BETA: '', GAMMA: '' });
    });

    it('général : 0 à 4 prolongations, avec ou sans date saisie (parent et chaque prolongation) : la plus lointaine est montrée repliée, jamais une date inventée', function () {
      const dates = [UTC(2027, 6, 30), UTC(2026, 12, 31), UTC(2028, 3, 31), UTC(2027, 1, 15)];
      for (let n = 0; n <= 4; n += 1) {
        for (let parentTyped = 0; parentTyped <= 1; parentTyped += 1) {
          for (let mask = 0; mask < (1 << n); mask += 1) {
            const mother = project(1, 'ALPHA', parentTyped ? { Date_limite_financement: UTC(2026, 6, 30) } : {});
            const kids = [];
            for (let j = 0; j < n; j += 1) kids.push(prolong(2 + j, 1, Object.assign({ prolongation_DateCTOInitial: UTC(2026, 7 + j, 1) }, (mask >> j) & 1 ? { Date_limite_financement: dates[j] } : {})));
            const label = `${n} prolongation(s), parent ${parentTyped ? 'saisi' : 'sans date'}, masque ${mask}`;
            const model = compute([mother].concat(kids));
            const top = motherOf(model);
            const all = [parentTyped ? UTC(2026, 6, 30) : 0].concat(kids.map(kid => kid.Date_limite_financement || 0)).filter(Boolean).map(iso);
            const farthest = all.sort().pop() || '';
            if (n === 0) {
              assertEqual(top.project.limit, parentTyped ? '2026-06-30' : '', label);
              assertEqual(top.limitFar, undefined, label + ' : sans prolongation, la ligne montre sa propre date');
              continue;
            }
            assertEqual(top.kids.length, n, label);
            assertEqual(top.limitFar, farthest, label + ' : la plus lointaine du dossier');
            if (farthest) {
              const owner = [top].concat(top.kids).find(entry => entry.project.limit === farthest);
              assertEqual(top.limitFarId, owner.project.id, label + ' : la ligne qui la porte');
            } else assertEqual(top.limitFarId, 0, label + ' : aucune date saisie, rien n\'est inventé');
            top.kids.forEach((kid, index) => assertEqual(kid.project.limit, (mask >> index) & 1 ? iso(dates[index]) : '', label + ' : sa propre date'));
          }
        }
      }
    });

    it('la plus lointaine n\'est pas forcément celle de la dernière ligne dans l\'ordre des décisions ; à égalité, la première', function () {
      const projets = [project(1, 'ALPHA', { Date_limite_financement: UTC(2026, 6, 30) }),
        prolong(2, 1, { prolongation_DateCTOInitial: UTC(2026, 9, 2), Date_limite_financement: UTC(2028, 1, 31) }),
        prolong(3, 1, { prolongation_DateCTOInitial: UTC(2026, 11, 2), Date_limite_financement: UTC(2027, 6, 30) }),
        prolong(4, 1, { prolongation_DateCTOInitial: UTC(2026, 12, 2), Date_limite_financement: UTC(2028, 1, 31) })];
      const top = motherOf(compute(projets));
      assertDeepEqual(top.kids.map(kid => kid.project.id), [2, 3, 4], 'ordre des décisions');
      assertEqual(top.limitFar, '2028-01-31');
      assertEqual(top.limitFarId, 2, 'à égalité, la première ligne');
    });

    it('à plat : chaque ligne montre sa propre date, aucune ligne ne porte de « plus lointaine »', function () {
      const projets = [project(1, 'ALPHA', { Date_limite_financement: UTC(2026, 6, 30) }), prolong(2, 1, { Date_limite_financement: UTC(2028, 1, 31) })];
      const model = compute(projets, { reattrib: 'flat' });
      assertDeepEqual(entries(model).map(entry => [entry.project.id, entry.project.limit, entry.limitFar]), [[1, '2026-06-30', undefined], [2, '2028-01-31', undefined]]);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------
  describe('Dashboard — date limite de financement dans la liste (page)', function () {
    async function loadPage(projets, programmes = PROG) {
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Programmes', columnar(programmes));
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES));
      window.__mockSetTable('Depenses_OPE', columnar([]));
      window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
      window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
      window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
      await window.CoreGrist.loadColumnDescriptions();
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      P().resetState(); P().resetPrefsRow();
      P().state.engine = 'maison';
      P().state.years = [2026];
      view().classList.remove('hidden');
      window.renderDashboard();
      await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
      click(list().querySelector('.db-vhead'));
    }
    function unload() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
    const rows = () => Array.from(list().querySelectorAll('.db-prow'));
    const rowOf = (acr, nth = 0) => rows().filter(row => row.querySelector('.db-acr').textContent === acr)[nth];
    const limitOf = row => norm(row.querySelector('.db-lim').textContent);
    const CHAIN = () => [
      project(1, 'ALPHA', { Ligne_OPE: ['L', 1], Date_limite_financement: UTC(2026, 6, 30) }),
      prolong(2, 1, { prolongation_DateCTOInitial: UTC(2026, 9, 2), Date_limite_financement: UTC(2027, 6, 30) }),
      prolong(3, 1, { prolongation_DateCTOInitial: UTC(2026, 12, 2), Date_limite_financement: UTC(2028, 3, 31) }),
      project(4, 'IMPORTE', { Ligne_OPE: ['L', 2], Type_projet: 'Projet' }),
      project(5, 'SEUL', { Type_projet: 'Projet', Date_limite_financement: UTC(2027, 1, 31) })
    ];

    it('un en-tête « Date limite de financement », distinct de « Fin OPE » (qui reste sur les lignes OPE) ; la colonne a la même place sur toutes les lignes', async function () {
      await loadPage(CHAIN());
      try {
        const head = list().querySelector('.db-colhead');
        assertIncludes(norm(head.textContent), 'Date limite de financement');
        assertFalse(/Fin OPE/.test(head.textContent), 'la fin de l\'OPE n\'est pas cet en-tête');
        assertIncludes(head.querySelector('.db-lim-h').getAttribute('title'), 'fin de l\'OPE');
        click(rowOf('ALPHA').querySelector('[data-db-exp]'));
        click(rowOf('ALPHA').querySelector('[data-db-kids]'));
        const dbRows = Array.from(list().querySelectorAll('.db-row'));
        assertTrue(dbRows.some(row => row.classList.contains('db-orow')) && dbRows.some(row => row.classList.contains('db-kid')) && dbRows.some(row => row.classList.contains('db-totalrow')), 'toutes les sortes de lignes sont là');
        dbRows.forEach(row => assertEqual(Array.from(row.children).filter(cell => !cell.classList.contains('db-views')).length, 6, 'même nombre de cellules (hors la rangée des boutons de regroupement) : ' + row.className + ' ' + norm(row.textContent).slice(0, 40)));
        assertEqual(dbRows.filter(row => row.querySelector(':scope > .db-lim, :scope > .db-lim-h')).length, dbRows.length, 'chaque ligne a sa cellule de date (vide quand elle n\'a rien à dire)');
      } finally { unload(); }
    });

    // 07/12/2026 (Antoine, 14:38 : « partout où l'on parle de nom, il faut bien préciser, comme pour les dates, si on travaille sur l'acronyme ou le nom complet ») : l'en-tête de la colonne des projets dit « Acronyme · titre complet »
    // (l'acronyme en gras, le titre complet en dessous), dans les deux présentations de l'en-tête (avec ou sans les boutons « Regrouper par ») ; chaque nom dit son sens dans son infobulle.
    it('l\'en-tête de la colonne des projets dit « Acronyme » (avec les boutons de regroupement, où la place manque) ou « Acronyme · titre complet » (sans) ; les infobulles disent lequel des deux nomme quoi ; l\'en-tête ne grandit pas', async function () {
      await loadPage(CHAIN());
      try {
        const label = () => list().querySelector('.db-colhead .db-lhn');
        assertTrue(!!label(), 'l\'en-tête nomme la colonne : ' + norm(list().querySelector('.db-colhead').textContent));
        assertTrue(!!list().querySelector('.db-colhead .db-seg'), 'garde-fou : cette présentation a des boutons de regroupement');
        assertEqual(norm(label().textContent), 'Acronyme');
        assertIncludes(label().getAttribute('title'), 'titre complet', 'l\'infobulle dit où est le titre complet');
        const row = rowOf('ALPHA');
        assertIncludes(row.querySelector('.db-acr').getAttribute('title'), 'Acronyme : ALPHA');
        assertIncludes(row.querySelector('.db-cap').getAttribute('title'), 'Titre complet : ALPHA complet');
        assertEqual(norm(row.querySelector('.db-cap').textContent), 'ALPHA complet', 'le titre complet est celui de la colonne Projet');
        assertFalse(/^Projet\b/.test(norm(list().querySelector('.db-colhead .db-lhs').textContent)), 'plus d\'en-tête « Projet » tout court');
      } finally { unload(); }
      // Sans prolongation ni axe : pas de bouton, la place est là.
      await loadPage([project(1, 'ALPHA', { Ligne_OPE: ['L', 1], Type_projet: 'Projet' }), project(2, 'BETA', { Ligne_OPE: ['L', 2], Type_projet: 'Projet' })]);
      try {
        const head = list().querySelector('.db-colhead .db-lhs');
        assertFalse(!!head.querySelector('.db-seg'), 'garde-fou : sans bouton de regroupement');
        assertEqual(norm(head.textContent), 'Programme · Acronyme · titre complet');
        assertFalse(/^Projet\b/.test(norm(head.textContent)), 'plus d\'en-tête « Projet » tout court');
      } finally { unload(); }
    });

    it('replié, le dossier montre la date la plus lointaine (celle de sa dernière prolongation) ; déplié, le parent montre la sienne et chaque prolongation la sienne', async function () {
      await loadPage(CHAIN());
      try {
        const folded = rowOf('ALPHA').querySelector('.db-lim');
        assertEqual(norm(folded.textContent), '31/03/2028');
        assertTrue(folded.classList.contains('is-far'), 'repéré : ce n\'est pas la date du parent');
        assertIncludes(folded.getAttribute('title'), 'la plus lointaine');
        assertIncludes(folded.getAttribute('title'), 'Prolongation 2');
        click(rowOf('ALPHA').querySelector('[data-db-kids]'));
        assertEqual(limitOf(rowOf('ALPHA')), '30/06/2026', 'déplié : la date saisie sur le projet parent');
        assertFalse(rowOf('ALPHA').querySelector('.db-lim').classList.contains('is-far'));
        const kids = Array.from(list().querySelectorAll('.db-kid'));
        assertDeepEqual(kids.map(row => [norm(row.querySelector('.db-acr').textContent), limitOf(row)]), [['Prolongation 1', '30/06/2027'], ['Prolongation 2', '31/03/2028']]);
        click(rowOf('ALPHA').querySelector('[data-db-kids]'));
        assertEqual(limitOf(rowOf('ALPHA')), '31/03/2028', 'replié de nouveau : la plus lointaine');
      } finally { unload(); }
    });

    it('un projet importé n\'a pas de date (« — », avec la raison) ; un projet seul montre la sienne ; un dossier dont rien n\'est saisi montre « — » replié aussi', async function () {
      const projets = CHAIN().concat([project(6, 'VIDE', { Type_projet: 'initiale' }), prolong(7, 6, {})]);
      await loadPage(projets);
      try {
        const imported = rowOf('IMPORTE').querySelector('.db-lim');
        assertEqual(norm(imported.textContent), '—');
        assertIncludes(imported.getAttribute('title'), 'importés n\'en ont pas');
        assertEqual(limitOf(rowOf('SEUL')), '31/01/2027');
        assertEqual(limitOf(rowOf('VIDE')), '—', 'rien de saisi, ni sur le parent ni sur sa prolongation');
        assertFalse(rowOf('VIDE').querySelector('.db-lim').classList.contains('is-far'));
      } finally { unload(); }
    });

    it('une date saisie seulement sur une prolongation : replié, le dossier la montre ; déplié, le parent affiche « — » et la prolongation sa date', async function () {
      await loadPage([project(1, 'ALPHA', { Ligne_OPE: ['L', 1] }), prolong(2, 1, { Date_limite_financement: UTC(2027, 9, 30) })]);
      try {
        assertEqual(limitOf(rowOf('ALPHA')), '30/09/2027');
        click(rowOf('ALPHA').querySelector('[data-db-kids]'));
        assertEqual(limitOf(rowOf('ALPHA')), '—');
        assertEqual(limitOf(list().querySelector('.db-kid')), '30/09/2027');
      } finally { unload(); }
    });

    it('à plat : une ligne par projet, chacune avec sa propre date', async function () {
      await loadPage(CHAIN());
      try {
        click(view().querySelector('[data-db-reattrib="flat"]'));
        const flat = rows();
        assertEqual(flat.length, 5);
        assertDeepEqual(flat.map(row => limitOf(row)).sort(), ['30/06/2026', '30/06/2027', '31/01/2027', '31/03/2028', '—'].sort());
      } finally { unload(); }
    });

    // La liste à 1100 px : la colonne ne doit grandir aucune ligne ni rien couper ; rejoué avec une police large (celle de repli de la CI, où Inter manque).
    async function withLayout1100(fn, font, width = 1100) {
      const styles = [];
      for (const href of ['../style.css', '../css/dashboard.css']) {
        const style = document.createElement('style');
        style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
        document.head.appendChild(style); styles.push(style);
      }
      if (font) {
        const style = document.createElement('style');
        style.textContent = `#app-dom, #app-dom * { font-family: ${font} !important; }`;
        document.head.appendChild(style); styles.push(style);
      }
      const host = byId('app-dom'), before = host.getAttribute('style');
      host.style.cssText = `display:block;position:absolute;left:0;top:0;width:${width}px`;
      try { await fn(); } finally {
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        styles.forEach(style => style.remove());
      }
    }
    const spill = () => {
      const out = [];
      list().querySelectorAll('.db-row').forEach(row => {
        const frame = row.getBoundingClientRect();
        Array.from(row.children).forEach(cell => {
          const box = cell.getBoundingClientRect();
          if (cell.scrollWidth > cell.clientWidth + 1 && !/db-name|db-who|db-stwrap/.test(cell.className)) out.push(`${cell.className} déborde (${cell.scrollWidth} > ${cell.clientWidth}) : ${norm(cell.textContent).slice(0, 40)}`);
          if (box.right > frame.right + 1 || box.left < frame.left - 1) out.push(`${cell.className} sort de la ligne`);
        });
        const name = row.querySelector('.db-name');
        if (name && name.scrollWidth > name.clientWidth + 1) out.push(`nom coupé : ${norm(name.textContent).slice(0, 50)} (${name.scrollWidth} > ${name.clientWidth})`);
      });
      return out;
    };

    // Antoine (11/12/2026, capture d'un PC portable) : « Réattributions sous leur projet / À plat » recouvrait « Statut du projet ». Les boutons de regroupement étaient dans la première colonne de l'en-tête
    // (245 px à 1 000 px) : ils débordaient sur la colonne voisine. Ils ont leur rangée, sur toute la largeur, au-dessus des titres.
    [['police de la machine', ''], ['police large (repli de la CI)', 'DejaVu Sans, sans-serif']].forEach(([label, font]) => {
      it(`général (${label}) : à 900, 1000, 1100, 1280 et 1366 px, avec un ou deux groupes de boutons de regroupement, aucun bouton ne recouvre un titre de colonne ni ne sort de l'en-tête`, async function () {
        const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        for (const withAxis of [false, true]) {
          await loadPage(CHAIN(), withAxis ? [{ id: 1, Programme: 'Programme A', Axe_InnovationS: 'Axe un' }] : PROG);
          try {
            for (const width of [900, 1000, 1100, 1280, 1366]) {
              await withLayout1100(async () => {
                const head = list().querySelector('.db-colhead'), frame = head.getBoundingClientRect();
                const segs = Array.from(head.querySelectorAll('.db-seg')), labels = Array.from(head.children).filter(cell => !cell.classList.contains('db-views') && cell.textContent.trim());
                assertEqual(segs.length, withAxis ? 2 : 1, `${width} px : groupes de boutons`);
                const where = `${width} px, ${withAxis ? 'deux groupes' : 'un groupe'}`;
                segs.forEach(seg => {
                  const box = seg.getBoundingClientRect();
                  assertTrue(box.left >= frame.left - 1 && box.right <= frame.right + 1, `${where} : un groupe de boutons sort de l'en-tête (${Math.round(box.left)} → ${Math.round(box.right)} dans ${Math.round(frame.left)} → ${Math.round(frame.right)})`);
                  labels.forEach(cell => assertFalse(overlap(box, cell.getBoundingClientRect()), `${where} : les boutons de regroupement recouvrent « ${norm(cell.textContent).slice(0, 30)} »`));
                });
                if (withAxis) assertFalse(overlap(segs[0].getBoundingClientRect(), segs[1].getBoundingClientRect()), `${where} : les deux groupes se recouvrent`);
                assertTrue(segs.every(seg => seg.getBoundingClientRect().bottom <= labels.reduce((top, cell) => Math.min(top, cell.getBoundingClientRect().top), Infinity) + 1), `${where} : les boutons sont AU-DESSUS des titres de colonnes`);
              }, font, width);
            }
          } finally { unload(); }
        }
      });
    });

    [['police de la machine', ''], ['police large (repli de la CI)', 'DejaVu Sans, sans-serif']].forEach(([label, font]) => {
      it(`mise en page à 1100 px (${label}) : la colonne ne coupe rien, ne sort d'aucune ligne, et ne grandit aucune ligne de projet`, async function () {
        await loadPage(CHAIN());
        try {
          await withLayout1100(async () => {
            const heightOf = row => Math.round(row.getBoundingClientRect().height);
            const imported = heightOf(rowOf('IMPORTE')), single = heightOf(rowOf('SEUL'));
            assertTrue(Math.abs(heightOf(rowOf('ALPHA')) - imported) <= 2, `la ligne repliée d'un dossier à prolongations (${heightOf(rowOf('ALPHA'))} px) a la hauteur d'un projet seul (${imported} px)`);
            assertTrue(single <= 56 && imported <= 56, `lignes de projet de ${single} et ${imported} px`);
            click(rowOf('ALPHA').querySelector('[data-db-kids]'));
            assertDeepEqual(spill(), [], 'dossier déplié');
            click(rowOf('ALPHA').querySelector('[data-db-exp]'));
            assertDeepEqual(spill(), [], 'avec les lignes OPE');
            const head = list().querySelector('.db-colhead').getBoundingClientRect();
            assertTrue(head.height <= 80, `en-tête de ${Math.round(head.height)} px (rangée des boutons de regroupement + titres de colonnes)`);
          }, font);
        } finally { unload(); }
      });
    });
  });
})();
