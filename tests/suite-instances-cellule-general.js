/**
 * Non-regression suite : commentaire GÉNÉRAL de la cellule op (Antoine, 07/12/2026).
 * « Dans l'onglet cellule OPE, peux-tu rajouter en haut un espace commentaire non lié à un projet ? » Un seul champ pour toute la séance, en tête de l'étape « Cellule op », écrit dans
 * Suivi_Instance.Commentaire_cellule_op (une colonne de la séance : aucune table de plus). La page ne crée plus de colonne à l'ouverture (voir suite-instances-schema-gel.js) : tant que la
 * colonne n'existe pas, le champ laisse la place à une puce orange qui dit laquelle créer, et rien n'est écrit.
 */
(function () {
  'use strict';

  const D = window.InstancesData;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const genWrites = () => calls('UpdateRecord', 'Suivi_Instance').filter(c => 'Commentaire_cellule_op' in c.fields);
  const gen = () => q('textarea[data-chg="co-gen"]');
  const toCellule = () => fireMouse(q('[data-act="step"][data-v="cellule"]'), 'click');
  const withoutColumn = fn => async () => {
    const real = window.CoreGrist.knownColumns;
    window.CoreGrist.knownColumns = table => (table === 'Suivi_Instance' ? new Set(['id', 'Instance', 'Numero', 'date', 'Heure', 'Salle', 'Duree_min']) : real.call(window.CoreGrist, table));
    try { await fn(); } finally { window.CoreGrist.knownColumns = real; }
  };

  // Création automatique COUPÉE (interrupteur, voir suite-instances-schema-gel.js) : c'est le cas où la colonne manque vraiment (création refusée ou coupée) ; les autres suites la laissent allumée.
  const frozen = fn => async () => {
    const was = D.config.autoSchema; D.config.autoSchema = false;
    try { await fn(); } finally { D.config.autoSchema = was; }
  };
  const itF = (name, fn) => it(name, frozen(fn));

  describe('Cellule op — commentaire général de la séance (07/12/2026)', function () {
    itF('la colonne est une colonne de la séance (Suivi_Instance.Commentaire_cellule_op, texte, avec bulle d\'aide) : aucune table de plus', function () {
      const col = D.SEANCE_COLUMNS.find(c => c.id === 'Commentaire_cellule_op');
      assertTrue(!!col, 'colonne définie'); assertEqual(col.type, 'Text'); assertEqual(col.description, D.GENERAL_COMMENT_HELP);
      assertFalse(D.NEW_TABLES.some(t => /general|commentaire/i.test(t.id)), 'pas de nouvelle table');
    });

    itF('le modèle lit le commentaire de chaque séance ; vide par défaut', async function () {
      await setup({ rows: d => { d.Suivi_Instance.find(r => r.id === 2).Commentaire_cellule_op = 'Point calendrier à revoir avec la DRFIP.'; } });
      const m = window.InstancesPage._model ? window.InstancesPage._model() : null;
      if (m) {
        assertEqual(m.seancesById[2].commentaireCellule, 'Point calendrier à revoir avec la DRFIP.');
        assertEqual(m.seancesById[1].commentaireCellule, '');
      }
      toCellule();
      assertEqual(gen().value, 'Point calendrier à revoir avec la DRFIP.');
      assertTrue(gen().classList.contains('in-has'), 'teintée quand elle contient du texte');
    });

    itF('le champ est EN HAUT de l\'étape, avant le tableau des points, sur toute la largeur utile, avec un titre et une bulle d\'aide', async function () {
      await setup({});
      toCellule();
      const block = q('.in-cogen'), table = q('.in-cotbl');
      assertTrue(!!block && !!table, 'bloc et tableau présents');
      assertTrue(!!(block.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING), 'le commentaire général précède le tableau');
      assertEqual(block.querySelector('.in-cogenl b').textContent, 'Commentaire général');
      assertTrue(!!block.querySelector('.in-help-icon, .help-icon'), 'bulle d\'aide « ? »');
      assertEqual(q('.in-cogenl .help-icon').dataset.helpText, D.GENERAL_COMMENT_HELP, 'le texte d\'aide existe avant même que Grist décrive la colonne');
      assertEqual(qa('textarea[data-chg="co-gen"]').length, 1, 'un seul champ pour toute la séance');
      assertEqual(qa('textarea[data-chg="co-cmt"]').length, 3, 'les commentaires de chaque point restent à part');
    });

    itF('écrire : enregistré à la sortie du champ dans Suivi_Instance.Commentaire_cellule_op de LA séance affichée, « Enregistré à HH:MM » reste affiché, Entrée = retour à la ligne', async function () {
      await setup({});
      toCellule();
      const before = calls('AddRecord', 'Instance_Points').length;
      const ta = gen();
      setValue(ta, 'Revoir le calendrier\navec la DRFIP'); fire(ta, 'input');
      assertTrue(ta.classList.contains('in-has'), 'teintée dès la frappe');
      assertEqual(q('.in-cogsaved').textContent, '', 'rien d\'enregistré avant la sortie du champ');
      assertEqual(genWrites().length, 0);
      const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); ta.dispatchEvent(ev);
      assertFalse(ev.defaultPrevented, 'Entrée : retour à la ligne natif');
      fire(ta, 'change');
      await waitFor(() => genWrites().length === 1, 'commentaire écrit');
      assertEqual(genWrites()[0].id, 2, 'la séance affichée (CTO n°14)');
      assertEqual(genWrites()[0].fields.Commentaire_cellule_op, 'Revoir le calendrier\navec la DRFIP');
      assertEqual(calls('AddRecord', 'Instance_Points').length, before, 'aucun point ajouté');
      assertTrue(/^Enregistré à \d\d:\d\d$/.test(q('.in-cogsaved').textContent), 'horodatage : ' + q('.in-cogsaved').textContent);
      await new Promise(r => setTimeout(r, 300)); // le modèle se relit, la page se redessine
      assertTrue(/^Enregistré à \d\d:\d\d$/.test(q('.in-cogsaved').textContent), '« Enregistré » survit au rendu');
      assertEqual(gen().value, 'Revoir le calendrier\navec la DRFIP');
    });

    itF('le commentaire général ne touche ni le commentaire d\'un point ni le décompte de la barre ; effacer écrit une chaîne vide', async function () {
      await setup({ rows: d => { d.Instance_Points.find(p => p.id === 2).Notes_cellule_op = 'À relancer.'; } });
      toCellule();
      const total = q('.in-toolbar .in-total').textContent;
      setValue(gen(), 'Un mot sur toute la séance'); fire(gen(), 'change');
      await waitFor(() => genWrites().length === 1, 'écrit');
      await new Promise(r => setTimeout(r, 300));
      assertEqual(q('.in-toolbar .in-total').textContent, total, 'le décompte compte les commentaires de POINTS seulement');
      assertEqual(calls('UpdateRecord', 'Instance_Points').filter(c => 'Notes_cellule_op' in c.fields).length, 0, 'aucun commentaire de point réécrit');
      setValue(gen(), ''); fire(gen(), 'change');
      await waitFor(() => genWrites().length === 2 && genWrites()[1].fields.Commentaire_cellule_op === '', 'effacé');
    });

    itF('le champ existe aussi quand la séance n\'a aucun point (il ne dépend d\'aucun projet)', async function () {
      await setup({ rows: d => { d.Instance_Points = d.Instance_Points.filter(p => p.Seance !== 2); } });
      toCellule();
      assertTrue(!!gen(), 'champ présent');
      assertTrue(!!q('.in-empty'), 'et le message « Aucun point » aussi');
    });

    itF('chaque séance a son commentaire : changer de séance affiche le sien', async function () {
      await setup({ rows: d => { d.Suivi_Instance.find(r => r.id === 2).Commentaire_cellule_op = 'Séance 14'; d.Suivi_Instance.find(r => r.id === 1).Commentaire_cellule_op = 'Séance 13'; } });
      toCellule();
      assertEqual(gen().value, 'Séance 14');
      fireMouse(q('[data-act="menu"][data-v="seance"]'), 'click');
      const other = qa('[data-act="seance-pick"]').find(b => /n°13/.test(b.textContent));
      assertTrue(!!other, 'séance n°13 proposée');
      fireMouse(other, 'click');
      toCellule(); // changer de séance ramène à la vue d'ensemble
      assertEqual(gen().value, 'Séance 13', 'commentaire de la séance 13');
    });

    itF('colonne absente : puce orange « Colonne à créer » qui nomme la table, la colonne et le type ; aucun champ, aucune écriture', withoutColumn(async function () {
      await setup({});
      toCellule();
      assertFalse(!!gen(), 'pas de champ à remplir dans le vide');
      const miss = q('.in-cogmiss');
      assertTrue(!!miss, 'indication présente');
      assertEqual(miss.querySelector('.in-alert-pill').textContent.trim(), 'Colonne à créer');
      assertTrue(/Suivi_Instance/.test(miss.textContent) && /Commentaire_cellule_op/.test(miss.textContent) && /Texte/.test(miss.textContent), miss.textContent);
      assertEqual(genWrites().length, 0);
      window.__TEST_CALLS__.length = 0;
      toCellule();
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'AddColumn' || c.type === 'ModifyColumn').length, 0, 'la page ne crée pas la colonne');
    }));

    itF('colonne créée plus tard dans Grist : le champ apparaît au prochain affichage', async function () {
      await withoutColumn(async () => { await setup({}); toCellule(); assertFalse(!!gen()); })();
      await setup({});
      toCellule();
      assertTrue(!!gen(), 'colonne connue : le champ est là');
    });

    itF('mise en page : le champ s\'aligne sur les colonnes du tableau (il couvre « Notes de l\'ODJ » et « Commentaires de la cellule op »), sans déborder', async function () {
      const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
      const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
      const host = document.getElementById('app-dom'), before = host.getAttribute('style');
      host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px';
      const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden'); view.classList.remove('hidden');
      try {
        await setup({});
        toCellule();
        const wrap = q('.in-cowrap').getBoundingClientRect(), ta = gen().getBoundingClientRect(), head = qa('.in-coth')[1].getBoundingClientRect();
        assertTrue(Math.abs(ta.left - head.left) <= 6, 'champ aligné sur la colonne des notes de l\'ODJ (il couvre les deux dernières colonnes) : ' + Math.round(ta.left) + ' / ' + Math.round(head.left));
        assertTrue(ta.right <= wrap.right + 1 && ta.left >= wrap.left, 'dans la largeur de l\'étape');
        assertTrue(ta.height >= 32 && ta.height <= 60, 'une ligne de hauteur : ' + Math.round(ta.height));
        const label = q('.in-cogenl').getBoundingClientRect();
        assertTrue(label.right <= ta.left, 'le titre ne recouvre pas le champ');
      } finally {
        view.classList.toggle('hidden', wasHidden);
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        style.remove();
      }
    });
  });
}());
