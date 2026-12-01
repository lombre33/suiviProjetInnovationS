/**
 * Non-regression suite : grands programmes d'un point d'ordre du jour (page Instances, Antoine, 01/12/2026).
 * « Dans les ODJ, j'aimerais pouvoir rattacher chaque point discrètement via une petite bulle qui ne met pas le nom en entier, sinon ça ne rentre pas, à un grand programme
 * ou à deux (PUI et InnovationS), et pouvoir trier de cette manière-là. »
 *
 * Modèle : `Instance_Points.Grands_programmes`, une LISTE DE RÉFÉRENCES vers la table `Grands_Programmes` (jamais du texte), créée par le widget seulement quand cette table existe.
 * Une pastille par programme (l'abréviation, le nom en entier au survol) posée à cheval sur le bord haut de la carte : aucune place prise dans la ligne. Un menu coche / décoche
 * (plusieurs programmes possibles). Vue « Par programme » : les points groupés par programme (un point à deux programmes sous le premier), choix retenu par utilisateur comme la vue
 * « Par type ».
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
  const D = window.InstancesData;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const attrs = a => Object.keys(a || {}).map(k => `[data-${k}="${a[k]}"]`).join('');
  function click(act, a) {
    const el = q(`[data-act="${act}"]` + attrs(a));
    if (!el) throw new Error(`Bouton introuvable : ${act} ${JSON.stringify(a || {})}`);
    fireMouse(el, 'click');
  }
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const progWrites = () => calls('UpdateRecord', 'Instance_Points').filter(c => 'Grands_programmes' in c.fields);
  const point = id => q(`.in-pt[data-pt="${id}"]`);
  const pills = id => Array.from(point(id).querySelectorAll('.in-pprog button.in-pgm')).map(b => b.textContent);
  const mk = (rows, cols) => { const table = {}; cols.forEach(c => { table[c] = rows.map(r => (r[c] === undefined ? null : r[c])); }); return table; };

  // Les grands programmes du jeu de test : « InnovationS » (sigle IS), « PUI » et « DReaM » (assez courts pour rester en entier), un nom long. La colonne d'acronymes est REMPLIE sur deux lignes avec
  // un sigle qui n'est pas celui du nom (« PUI » sur InnovationS, retour d'Antoine du 01/12 16:22) : elle ne doit jamais se lire sur la pastille.
  const GRANDS = () => [{ id: 1, Nom: 'InnovationS', Acronymes: 'PUI' }, { id: 2, Nom: 'PUI', Acronymes: '' }, { id: 3, Nom: 'DReaM', Acronymes: '' }, { id: 4, Nom: 'Plan France 2030', Acronymes: 'F2030' }];
  const withGrands = d => { d.Grands_Programmes = GRANDS(); };
  // Dans le jeu de suite-instances.js : CTO n°14 (séance 2, affichée) avec les points 1 (validation), 2 (discussion) et 3 (validation).
  const withPills = d => {
    withGrands(d);
    d.Instance_Points.find(p => p.id === 1).Grands_programmes = ['L', 1];
    d.Instance_Points.find(p => p.id === 2).Grands_programmes = ['L', 2, 1]; // deux programmes (saisis dans le désordre)
    d.Instance_Points.find(p => p.id === 3).Grands_programmes = ['L'];
  };

  async function withLayout(fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1600px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — logique pure
  // ---------------------------------------------------------------------------------------------
  describe('Grands programmes d\'un point — abréviation et classement', function () {
    it('abréviation de la pastille : tirée du nom seul (le nom s\'il est court, sinon son sigle, sinon ses premières lettres), jamais de la colonne d\'acronymes', function () {
      assertEqual(L.programmeShort('Plan France 2030', 'F2030'), 'PF', 'un second argument (acronyme de la table) est ignoré');
      assertEqual(L.programmeShort('InnovationS', 'PUI'), 'IS', 'jamais « PUI » sur InnovationS');
      assertEqual(L.programmeShort('InnovationS', ''), 'IS', 'majuscules du nom : InnovationS → IS');
      assertEqual(L.programmeShort('PUI', ''), 'PUI'); assertEqual(L.programmeShort('ACT', ''), 'ACT');
      assertEqual(L.programmeShort('IdEx', ''), 'IdEx'); assertEqual(L.programmeShort('DReaM', ''), 'DReaM', 'cinq lettres ou moins : le nom tel quel');
      assertEqual(L.programmeShort('Plan France 2030', ''), 'PF', 'sans acronyme : les majuscules (PF)');
      assertEqual(L.programmeShort('programme national', ''), 'prog.', 'ni sigle ni nom court : les quatre premières lettres');
      assertEqual(L.programmeShort('  Grand   Plan  ', ''), 'GP', 'espaces superflus ignorés');
      assertEqual(L.programmeShort('', ''), '');
    });

    it('classement par programme : chaque point sous son premier programme (ordre de la table), les points sans programme en dernier, un groupe vide n\'est pas listé', function () {
      const grands = [{ id: 1, nom: 'InnovationS' }, { id: 2, nom: 'PUI' }, { id: 3, nom: 'DReaM' }];
      const row = (id, ids) => ({ p: { id, grands: ids } });
      const sched = [row(10, [2]), row(11, []), row(12, [2, 1]), row(13, [1]), row(14, [99]), row(15, [3, 1])];
      const g = L.groupByProgramme(sched, grands);
      assertDeepEqual(g.map(x => x.id + ':' + x.rows.map(r => r.p.id).join(',')), ['1:12,13,15', '2:10', '0:11,14'], 'IS d\'abord (12 et 15 y ont leur premier programme dans la table), puis PUI ; 14 (programme inconnu) et 11 sans programme');
      assertEqual(g[0].grand.nom, 'InnovationS'); assertEqual(g[2].grand, null);
      assertEqual(g.reduce((n, x) => n + x.rows.length, 0), 6, 'chaque point une seule fois');
      assertDeepEqual(L.groupByProgramme(sched, []).map(x => x.rows.length), [6], 'table vide : tout est sans programme');
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 2 — modèle et colonne
  // ---------------------------------------------------------------------------------------------
  describe('Grands programmes d\'un point — modèle et colonne Grist', function () {
    it('le modèle lit la table des grands programmes (abréviation, teinte par ordre) et les programmes de chaque point', async function () {
      await setup({ rows: withPills });
      const m = window.InstancesPage.state.model;
      assertDeepEqual(m.grands.map(g => [g.id, g.nom, g.court, g.tone]), [[1, 'InnovationS', 'IS', 0], [2, 'PUI', 'PUI', 1], [3, 'DReaM', 'DReaM', 2], [4, 'Plan France 2030', 'PF', 3]]);
      assertEqual(m.grandsById[2].nom, 'PUI');
      const pts = m.seanceById[2].points;
      assertDeepEqual(pts.map(p => p.grands), [[1], [2, 1], []], 'listes de références lues telles quelles (ordre saisi conservé)');
    });

    it('sans table Grands_Programmes : modèle vide, aucune colonne créée, aucune pastille, pas de vue « Par programme », une vue retenue « programme » retombe sur Timing', async function () {
      await setup({});
      const m = window.InstancesPage.state.model;
      assertDeepEqual(m.grands, []);
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' && c.table === 'Instance_Points' && c.colId === 'Grands_programmes').length, 0, 'une référence vers une table absente ferait refuser la création : on ne la crée pas');
      click('step', { v: 'odj' });
      assertEqual(qa('.in-pprog').length, 0, 'aucune pastille');
      assertEqual(qa('.in-toolbar .in-seg button').length, 2, 'Timing et Par type seulement');
    });

    it('la colonne Instance_Points.Grands_programmes est créée par le widget en liste de références vers Grands_Programmes (colonne affichée Nom, bulle d\'aide), seulement quand la table existe', async function () {
      window.InstancesPage._reset();
      const data = { Instances: [{ id: 1, Instances: 'CTO Innovation' }], Suivi_Instance: [], Instance_Points: [{ id: 1, Seance: 2, Ordre: 1, Titre: 'Ancien', Nature: 'Discussion', Duree_min: 10, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }] };
      window.__mockSetTable('Instances', mk(data.Instances, ['id', 'Instances']));
      window.__mockSetTable('Suivi_Instance', mk([], ['id', 'Nom', 'Instance', 'Numero', 'date', 'Heure', 'Salle']));
      window.__mockSetTable('Instance_Points', mk(data.Instance_Points, Object.keys(data.Instance_Points[0])));
      window.__mockSetTable('Grands_Programmes', mk(GRANDS(), ['id', 'Nom', 'Acronymes']));
      await window.CoreGrist.loadAllTables();
      await window.InstancesPage.open();
      const added = window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' && c.table === 'Instance_Points' && c.colId === 'Grands_programmes');
      assertEqual(added.length, 1, 'colonne ajoutée à la table Instance_Points déjà créée');
      assertEqual(added[0].colInfo.type, 'RefList:Grands_Programmes', 'une liste de références, jamais du texte');
      const def = D.NEW_TABLES.find(t => t.id === 'Instance_Points').cols.find(c => c.id === 'Grands_programmes');
      assertEqual(def.display.column, 'Nom', 'colonne affichée : le nom du programme');
      assertTrue(!!def.description, 'bulle d\'aide');
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 3 — la page
  // ---------------------------------------------------------------------------------------------
  describe('Grands programmes d\'un point — pastilles et menu', function () {
    it('une pastille par programme (abréviation, nom en entier au survol) sur chaque point ; un point sans programme n\'a qu\'un bouton pointillé', async function () {
      await setup({ rows: withPills });
      click('step', { v: 'odj' });
      assertDeepEqual(pills(1), ['IS']); assertDeepEqual(pills(2), ['PUI', 'IS'], 'dans l\'ordre saisi');
      assertEqual(point(1).querySelector('.in-pgm').title, 'InnovationS — cliquer pour modifier', 'nom en entier au survol');
      assertEqual(point(1).querySelector('.in-pgm').getAttribute('aria-label'), 'Grand programme : InnovationS');
      assertEqual(pills(3).length, 0, 'aucune pastille sur un point sans programme');
      const add = point(3).querySelector('.in-pprog .in-pgadd');
      assertTrue(!!add, 'le bouton pointillé pour rattacher');
      assertEqual(add.getAttribute('aria-label'), 'Rattacher à un grand programme');
      assertEqual(point(1).querySelectorAll('.in-pprog .in-pgadd').length, 0, 'plus de bouton pointillé quand il y a une pastille');
      assertTrue(point(1).querySelector('.in-pgm').classList.contains('in-pc0') && point(2).querySelector('.in-pgm').classList.contains('in-pc1'), 'une teinte par programme (ordre de la table)');
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && c.table === 'Instance_Points').length, 0, 'ouvrir la page n\'écrit rien');
    });

    it('le menu liste les grands programmes ; cocher rattache (liste de références), décocher retire, le menu reste ouvert pour en cocher deux', async function () {
      await setup({ rows: withPills });
      click('step', { v: 'odj' });
      click('menu', { v: 'prog:3' });
      const items = () => qa('.in-pt[data-pt="3"] .in-menu .in-mi');
      assertDeepEqual(items().map(i => i.querySelector('.in-mi-main span:last-child').textContent), ['InnovationS', 'PUI', 'DReaM', 'Plan France 2030']);
      assertEqual(items().filter(i => i.classList.contains('in-on')).length, 0);
      assertEqual(q('.in-pt[data-pt="3"] .in-menu').getAttribute('aria-multiselectable'), 'true');
      assertEqual(q('.in-pt[data-pt="3"] .in-menu .in-pgm').textContent, 'IS', 'le menu montre aussi l\'abréviation');
      fireMouse(items()[1], 'click');
      await waitFor(() => progWrites().length === 1, 'premier programme écrit');
      assertEqual(progWrites()[0].id, 3); assertDeepEqual(progWrites()[0].fields.Grands_programmes, ['L', 2], 'liste de références : le numéro de ligne, pas le nom');
      assertTrue(!!q('.in-pt[data-pt="3"] .in-menu'), 'le menu reste ouvert');
      assertDeepEqual(pills(3), ['PUI'], 'pastille immédiatement visible');
      fireMouse(items()[0], 'click');
      await waitFor(() => progWrites().length === 2, 'second programme écrit');
      assertDeepEqual(progWrites()[1].fields.Grands_programmes, ['L', 2, 1], 'PUI et InnovationS sur le même point');
      assertDeepEqual(pills(3), ['PUI', 'IS']);
      assertEqual(items().filter(i => i.classList.contains('in-on')).length, 2, 'les deux cochés');
      fireMouse(items()[1], 'click');
      await waitFor(() => progWrites().length === 3, 'retrait écrit');
      assertDeepEqual(progWrites()[2].fields.Grands_programmes, ['L', 1], 'PUI retiré, InnovationS reste');
      assertDeepEqual(pills(3), ['IS']);
    });

    it('un clic sur une pastille ouvre le même menu ; un sous-point a ses propres programmes', async function () {
      await setup({ rows: d => { withPills(d); d.Instance_Points.push({ id: 23, Seance: 2, Ordre: 4, Titre: 'Sous-point', Nature: 'Information', Duree_min: 5, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '', Parent: 2, Grands_programmes: ['L', 3] }); } });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      assertDeepEqual(pills(23), ['DReaM'], 'le sous-point porte son programme');
      fireMouse(point(1).querySelector('.in-pprog .in-pgm'), 'click');
      assertTrue(!!q('.in-pt[data-pt="1"] .in-menu'), 'la pastille ouvre le menu');
      assertEqual(q('.in-pt[data-pt="1"] .in-menu .in-mi.in-on .in-mi-main span:last-child').textContent, 'InnovationS', 'le programme du point est coché');
    });

    it('beaucoup de programmes : un champ de recherche dans le menu ; peu : pas de champ', async function () {
      const many = Array.from({ length: 9 }, (x, i) => ({ id: i + 1, Nom: 'Programme ' + String.fromCharCode(65 + i), Acronymes: '' }));
      await setup({ rows: d => { d.Grands_Programmes = many; } });
      click('step', { v: 'odj' });
      click('menu', { v: 'prog:1' });
      assertTrue(!!q('.in-pt[data-pt="1"] .in-menu input'), 'neuf programmes : champ de recherche');
      await setup({ rows: withGrands });
      click('step', { v: 'odj' });
      click('menu', { v: 'prog:1' });
      assertFalse(!!q('.in-pt[data-pt="1"] .in-menu input'), 'quatre programmes : pas de champ');
    });
  });

  describe('Grands programmes d\'un point — vue « Par programme »', function () {
    it('les points groupés par programme (premier programme du point, table dans l\'ordre), sans programme en dernier, ordre de passage verrouillé', async function () {
      await setup({ rows: withPills });
      click('step', { v: 'odj' });
      assertDeepEqual(qa('.in-toolbar .in-seg button').map(b => b.textContent.trim()), ['Timing', 'Par type', 'Par programme']);
      click('odj-vue', { v: 'programme' });
      assertEqual(qa('.in-pt').length, 3, 'aucun point masqué, aucun en double');
      assertDeepEqual(qa('.in-pts > *').map(e => e.classList.contains('in-grph') ? 'G:' + e.querySelector('.in-pgm').textContent + ':' + e.querySelector('.in-tag-soft').textContent : e.dataset.pt),
        ['G:IS:2', '1', '2', 'G:—:1', '3'], 'InnovationS : 1 et 2 (2 y a aussi PUI, listé une seule fois) ; sans programme : 3');
      assertDeepEqual(pills(2), ['PUI', 'IS'], 'la pastille de l\'autre programme reste sur la ligne');
      assertTrue(qa('.in-pt [data-act="pt-up"], .in-pt [data-act="pt-down"]').every(b => b.disabled), 'flèches désactivées comme en vue Par type');
      assertEqual(qa('.in-pt .in-gripbtn[draggable="true"]').length, 0, 'plus de glisser-déposer');
      assertEqual(text('.in-toolbar .in-total'), '3 points · 1 h 05 · fin 10:35', 'les horaires restent ceux de l\'ordre de passage');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '10:10–10:35');
      assertTrue(q('.in-toolbar .in-seg button.in-on').textContent.indexOf('Par programme') >= 0);
      await waitFor(() => (calls('UpdateRecord', 'Preferences_Widget').pop() || { fields: {} }).fields.Inst_odj_vue === 'programme', 'vue retenue pour l\'utilisateur');
      click('odj-vue', { v: 'timing' });
      assertEqual(qa('.in-grph').length, 0); assertEqual(qa('.in-pt .in-gripbtn[draggable="true"]').length, 3, 'glisser-déposer de retour');
    });

    it('programme dont le nom est plus long que l\'abréviation : le nom en entier dans l\'en-tête du groupe ; coché ici, le point change de groupe aussitôt', async function () {
      await setup({ rows: d => { withPills(d); } });
      click('step', { v: 'odj' });
      click('odj-vue', { v: 'programme' });
      assertEqual(text('.in-grph'), 'ISInnovationS2', 'sigle, nom, nombre de points');
      click('menu', { v: 'prog:3' });
      fireMouse(qa('.in-pt[data-pt="3"] .in-menu .in-mi')[3], 'click'); // Plan France 2030 (sigle PF)
      await waitFor(() => progWrites().length === 1, 'écrit');
      assertDeepEqual(qa('.in-grph').map(e => e.textContent.replace(/\s+/g, ' ').trim()), ['ISInnovationS2', 'PFPlan France 20301'], 'le point 3 rejoint le groupe PF, plus de « sans programme »');
    });

    it('la vue retenue par utilisateur (Inst_odj_vue = programme) est restaurée à l\'ouverture', async function () {
      await setup({ noPrefs: true, rows: withPills });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_odj_vue: 'programme' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      click('step', { v: 'odj' });
      assertTrue(qa('.in-grph').length > 0, 'vue Par programme restaurée');
    });

    it('vue retenue « programme » mais table des programmes vide ou absente : l\'ordre de passage, sans erreur', async function () {
      await setup({ noPrefs: true, rows: d => { d.Grands_Programmes = []; } });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_odj_vue: 'programme' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      click('step', { v: 'odj' });
      assertEqual(qa('.in-grph').length, 0, 'aucun groupe');
      assertEqual(qa('.in-pt').length, 3, 'tous les points, dans l\'ordre de passage');
      assertEqual(qa('.in-pprog').length, 0, 'aucune pastille');
      assertTrue(q('.in-toolbar .in-seg button.in-on').textContent.indexOf('Timing') >= 0, 'Timing actif');
    });
  });

  describe('Grands programmes d\'un point — récap et déplacement', function () {
    it('le récap retrouve un point par son grand programme (nom ou abréviation) dans les ordres du jour passés', async function () {
      const RC = window.InstancesRecap;
      assertTrue(!!RC, 'module récap');
      await setup({ rows: withPills });
      const model = window.InstancesPage.state.model;
      const cards = RC.buildCards(model, { today: '2026-11-20', horizon: 6, vides: true, folded: {}, progress: () => ({ done: 0, total: 0 }) });
      const rows = cards.reduce((all, c) => all.concat(c.rows), []);
      const r1 = rows.find(r => r.pointId === 1), r3 = rows.find(r => r.pointId === 3);
      assertDeepEqual(r1.grands.map(g => g.nom), ['InnovationS']); assertDeepEqual(r3.grands, []);
      assertTrue(r1.hay.indexOf('innovations') >= 0 && rows.find(r => r.pointId === 2).hay.indexOf('pui') >= 0, 'le texte cherché contient le nom du programme');
    });

    it('déplacer un point vers une autre séance garde ses grands programmes (la ligne du point reste la même : seuls la séance et le rang changent)', async function () {
      await setup({ rows: withPills });
      click('step', { v: 'odj' });
      click('menu', { v: 'move:2' });
      const row = q('.in-pt[data-pt="2"] .in-menu [data-act="pt-move-to"]');
      assertTrue(!!row, 'une séance proposée');
      fireMouse(row, 'click');
      await waitFor(() => calls('UpdateRecord', 'Instance_Points').some(c => c.id === 2 && 'Seance' in c.fields), 'déplacement écrit');
      assertEqual(progWrites().length, 0, 'aucune écriture des programmes : la colonne n\'est pas touchée');
    });
  });

  describe('Grands programmes d\'un point — mise en page réelle', function () {
    it('les pastilles ne prennent aucune place : hauteur des cartes, largeur du titre et nombre d\'éléments de la grille identiques avec ou sans programmes', async function () {
      await withLayout(async () => {
        const measure = async rows => {
          await setup({ rows });
          click('step', { v: 'odj' });
          q('.in-pts').style.width = '1154px';
          await new Promise(r => setTimeout(r, 220));
          return { h: [1, 2, 3].map(id => Math.round(point(id).getBoundingClientRect().height)), w: [1, 2, 3].map(id => Math.round(point(id).querySelector('.in-ptitle').getBoundingClientRect().width)), n: q('.in-pts').children.length };
        };
        const base = await measure(() => {});
        const withTable = await measure(withGrands);
        const full = await measure(withPills);
        assertDeepEqual(withTable, base, 'table présente, aucun point rattaché : rien ne bouge');
        assertDeepEqual(full, base, 'deux programmes sur un point : ni hauteur, ni largeur de titre, ni ligne de plus');
      });
    });

    it('menu ouvert : chaque ligne est atteignable à la souris (au-dessus du voile qui ferme les menus), sinon le clic referme le menu sans rien cocher', async function () {
      await withLayout(async () => {
        await setup({ rows: withPills });
        click('step', { v: 'odj' });
        for (const key of ['prog:2', 'prog:3']) { // avec pastilles, puis avec le bouton pointillé
          click('menu', { v: key });
          const items = qa('.in-pt .in-pprog .in-menu .in-mi');
          assertEqual(items.length, 4, 'les quatre programmes sont listés');
          items.forEach(item => {
            item.scrollIntoView({ block: 'center' }); // elementFromPoint ne voit que la partie visible de la fenêtre
            const r = item.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            assertTrue(!!top && item.contains(top), 'le centre de « ' + item.textContent.trim() + ' » est recouvert par ' + (top ? top.className : 'rien') + ' (menu ' + key + ')');
          });
          assertTrue(Number(getComputedStyle(q('.in-pprog.in-open')).zIndex) > Number(getComputedStyle(q('.in-backdrop')).zIndex), 'la pastille au menu ouvert passe au-dessus du voile');
          click('menu-close');
        }
      });
    });

    it('un vrai clic de souris sur une ligne du menu coche le programme (le menu reste ouvert) ; un second décoche', async function () {
      await withLayout(async () => {
        await setup({ rows: withPills });
        click('step', { v: 'odj' });
        click('menu', { v: 'prog:3' });
        const hit = idx => { const item = qa('.in-pt[data-pt="3"] .in-menu .in-mi')[idx]; item.scrollIntoView({ block: 'center' }); const r = item.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); fireMouse(top, 'click'); };
        hit(0); // InnovationS
        await waitFor(() => progWrites().length === 1, 'écrit');
        assertDeepEqual(progWrites()[0].fields.Grands_programmes, ['L', 1], 'liste de références vers la ligne InnovationS');
        assertDeepEqual(pills(3), ['IS'], 'la pastille « IS » (jamais « PUI ») apparaît sur le point');
        assertTrue(!!q('.in-pt[data-pt="3"] .in-menu'), 'le menu reste ouvert');
        hit(0);
        await waitFor(() => progWrites().length === 2, 'retiré');
        assertDeepEqual(progWrites()[1].fields.Grands_programmes, ['L'], 'décoché : liste vide');
      });
    });

    it('la pastille est petite (18 px), à cheval sur le bord haut de la carte, à droite, au-dessus des autres éléments ; le bouton pointillé n\'apparaît qu\'au survol', async function () {
      await withLayout(async () => {
        await setup({ rows: withPills });
        click('step', { v: 'odj' });
        const card = point(2).getBoundingClientRect(), pill = point(2).querySelector('.in-pgm').getBoundingClientRect();
        assertTrue(pill.height <= 18.5 && pill.width <= 64, 'pastille compacte : ' + pill.width + '×' + pill.height);
        assertTrue(pill.top < card.top && pill.bottom > card.top, 'à cheval sur le bord haut : pastille ' + pill.top + '-' + pill.bottom + ', carte ' + card.top);
        assertTrue(pill.bottom - card.top <= 9, 'elle ne descend pas sur le contenu de la ligne (' + (pill.bottom - card.top) + ' px)');
        assertTrue(pill.right <= card.right - 40 && pill.right >= card.right - 80, 'à droite, avant la colonne des boutons : ' + (card.right - pill.right));
        assertEqual(getComputedStyle(point(2).querySelector('.in-pprog')).zIndex, '2');
        const add = point(3).querySelector('.in-pgadd');
        assertEqual(getComputedStyle(add).opacity, '0', 'invisible tant que la ligne n\'est pas survolée');
        click('menu', { v: 'prog:3' });
        assertEqual(getComputedStyle(q('.in-pt[data-pt="3"] .in-pgadd')).opacity, '1', 'visible menu ouvert');
        const menu = q('.in-pt[data-pt="3"] .in-menu').getBoundingClientRect(), list = q('.in-pts').getBoundingClientRect();
        assertTrue(menu.right <= list.right + 1, 'le menu reste dans la liste (aligné à droite) : ' + menu.right + ' / ' + list.right);
      });
    });
  });
})();
