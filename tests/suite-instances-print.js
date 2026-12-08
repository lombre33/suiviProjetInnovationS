/**
 * Non-regression suite : ordre du jour imprimable (page Instances, Antoine, 08/12/2026).
 * « Un bouton qui me sort un joli PDF en impression navigateur avec l'ODJ complet et les timings, les prénoms des gens en entier : juste heures, projet, type (validation, discussion…),
 * qui présente (nom complet), qui est invité. Ça peut être sur plusieurs lignes pour un seul point si ça dépasse. »
 *
 * Trois parties : la logique pure (js/pages/instances-print.js : lignes, noms complets, tirets, échappement), la mise en page de la feuille (rien ne déborde, aucune ligne scindée entre deux
 * pages, en-tête répété) et le bouton de l'étape « Ordre du jour » (nouvel onglet puis impression, cadre caché si l'onglet est refusé, aucune écriture dans Grist).
 */
(function () {
  'use strict';

  const IP = window.InstancesPrint;
  const L = window.InstancesLogic;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const FULL = ['Marie-Hélène de la Tour-Dupin', 'Jean-Baptiste Montgolfier-Saint-Exupéry', 'Chloé Petit', 'Anne-Sophie Delacroix-Villeneuve', 'Mohamed Ben Abdallah'];
  const HOSTILE = 'Prénom-Très-Long-Et-Sans-Espace-' + 'x'.repeat(120);

  // ---------------------------------------------------------------------------------------------
  // Jeu de données : la séance n°14 du CTO (09:30), des points de chaque sorte, des sous-points, des points en option, des invités nommés en entier.
  // ---------------------------------------------------------------------------------------------
  const PEOPLE = FULL.concat([HOSTILE]).map((n, i) => ({ id: 20 + i, NOM: n.split(' ').slice(-1)[0], Prenom: n.split(' ')[0], nom_et_Prenom: n, Email: 'p' + i + '@example.org', Poste2: 0 }));
  const GUESTS = PEOPLE.map((p, i) => ({ id: 30 + i, Seance: 2, Personne: p.id, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: '', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' }));
  const ids = (...n) => ['L'].concat(n.map(i => 30 + i));
  const pt = (id, ordre, titre, nature, extra) => Object.assign({ id, Seance: 2, Ordre: ordre, Titre: titre, Nature: nature, Duree_min: 15, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  const rows = d => {
    d.Instance_Invites.push(...GUESTS);
    d.Instance_Points = d.Instance_Points.filter(p => p.Seance !== 2).concat([
      pt(50, 1, 'Approbation du compte rendu', 'Validation', { Duree_min: 10, Invites: ids(0, 1, 2, 3, 4), Presentateurs: ['L', 20], Notes: 'NOTE INTERNE À NE JAMAIS IMPRIMER', Notes_cellule_op: 'COMMENTAIRE CELLULE OP' }),
      pt(51, 2, 'INNOVX — jalon', 'Discussion', { Duree_min: 40, Projets: ['L', 10, 11], Invites: ids(3, 1, 2), Presentateurs: ['L', 21, 22] }),
      pt(52, 3, 'Prolongation de convention', 'Validation', { Duree_min: 30, Projets: ['L', 10] }),
      pt(53, 4, 'Annexe des dépenses', 'Information', { Duree_min: 5, Parent: 52, Invites: ids(2) }),
      pt(54, 5, 'Avis de la cellule', 'Discussion', { Duree_min: 10, Parent: 52, Presentateurs: ['L', 23] }),
      pt(55, 6, 'Questions diverses', 'Information', { Duree_min: 10 }),
      pt(56, 7, 'Point d\'appui (si le temps le permet)', 'Information', { Duree_min: 10, En_option: true, Invites: ids(0), Presentateurs: ['L', 24] }),
      pt(57, 8, '', 'Information', { Duree_min: 10, En_option: true })
    ]);
  };
  const fresh = async extra => { await setup(Object.assign({ people: PEOPLE, rows }, extra || {})); toOdj(); };
  function toOdj() { fireMouse(q('[data-act="step"][data-v="odj"]'), 'click'); }
  const btn = () => q('[data-act="odj-print"]');

  // Fenêtre d'impression simulée : un document inerte, jamais de vraie impression.
  function stubOpen(mode) {
    const real = window.open, state = { opened: 0, printed: 0, doc: null, win: null };
    window.open = function () {
      state.opened++;
      if (mode === 'blocked') return null;
      state.doc = document.implementation.createHTMLDocument('');
      state.win = { document: state.doc, focus() {}, close() { state.closed = true; }, print() { state.printed++; if (mode === 'throw') throw new Error('impression refusée'); } };
      return state.win;
    };
    state.restore = () => { window.open = real; };
    return state;
  }
  const texts = (doc, sel) => Array.from(doc.querySelectorAll(sel)).map(e => e.textContent.replace(/\s+/g, ' ').trim());

  // La feuille pour une séance du jeu, sans passer par la page (logique pure).
  function sheetFor(rowsIn, extra) {
    return IP.buildSheet(Object.assign({
      instanceName: 'CTO Innovation', num: '14', date: '2026-11-23', startMin: 570, lastEnd: 700, seanceEnd: 750, salle: 'Salle Condorcet', rows: rowsIn, now: new Date(2026, 10, 20),
      personName: id => ({ 1: 'Chloé Petit', 2: 'Alain Zorro', 3: 'Béatrice Aubry', 4: HOSTILE, 5: '  ' })[id],
      projectLabel: id => ({ 10: 'INNOVX', 11: 'NOTIFY · Prolongation' })[id] || '',
      guestPerson: gid => ({ 101: 1, 102: 2, 103: 3, 104: 4, 105: 5, 106: 2 })[gid],
      natureLabel: n => ({ validation: 'Validation', discussion: 'Discussion', information: 'Information' })[n]
    }, extra || {}));
  }
  const row = (id, start, end, p, more) => Object.assign({ p: Object.assign({ id, titre: 'Point ' + id, nature: 'discussion', projets: [], presentateurs: [], invites: [] }, p || {}), start, end }, more || {});
  const parse = html => new DOMParser().parseFromString(html, 'text/html');

  describe('ODJ imprimable — logique pure (instances-print.js)', function () {
    it('une ligne par point, ses sous-points juste dessous, les points en option à part et sans horaire', function () {
      const top = row(1, 570, 600, { titre: 'Parent' }, { subRows: [row(2, 570, 585, { titre: 'Sous 1' }, { sub: true }), row(3, 585, 600, { titre: 'Sous 2' }, { sub: true })] });
      const opt = row(4, 700, 700, { titre: 'Optionnel' }, { option: true, subRows: [row(5, 700, 700, { titre: 'Sous option' }, { sub: true, option: true })] });
      const s = sheetFor([top, row(6, 600, 620, { titre: 'Suivant' }), opt]);
      assertDeepEqual(s.rows.map(r => r.kind + ':' + r.titre), ['point:Parent', 'sub:Sous 1', 'sub:Sous 2', 'point:Suivant']);
      assertDeepEqual(s.options.map(r => r.kind + ':' + r.titre), ['option:Optionnel', 'option-sub:Sous option']);
      assertEqual(s.rows[0].start, '09:30'); assertEqual(s.rows[0].end, '10:00'); assertEqual(s.rows[0].duree, '30 min'); assertEqual(s.rows[1].start, '09:30'); assertEqual(s.rows[2].start, '09:45');
      assertEqual(s.options[0].start, '', 'pas d\'horaire pour un point en option');
      assertEqual(s.summary, '3 points dont 1 en option · 2 h 10 · fin prévue à 11:40');
    });

    it('en-tête : instance, séance, jour en toutes lettres (1er, mois accentués), horaire de la séance, lieu', function () {
      const s = sheetFor([]);
      assertEqual(s.instance, 'CTO Innovation'); assertEqual(s.seance, 'séance n°14');
      assertDeepEqual(s.meta, ['Lundi 23 novembre 2026', '09:30 – 12:30', 'Salle Condorcet']);
      assertEqual(IP.longDate('2027-02-01'), 'lundi 1er février 2027'); assertEqual(IP.longDate('2026-12-08'), 'mardi 8 décembre 2026'); assertEqual(IP.longDate('2026-08-31'), 'lundi 31 août 2026');
      assertEqual(IP.longDate(''), '');
      assertDeepEqual(sheetFor([], { date: '', salle: '' }).meta, ['Date à fixer', '09:30 – 12:30'], 'sans date ni lieu : aucune valeur vide');
      assertEqual(sheetFor([]).fileTitle, 'ODJ CTO Innovation n°14 - 2026-11-23', 'nom proposé au PDF');
    });

    it('les noms sont COMPLETS (jamais des initiales), les invités sont triés et sans doublon, un invité inconnu n\'est pas inventé', function () {
      const s = sheetFor([row(1, 570, 600, { presentateurs: [2, 1], invites: [102, 101, 103, 106, 999] })]);
      assertDeepEqual(s.rows[0].presentateurs, ['Alain Zorro', 'Chloé Petit'], 'présentateurs dans l\'ordre saisi');
      assertDeepEqual(s.rows[0].invites, ['Alain Zorro', 'Béatrice Aubry', 'Chloé Petit'], 'invités par ordre alphabétique, Alain Zorro une seule fois');
      assertTrue(s.rows[0].invites.every(n => n.length > 3 && /\s/.test(n)), 'prénom ET nom');
    });

    it('aucune cellule vide : un tiret quand il n\'y a ni projet, ni présentateur, ni invité ; « Sans titre » pour un point sans titre ; un nom vide est un tiret', function () {
      const s = sheetFor([row(1, 570, 600, { titre: '   ' }), row(2, 600, 610, { presentateurs: [5], projets: [11, 99] })]);
      const doc = parse(IP.sheetHtml(s));
      const cells = Array.from(doc.querySelectorAll('tbody tr.pt td, tbody tr.sub td'));
      assertEqual(cells.length, 12);
      cells.forEach((td, i) => assertTrue(td.textContent.trim().length > 0, 'cellule ' + i + ' vide'));
      assertEqual(s.rows[0].titre, 'Sans titre');
      assertDeepEqual(s.rows[0].projets, []); assertTrue(/—/.test(doc.querySelector('tbody tr td.proj').textContent), 'tiret pour le projet');
      assertDeepEqual(s.rows[1].presentateurs, ['—'], 'nom vide : tiret'); assertDeepEqual(s.rows[1].projets, ['NOTIFY · Prolongation', '—'], 'projet inconnu : tiret');
    });

    it('le texte venu de Grist est échappé (aucun HTML injecté) et les notes internes ne sont jamais imprimées', function () {
      const evil = '<img src=x onerror=alert(1)>';
      const s = sheetFor([row(1, 570, 600, { titre: evil, notes: 'NOTE INTERNE', celluleOp: 'COMMENTAIRE INTERNE', presentateurs: [4], projets: [10] })], { instanceName: evil, salle: evil });
      const html = IP.sheetHtml(s), doc = parse(html);
      assertEqual(doc.querySelectorAll('img').length, 0, 'aucune balise injectée');
      assertEqual(doc.querySelectorAll('script').length, 0);
      assertTrue(doc.body.textContent.indexOf(evil) >= 0, 'le texte reste lisible tel quel');
      assertFalse(/NOTE INTERNE|COMMENTAIRE INTERNE/.test(html), 'notes et commentaires de la cellule op restent internes');
    });

    it('un nom de 150 caractères sans espace est imprimé en entier (rien n\'est tronqué par des points de suspension)', function () {
      const s = sheetFor([row(1, 570, 600, { presentateurs: [4], invites: [104] })]);
      const doc = parse(IP.sheetHtml(s));
      assertEqual(texts(doc, 'td.pres')[0], HOSTILE); assertEqual(texts(doc, 'td.inv')[0], HOSTILE);
      assertFalse(/text-overflow|ellipsis|…/.test(IP.sheetHtml(s).replace(/Édité/, '')), 'ni troncature CSS ni points de suspension');
    });

    it('document complet : une table à six colonnes avec en-tête répété, lignes insécables, A4 paysage, titre = nom de fichier', function () {
      const html = IP.sheetHtml(sheetFor([row(1, 570, 600, {})])), doc = parse(html);
      assertDeepEqual(texts(doc, 'thead th'), ['Horaire', 'Type', 'Sujet', 'Projet', 'Présenté par', 'Invités']);
      assertTrue(/size:A4 landscape/.test(html), 'A4 paysage');
      assertTrue(/thead\{display:table-header-group\}/.test(html), 'l\'en-tête se répète sur chaque page');
      assertTrue(/tr\{break-inside:avoid;page-break-inside:avoid\}/.test(html), 'aucune ligne scindée entre deux pages');
      assertEqual(doc.title, 'ODJ CTO Innovation n°14 - 2026-11-23');
      assertEqual(texts(parse(IP.sheetHtml(sheetFor([]))), 'tbody td')[0], '— Aucun point', 'séance sans point : un tiret et le mot « Aucun point »');
    });
  });

  describe('ODJ imprimable — mise en page de la feuille', function () {
    // La feuille est chargée dans un cadre de la largeur d'une page A4 paysage (297 mm = 1123 px à 96 dpi), comme à l'impression.
    async function inFrame(html, fn) {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:absolute;left:0;top:0;width:1123px;height:900px;border:0;visibility:hidden';
      document.body.appendChild(frame);
      try {
        await new Promise(resolve => { frame.onload = resolve; frame.srcdoc = html; });
        await fn(frame.contentDocument);
      } finally { frame.remove(); }
    }
    const bigSheet = () => sheetFor(Array.from({ length: 14 }, (_, i) => row(i + 1, 570 + i * 10, 580 + i * 10, {
      titre: 'Point ' + (i + 1) + ' ' + 'très long titre '.repeat(i % 4 + 1), presentateurs: [4, 1], projets: [10, 11, 10, 11], invites: [101, 102, 103, 104, 105], nature: ['validation', 'discussion', 'information'][i % 3]
    }, i % 5 === 0 ? { subRows: [row(100 + i, 570, 575, { titre: 'Sous-point', invites: [101] }, { sub: true })] } : {})), { salle: HOSTILE, instanceName: 'Comité de pilotage de la programmation ' + HOSTILE.slice(0, 60) });

    it('rien ne déborde ni n\'est rogné (cellules, titre, lieu), même avec des noms de 150 caractères, des titres longs et quatre projets par point', async function () {
      await inFrame(IP.sheetHtml(bigSheet()), async doc => {
        const cells = Array.from(doc.querySelectorAll('td, th, .meta li, h1'));
        assertTrue(cells.length > 80, 'beaucoup de cellules mesurées : ' + cells.length);
        const bad = cells.filter(td => td.scrollWidth > td.clientWidth + 1).map(td => td.className + ':' + td.textContent.slice(0, 30));
        assertEqual(bad.length, 0, 'cellules qui débordent : ' + bad.join(' | '));
        const body = doc.documentElement;
        assertTrue(body.scrollWidth <= 1123, 'la feuille tient dans la largeur de la page : ' + body.scrollWidth);
      });
    });

    it('chaque ligne garde un seul bloc : « insécable » s\'applique à toutes les lignes, y compris les sous-points', async function () {
      await inFrame(IP.sheetHtml(bigSheet()), async doc => {
        const trs = Array.from(doc.querySelectorAll('tbody tr'));
        assertTrue(trs.length >= 14);
        trs.forEach(tr => assertEqual(doc.defaultView.getComputedStyle(tr).breakInside, 'avoid'));
        assertEqual(doc.defaultView.getComputedStyle(doc.querySelector('thead')).display, 'table-header-group');
      });
    });

    it('plusieurs lignes pour un seul point quand ça dépasse : la ligne grandit, rien n\'est coupé', async function () {
      const long = Array.from({ length: 30 }, (_, i) => 'Prénom-Composé' + i + ' Nom-De-Famille' + i);
      const s = sheetFor([row(1, 570, 600, { titre: 'Court', invites: [101] }), row(2, 600, 630, { titre: 'Long', invites: Array.from({ length: 12 }, (_, i) => 101 + i) })], {
        personName: id => long[id % 30], guestPerson: gid => gid - 100
      });
      await inFrame(IP.sheetHtml(s), async doc => {
        const [short, tall] = Array.from(doc.querySelectorAll('tbody tr')).map(tr => tr.getBoundingClientRect().height);
        assertTrue(tall > short, 'le point à cinq invités est plus haut : ' + Math.round(tall) + ' > ' + Math.round(short));
      });
    });
  });

  describe('ODJ imprimable — bouton de l\'étape « Ordre du jour »', function () {
    it('le bouton « Imprimer l\'ODJ » est dans la barre de l\'étape, avant « + », sans ligne de plus ; absent des autres étapes et d\'une séance sans point', async function () {
      await fresh();
      assertTrue(!!btn(), 'bouton présent à l\'étape ODJ');
      assertEqual(btn().textContent.trim(), 'Imprimer l\'ODJ');
      assertEqual(btn().closest('.in-toolbar'), q('.in-toolbar'), 'dans la barre existante');
      assertTrue(btn().compareDocumentPosition(q('.in-toolbar [data-act="pt-add"]')) & Node.DOCUMENT_POSITION_FOLLOWING, 'juste avant le bouton « + »');
      assertTrue(!!btn().title, 'infobulle');
      fireMouse(q('[data-act="step"][data-v="invites"]'), 'click');
      assertFalse(!!btn(), 'pas à l\'étape Invités');
      await fresh({ rows: d => { rows(d); d.Instance_Points = d.Instance_Points.filter(p => p.Seance !== 2); } });
      toOdj();
      assertFalse(!!btn(), 'séance sans point : rien à imprimer, pas de bouton grisé');
    });

    it('la barre reste sur UNE ligne à 1100 px avec le bouton (la hauteur n\'a pas grandi)', async function () {
      const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
      const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
      const host = document.getElementById('app-dom'), before = host.getAttribute('style');
      host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px';
      const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden'); view.classList.remove('hidden');
      try {
        await fresh();
        const bar = q('.in-toolbar'), tops = Array.from(bar.children).map(c => c.getBoundingClientRect()).filter(r => r.height > 0);
        assertTrue(bar.getBoundingClientRect().height <= 36, 'barre sur une ligne : ' + Math.round(bar.getBoundingClientRect().height));
        assertTrue(tops.every(r => r.right <= bar.getBoundingClientRect().right + 1), 'rien ne déborde à droite');
        const b = btn().getBoundingClientRect(); assertTrue(b.height >= 28 && b.width >= 100, 'bouton cliquable : ' + Math.round(b.width) + '×' + Math.round(b.height));
      } finally {
        view.classList.toggle('hidden', wasHidden);
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        style.remove();
      }
    });

    it('cliquer ouvre la feuille dans un nouvel onglet, la remplit (tous les points, noms complets, horaires) et lance l\'impression ; rien n\'est écrit dans Grist', async function () {
      await fresh();
      const stub = stubOpen('ok');
      try {
        window.__TEST_CALLS__.length = 0;
        fireMouse(btn(), 'click');
        assertEqual(stub.opened, 1, 'un seul onglet, ouvert sur le clic même');
        const doc = stub.doc;
        assertEqual(doc.title, 'ODJ CTO Innovation n°14 - 2026-11-23');
        assertDeepEqual(texts(doc, 'thead th'), ['Horaire', 'Type', 'Sujet', 'Projet', 'Présenté par', 'Invités']);
        const titles = texts(doc, 'tbody td.subj');
        assertDeepEqual(titles, ['Approbation du compte rendu', 'INNOVX — jalon', 'Prolongation de convention', 'Annexe des dépenses', 'Avis de la cellule', 'Questions diverses', 'Point d\'appui (si le temps le permet)', 'Sans titre'], 'tous les points, sous-points compris, options à la fin');
        const inv = texts(doc, 'tbody tr')[0];
        FULL.forEach(n => assertTrue(inv.indexOf(n) >= 0, n + ' en toutes lettres : ' + inv));
        assertDeepEqual(texts(doc, 'tbody tr.pt td.type').slice(0, 3), ['Validation', 'Discussion', 'Validation']);
        const projets = Array.from(doc.querySelectorAll('tbody tr.pt td.proj')).slice(0, 3).map(td => Array.from(td.querySelectorAll('.pj, .none')).map(e => e.textContent).join(' + '));
        assertDeepEqual(projets, ['—', 'INNOVX + NOTIFY', 'INNOVX'], 'projets : un repère par projet, tiret quand il n\'y en a pas');
        assertTrue(/09:30/.test(texts(doc, 'tbody tr td.time')[0]) && /09:40/.test(texts(doc, 'tbody tr td.time')[0]), 'horaire de début et de fin du premier point');
        assertEqual(texts(doc, '.meta li').join(' | '), 'Lundi 23 novembre 2026 | 09:30 – 12:30 | Salle Condorcet');
        assertFalse(/NOTE INTERNE|COMMENTAIRE CELLULE OP/.test(doc.documentElement.outerHTML), 'notes internes jamais imprimées');
        await waitFor(() => stub.printed === 1, 'impression lancée');
        assertEqual(window.__TEST_CALLS__.filter(c => ['UpdateRecord', 'AddRecord', 'BulkUpdateRecord', 'RemoveRecord'].indexOf(c.type) >= 0).length, 0, 'aucune écriture dans Grist');
        assertTrue(/Ordre du jour ouvert/.test(document.getElementById('toast').textContent), 'message visible : ' + document.getElementById('toast').textContent);
        assertFalse(document.getElementById('toast').classList.contains('error'));
      } finally { stub.restore(); }
    });

    it('« Invités » = SEULEMENT les invités posés sur le point (jamais toute la liste de la séance) : un invité de la séance absent du point n\'y figure pas', async function () {
      await fresh();
      const stub = stubOpen('ok');
      try {
        fireMouse(btn(), 'click');
        const inv = Array.from(stub.doc.querySelectorAll('tbody tr')).map(tr => Array.from(tr.querySelectorAll('td.inv li, td.inv .none')).map(e => e.textContent.replace(/[;\s]+$/, '').trim()));
        // Séance : six invités (FULL + le nom de 150 caractères). Point 51 : Montgolfier, Marie-Hélène, Petit seulement (ids(3, 1, 2) = Delacroix, Montgolfier, Petit).
        assertDeepEqual(inv[1].slice().sort(), ['Anne-Sophie Delacroix-Villeneuve', 'Chloé Petit', 'Jean-Baptiste Montgolfier-Saint-Exupéry'].sort(), 'point 51 : ses trois invités, pas les six de la séance');
        assertDeepEqual(inv[2], ['—'], 'point 52 : aucun invité sur le point, même si la séance en a six');
        assertDeepEqual(inv[3], ['Chloé Petit'], 'sous-point 53 : son seul invité');
        assertDeepEqual(inv[4], ['—'], 'sous-point 54 : aucun');
        assertEqual(inv[0].length, 5, 'point 50 : ses cinq invités, pas le sixième (le nom de 150 caractères n\'est pas sur ce point)');
        assertFalse(inv[0].indexOf(HOSTILE) >= 0);
      } finally { stub.restore(); }
    });

    it('la feuille suit l\'ordre de passage, quel que soit l\'affichage choisi (« Par type » ne change pas l\'ordre imprimé)', async function () {
      await fresh();
      const stub = stubOpen('ok');
      try {
        fireMouse(q('[data-act="odj-vue"][data-v="type"]'), 'click');
        await wait(30);
        fireMouse(btn(), 'click');
        assertEqual(texts(stub.doc, 'tbody td.subj')[1], 'INNOVX — jalon', 'ordre de passage conservé');
        assertEqual(texts(stub.doc, 'tbody td.subj')[0], 'Approbation du compte rendu');
      } finally { stub.restore(); }
    });

    it('onglet refusé par le navigateur : la feuille s\'imprime depuis un cadre caché de la page, sans message d\'erreur ; le cadre est retiré ensuite', async function () {
      await fresh();
      const stub = stubOpen('blocked');
      let printed = 0, frame = null;
      try {
        const before = document.querySelectorAll('iframe[aria-hidden="true"]').length;
        fireMouse(btn(), 'click');
        frame = Array.from(document.querySelectorAll('iframe[aria-hidden="true"]')).pop();
        assertEqual(document.querySelectorAll('iframe[aria-hidden="true"]').length, before + 1, 'cadre caché créé');
        frame.contentWindow.print = () => { printed++; };
        assertEqual(texts(frame.contentDocument, 'tbody td.subj').length, 8, 'la feuille complète est dans le cadre');
        await waitFor(() => printed === 1, 'impression depuis le cadre');
        assertTrue(/Impression de l'ordre du jour lancée/.test(document.getElementById('toast').textContent), 'message : ' + document.getElementById('toast').textContent);
        assertFalse(document.getElementById('toast').classList.contains('error'));
      } finally { stub.restore(); if (frame) frame.remove(); }
    });

    it('une impression refusée par la fenêtre ne casse rien (pas d\'exception, la feuille reste ouverte pour Ctrl+P)', async function () {
      await fresh();
      const stub = stubOpen('throw');
      try {
        fireMouse(btn(), 'click');
        await waitFor(() => stub.printed === 1, 'impression tentée');
        await wait(30);
        assertFalse(!!stub.closed, 'la fenêtre reste ouverte');
        assertEqual(texts(stub.doc, 'tbody td.subj').length, 8);
      } finally { stub.restore(); }
    });

    it('cliquer deux fois ouvre deux feuilles à jour : un point renommé entre-temps est imprimé sous son nouveau titre', async function () {
      await fresh();
      const stub = stubOpen('ok');
      try {
        fireMouse(btn(), 'click');
        assertEqual(texts(stub.doc, 'tbody td.subj')[5], 'Questions diverses');
        const ta = q('textarea[data-chg="pt-titre"][data-id="55"]');
        setValue(ta, 'Questions diverses et clôture'); fire(ta, 'change');
        await waitFor(() => q('textarea[data-chg="pt-titre"][data-id="55"]') && q('textarea[data-chg="pt-titre"][data-id="55"]').value === 'Questions diverses et clôture', 'titre relu');
        fireMouse(btn(), 'click');
        assertEqual(stub.opened, 2);
        assertEqual(texts(stub.doc, 'tbody td.subj')[5], 'Questions diverses et clôture');
      } finally { stub.restore(); }
    });
  });
}());
