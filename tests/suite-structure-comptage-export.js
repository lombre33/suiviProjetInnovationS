/**
 * Non-regression suite : jamais un dossier de l'export UB Invest absorbé en silence — 08/12/2026.
 *
 * Antoine (08/12, 09:05) : « sur UB Invest, dans un programme, j'ai 4 projets ; dans la vue qui compare Grist / UB Invest, j'en ai 3, et pas de message d'erreur ». Le projet manquant,
 * « formation des personnels à l'innovation . », est dans la colonne UB INVEST de la vue, pas côté Grist.
 *
 * Cause (script d'export lu : « un projet sans ligne de financement garde une ligne, colonnes financeur et OPE vides ») : une ligne SANS N° OPE était écartée sans un mot à la lecture de l'export
 * (`latestVersions`) ; son dossier n'existait donc pas dans la vue. D'autres chemins faisaient disparaître un dossier aussi sans le dire : le filtre Financeur du sous-header, un envoi mis de côté
 * (essai, refusé, annulé, incomplet), un projet retiré de la file de l'import, un nom d'export partagé par deux programmes (regroupé en un seul projet).
 *
 * Règle générale : CHAQUE dossier de l'export (chaque couple programme + projet) est affiché, ou listé « non affiché » avec SA raison et un bouton qui règle ; le nombre de projets d'un programme
 * est le même dans l'export et dans la vue (affichés + non affichés), pour chaque programme, sur tous les jeux ci-dessous.
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const S = () => window.StructureCompareLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const norm = value => String(value == null ? '' : value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // Le programme d'Antoine : quatre projets dans UB Invest, dont un sans aucune ligne de financement (N° OPE vide), au nom qui finit par « . » et qui est CONTENU dans le nom d'un autre.
  const ACC = 'Acculturation et formation des personnels';
  const P1 = 'Chargés de projets - formation des personnels à l\'innovation', P2 = 'formation des personnels à l\'innovation .', P3 = 'Innovation Managériale', P4 = 'Programmation 2024-2025 - formation innovation';
  const accRows = () => [
    K().exp(1, P1, 'OPE-ACC-1', 'InnovationS', { Programme: ACC }),
    K().exp(2, P2, '', '', { Programme: ACC, Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' }),
    K().exp(3, P3, 'OPE-ACC-2', 'InnovationS', { Programme: ACC }),
    K().exp(4, P4, 'OPE-ACC-3', 'InnovationS', { Programme: ACC })
  ];
  const accTables = () => ({
    Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }, { id: 4, Programme: ACC }],
    Projets: [
      K().proj(1, 'Chargés de projets', { Projet: P1, Programme: 4, Ligne_OPE: ['L', 1] }), K().proj(2, 'Innovation Managériale', { Programme: 4, Ligne_OPE: ['L', 2] }), K().proj(3, 'Programmation 2024-2025', { Projet: P4, Programme: 4, Ligne_OPE: ['L', 3] })
    ],
    Lignes_OPE: [K().lg(1, 'OPE-ACC-1'), K().lg(2, 'OPE-ACC-2'), K().lg(3, 'OPE-ACC-3')].map(line => Object.assign({ Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line)),
    Import_Financements: accRows(), Import_Lots: []
  });
  const inputOf = (rows, extra) => Object.assign({
    rows, lots: [], projets: accTables().Projets, lignes: accTables().Lignes_OPE, programmes: accTables().Programmes,
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 8)
  }, extra);

  // Les jeux du test général : chacun fait disparaître un dossier par un chemin différent.
  const JEUX = () => [
    { nom: 'projet sans aucun N° OPE (le cas d\'Antoine)', rows: accRows() },
    { nom: 'dossier IdEx seul sous le filtre InnovationS', rows: accRows().concat([K().exp(9, 'Projet IdEx seul', 'OPE-IDEX', 'IdEx', { Programme: ACC })]), fin: 'inn' },
    { nom: 'même dossier IdEx sous « Les deux »', rows: accRows().concat([K().exp(9, 'Projet IdEx seul', 'OPE-IDEX', 'IdEx', { Programme: ACC })]), fin: 'both' },
    { nom: 'envoi refusé (mis de côté)', rows: accRows().concat([K().exp(9, 'Projet d\'un envoi refusé', 'OPE-REFUSE', 'InnovationS', { Programme: ACC, Lot: '2026-12-01T09:00:00Z' })]), lots: [{ id: 1, Lot: '2026-12-01T09:00:00Z', Statut: 'Refuse' }] },
    { nom: 'envoi d\'essai', rows: accRows().concat([K().exp(9, 'Projet d\'un essai', 'OPE-ESSAI', 'InnovationS', { Programme: ACC, Lot: 'essai 1' })]) },
    { nom: 'projet retiré de la file d\'attente', rows: accRows().concat([K().exp(9, 'Projet retiré de la file', 'OPE-RETIRE', 'InnovationS', { Programme: ACC, Retire_de_la_file: '2026-12-02T10:00:00Z' })]) },
    { nom: 'même nom d\'export dans deux programmes', rows: accRows().concat([K().exp(9, P3, 'OPE-AUTRE', 'InnovationS', { Programme: 'Autre programme' })]) },
    { nom: 'plusieurs lignes sans N° OPE, de deux projets', rows: accRows().concat([K().exp(9, 'Projet sans financement A', '', '', { Programme: ACC, Montant_attribue: null, Financeur: '', Ligne_budgetaire: '' }), K().exp(10, 'Projet sans financement B', '', '', { Programme: 'Autre programme', Montant_attribue: null, Financeur: '', Ligne_budgetaire: '' })]) }
  ];

  describe('Contrôle de gestion — structure : jamais un dossier de l\'export absorbé en silence (même nombre de projets que dans UB Invest, pour chaque programme)', function () {
    const model = jeu => S().compute(inputOf(jeu.rows, { lots: jeu.lots || [], fin: jeu.fin || 'both' }));

    it('sur tous les jeux : pour CHAQUE programme, projets de l\'export = projets affichés + projets « non affichés », et aucun dossier sans raison connue', function () {
      JEUX().forEach(jeu => {
        const result = model(jeu);
        assertTrue(result.ready, jeu.nom + ' : comparaison calculée');
        const raw = new Map();
        // Le filtre Financeur vaut pour toute la page (Antoine, 10/12/2026) : un dossier d'un financeur décoché n'existe pas ici, ni parmi les affichés, ni parmi les non affichés, ni dans le total.
        const scope = window.DashboardLogic.financeurScope(jeu.fin === 'inn' || jeu.fin === 'idex' ? jeu.fin : 'both');
        const inScope = jeu.rows.filter(row => scope.counted({ bailleur: row.Financeur }));
        inScope.forEach(row => { const key = norm(row.Projet); if (!key) return; const prog = norm(row.Programme); if (!raw.has(prog)) raw.set(prog, new Set()); raw.get(prog).add(key); });
        raw.forEach((names, prog) => {
          const shown = result.programmes.filter(group => norm(group.name) === prog).reduce((sum, group) => sum + group.projects.length, 0);
          const excluded = result.excluded.filter(item => norm(item.programme) === prog).length;
          assertEqual(shown + excluded, names.size, `${jeu.nom} : programme « ${prog} », ${names.size} projets dans l'export, ${shown} affichés + ${excluded} non affichés`);
        });
        const pairs = new Set(inScope.filter(row => norm(row.Projet)).map(row => `${norm(row.Programme)}|${norm(row.Projet)}`));
        assertEqual(result.counts.projects.exportTotal, pairs.size, jeu.nom + ' : le total de l\'export est le même dans la vue');
        assertEqual(result.excluded.filter(item => item.why === 'financeur').length, 0, jeu.nom + ' : jamais un dossier « masqué par le filtre Financeur » dans les non affichés');
        assertEqual(result.excluded.filter(item => item.why === 'inconnu').length, 0, jeu.nom + ' : tout dossier non affiché a sa raison (' + JSON.stringify(result.excluded.filter(item => item.why === 'inconnu')) + ')');
        result.excluded.forEach(item => assertTrue(!!item.name && !!item.detail, jeu.nom + ' : « ' + item.name + ' » dit pourquoi'));
      });
    });

    it('le cas d\'Antoine : le projet sans N° OPE est dans la vue, sous son programme (4 projets), « Hors import » et jamais « prêt à écrire » ; rien n\'est non affiché', function () {
      const result = model(JEUX()[0]), group = result.programmes.find(item => item.name === ACC);
      assertEqual(group.projects.length, 4, 'les 4 projets d\'UB Invest');
      assertEqual(result.excluded.length, 0);
      const bare = group.projects.find(node => node.name === P2);
      assertTrue(!!bare && bare.bare, 'le dossier sans N° OPE est là et marqué');
      assertDeepEqual(bare.opes.map(ope => ope.state), ['sans-numero'], 'son seul financement dit « Sans N° OPE »');
      assertEqual(bare.imp.status, 'bare', 'il n\'est pas dans le tableau d\'import : jamais « prêt à écrire »');
      assertEqual(bare.status, 'missing', 'son nom est CONTENU dans celui du premier dossier (déjà pris) : il n\'est jamais rapproché de force de ce projet');
      assertEqual(bare.project, null);
      assertDeepEqual(bare.fixes.map(fix => [fix.gap, fix.tone, fix.acts.map(act => act.act).join('+')]), [['projet', 'choice', 'attach+create-project']], 'sa seule anomalie (absent du Dashboard) a des boutons qui agissent (« Rattacher à un projet de Grist… », « Créer le projet », fenêtre préremplie) : l\'import ne le traite pas, donc jamais « à la main »');
      assertTrue(group.projects.filter(node => node !== bare).every(node => !node.bare), 'les autres ne sont pas touchés');
      // Son nom (« … . ») est CONTENU dans celui d'un autre dossier : aucun regroupement.
      assertTrue(group.projects.some(node => node.name === P1) && group.projects.some(node => node.name === P2), 'les deux noms, côte à côte');
    });

    it('un dossier d\'un financeur décoché n\'apparaît nulle part (ni affiché, ni « non affiché », ni dans le total) ; « Les deux » le montre', function () {
      const hidden = model(JEUX()[1]);
      assertDeepEqual(hidden.excluded.map(item => [item.name, item.why]), [], 'aucun dossier « masqué par le filtre » : il n\'est pas listé');
      assertEqual(hidden.counts.projects.excluded, 0, 'le compteur ne le compte pas');
      assertEqual(hidden.counts.projects.exportTotal, 4, 'le total d\'UB Invest ne le compte pas non plus');
      assertEqual(hidden.programmes.find(item => item.name === ACC).projects.length, 4, 'les quatre autres restent');
      const both = model(JEUX()[2]);
      assertEqual(both.excluded.length, 0);
      assertEqual(both.counts.projects.exportTotal, 5);
      assertEqual(both.programmes.find(item => item.name === ACC).projects.length, 5, 'avec « Les deux » : cinq projets');
    });

    it('chaque raison a son mot : envoi refusé et essai = « lot », projet retiré = « retire », même nom dans deux programmes = « meme-nom »', function () {
      const why = jeu => model(jeu).excluded.map(item => `${item.name}:${item.why}`);
      assertDeepEqual(why(JEUX()[3]), ['Projet d\'un envoi refusé:lot']);
      assertDeepEqual(why(JEUX()[4]), ['Projet d\'un essai:lot']);
      assertDeepEqual(why(JEUX()[5]), ['Projet retiré de la file:retire']);
      assertDeepEqual(why(JEUX()[6]), [`${P3}:meme-nom`]);
      assertIncludes(model(JEUX()[3]).excluded[0].detail, 'envoi mis de côté');
    });

    it('l\'import ne change pas : les lignes sans N° OPE restent hors de ses lignes (comptées « ignorées »), et deux projets sans N° OPE ne « partagent » aucune OPE vide', function () {
      const IH = window.ImportHistoriqueLogic;
      const rows = accRows().concat([K().exp(9, 'Projet sans financement A', '', '', { Programme: ACC, Montant_attribue: null, Financeur: '', Ligne_budgetaire: '' }), K().exp(10, 'Projet sans financement B', '', '', { Programme: ACC, Montant_attribue: null, Financeur: '', Ligne_budgetaire: '' })]);
      const versions = IH.latestVersions(rows);
      assertEqual(versions.lines.length, 3, 'l\'import ne lit que les 3 lignes avec N° OPE');
      assertEqual(versions.ignored, 3, 'les trois lignes sans N° OPE sont comptées « ignorées »');
      assertDeepEqual(versions.bare.map(line => line.Projet).sort(), [P2, 'Projet sans financement A', 'Projet sans financement B'].sort(), 'et gardées à part pour le contrôle de gestion');
      const all = versions.lines.concat(versions.bare), grouped = IH.groupProjects(all, IH.checkLines(all));
      assertEqual(IH.checkLines(all).filter(issue => issue.check === 'ope-projets').length, 0, 'aucun avertissement « N° OPE partagé » pour des lignes sans N° OPE');
      assertTrue(grouped.entries.every(entry => entry.opes.every(ope => !ope.shared)), 'aucune OPE partagée');
      const bareEntry = grouped.entries.find(entry => entry.name === 'Projet sans financement A');
      assertDeepEqual([bareEntry.opes.length, bareEntry.opes[0].key, bareEntry.attribue], [1, '', 0], 'un dossier sans N° OPE : une « OPE » vide, aucun montant additionné des autres');
    });

    // Le comptage est vrai AUSSI sur le jeu commun d'Antoine (OPE partagée ×11, noms longs, acronymes coupés) : rien n'y disparaît.
    it('sur le jeu commun « Antoine 08/12 » : autant de projets dans la vue que de projets dans l\'export, pour chaque programme', function () {
      const tables = K().stressTables();
      const result = S().compute(inputOf(tables.Import_Financements, { projets: tables.Projets, lignes: tables.Lignes_OPE, programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }] }));
      const raw = new Map();
      tables.Import_Financements.forEach(row => { const key = norm(row.Projet); if (!raw.has(norm(row.Programme))) raw.set(norm(row.Programme), new Set()); raw.get(norm(row.Programme)).add(key); });
      raw.forEach((names, prog) => {
        const shown = result.programmes.filter(group => norm(group.name) === prog).reduce((sum, group) => sum + group.projects.length, 0);
        assertEqual(shown + result.excluded.filter(item => norm(item.programme) === prog).length, names.size, `programme « ${prog} »`);
      });
    });
  });

  describe('Page Contrôle de gestion — vue « Structure » : les dossiers non affichés sont dits, avec un bouton qui règle', function () {
    const { byId, norm: text } = { byId: id => K().byId(id), norm: value => K().norm(value) };
    const section = () => byId('cg-root').querySelector('#cg-h-hid');
    const groupRow = () => Array.from(byId('cg-stbl').querySelectorAll('tr.cg-prog')).find(row => /Acculturation/.test(row.textContent));

    it('le cas d\'Antoine, à l\'écran : « 4 projets » sur le programme, « 4 projets sur 4 » dans la légende, le projet sans N° OPE est une ligne cliquable dont le détail ne propose aucun bouton d\'import', async function () {
      await K().loadPage(accTables());
      K().toStructureOpen();
      assertIncludes(text(groupRow().textContent), '4 projets', 'le programme compte les 4 projets d\'UB Invest');
      assertIncludes(text(byId('cg-ssum').textContent), '4 projets sur 4');
      assertEqual(byId('cg-ssum').querySelector('.cg-hidtag'), null, 'aucun « non affiché » : rien ne manque');
      assertEqual(section(), null, 'pas de section « non affichés »');
      const names = Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).map(row => text(row.textContent));
      assertTrue(names.some(label => label.indexOf('formation des personnels à l\'innovation .') >= 0), 'la ligne du projet sans N° OPE : ' + names.join(' | ').slice(0, 300));
      const row = byId('cg-stbl').querySelector('tr.cg-main[data-cg-srow="formation des personnels a l innovation"]');
      assertTrue(!!row, 'ligne trouvée par sa clé');
      K().click(row.querySelector('.cg-chev') || row);
      const detail = byId('cg-stbl').querySelector('tr.cg-sw[data-cg-sd="formation des personnels a l innovation"]');
      assertTrue(!!detail, 'le détail s\'ouvre');
      assertIncludes(text(detail.textContent), 'Hors import');
      assertIncludes(text(detail.textContent), 'aucun N° OPE');
      assertEqual(detail.querySelectorAll('[data-cg-simport], [data-cg-write]').length, 0, 'ni « Ouvrir dans l\'import » ni « Écrire » : l\'import n\'écrit jamais ce dossier');
      assertEqual(detail.querySelectorAll('[data-cg-sembed]').length, 1, 'mais sa ligne d\'import peut être prêtée ici (« Modifier la ligne ici ») pour choisir le projet de Grist : le choix s\'écrit tout de suite');
      assertIncludes(text(detail.textContent), 'Projet absent de Grist', 'son nom ressemble à celui du premier projet, déjà pris : jamais rapproché de force');
      assertIncludes(text(detail.textContent), 'Créer dans Grist', 'ce qu\'il y a à faire est un bouton');
      assertFalse(/À la main|Choix à faire/.test(text(detail.textContent)), 'jamais « à la main » (Antoine, 08/12/2026) : un bouton agit');
      const create = Array.from(detail.querySelectorAll('[data-cg-fix]')).find(button => /Créer dans Grist/.test(button.textContent));
      assertTrue(!!create, 'le bouton « Créer dans Grist : … » est là : ' + text(detail.textContent).slice(0, 300));
      K().unloadPage();
    });

    // Règle générale (Antoine, 10/12/2026 : « si le financeur n'est pas coché, alors ses dossiers n'apparaissent pas du tout sur la page ») : sous un filtre Financeur, aucune ligne du financeur décoché, nulle part
    // sur le contrôle de gestion (Montants et Structure, section « non affichés » comprise), et aucun compteur « non affiché » pour eux. Le financeur coché les remontre.
    it('sous filtre Financeur, aucune ligne d\'un financeur décoché nulle part sur la page (Montants, Structure, « non affichés », compteurs) ; « Les deux » les remontre', async function () {
      const IDEX = ['Projet IdEx seul', 'OPE-IDEX', 'Projet IdEx Grist', 'OPE-IDEX-G'], INN = ['Chargés de projets', 'OPE-ACC-1'];
      const make = () => {
        const tables = accTables();
        tables.Import_Financements = accRows().concat([K().exp(9, 'Projet IdEx seul', 'OPE-IDEX', 'IdEx', { Programme: ACC }), K().exp(10, 'Projet IdEx Grist', 'OPE-IDEX-G', 'IdEx', { Programme: ACC })]);
        tables.Projets = tables.Projets.concat([K().proj(8, 'Projet IdEx Grist', { Programme: 4, Ligne_OPE: ['L', 8] })]);
        tables.Lignes_OPE = tables.Lignes_OPE.concat([Object.assign(K().lg(8, 'OPE-IDEX-G', { Bailleur: ['L', 2] }), { Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 })]);
        return tables;
      };
      const seen = names => { const text = K().norm(byId('cg-root').textContent); return names.filter(name => text.includes(K().norm(name))); };
      const noTrace = () => { const text = K().norm(byId('cg-root').textContent); return !/non affich|masqué par le filtre|masquée/.test(text); };
      const views = async fin => {
        await K().loadPage(make(), { fin });
        const montants = byId('cg-root') ? K().norm(byId('cg-root').textContent) : '';
        const m = { names: seen(IDEX.concat(INN)), trace: noTrace(), text: montants };
        K().toStructureOpen();
        Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main[data-cg-srow]')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') K().click(row); }); // chaque projet déplié : ses N° OPE aussi sont à l'écran
        const s = { names: seen(IDEX.concat(INN)), trace: !/non affich|masqué par le filtre/.test(K().norm(byId('cg-root').textContent)), hidden: !!section(), tag: !!byId('cg-ssum').querySelector('.cg-hidtag'), sum: K().norm(byId('cg-ssum').textContent) };
        K().unloadPage();
        return { m, s };
      };
      const inn = await views('inn');
      assertDeepEqual(inn.m.names.filter(name => IDEX.includes(name)), [], 'Montants sous InnovationS : aucune ligne IdEx : ' + inn.m.names.join(' | '));
      assertDeepEqual(inn.s.names.filter(name => IDEX.includes(name)), [], 'Structure sous InnovationS : aucune ligne IdEx : ' + inn.s.names.join(' | '));
      assertFalse(inn.s.hidden, 'aucune section « non affichés » pour un financeur décoché');
      assertFalse(inn.s.tag, 'aucun compteur « non affiché » pour lui');
      assertTrue(inn.s.trace, 'aucune mention « masqué par le filtre Financeur » : ' + inn.s.sum);
      assertTrue(inn.s.names.includes('Chargés de projets') || inn.s.names.includes('OPE-ACC-1'), 'les dossiers du financeur coché sont là (le test ne passe pas à vide)');
      const idex = await views('idex');
      assertDeepEqual(idex.m.names.filter(name => INN.includes(name)), [], 'Montants sous IdEx : aucune ligne InnovationS : ' + idex.m.names.join(' | '));
      assertDeepEqual(idex.s.names.filter(name => INN.includes(name)), [], 'Structure sous IdEx : aucune ligne InnovationS : ' + idex.s.names.join(' | '));
      assertFalse(idex.s.hidden, 'aucune section « non affichés » pour InnovationS décoché');
      assertTrue(idex.s.names.some(name => IDEX.includes(name)), 'les dossiers IdEx sont là');
      const both = await views('both');
      assertTrue(IDEX.every(name => both.s.names.includes(name)) && INN.every(name => both.s.names.includes(name)), 'avec « Les deux » : tout est là : ' + both.s.names.join(' | '));
    });

    // Relecture indépendante du 08/12 : « 38 dossiers · 32 retrouvés · 1 à confirmer · 1 non affiché » donnait 34, et « 42 lignes · 30 + 8 » donnait 38 : un bilan dont les parties ne font pas le total se lit comme un oubli.
    // Règle générale : dans le panneau « Anomalies », les nombres qui détaillent un total (après les deux-points) le somment, pour chaque jeu d'essai.
    const SETS = () => [
      ['programme d\'Antoine (un dossier sans N° OPE)', accTables],
      ['un dossier IdEx masqué par le filtre', () => Object.assign(accTables(), { Import_Financements: accRows().concat([K().exp(9, 'Projet IdEx seul', 'OPE-IDEX', 'IdEx', { Programme: ACC })]) })],
      ['jeu commun (OPE partagée, noms longs, candidats)', K().stressTables],
      ['jeu par défaut de la suite (absents, à confirmer, financements manquants)', () => undefined]
    ];
    SETS().forEach(([name, make]) => it(`le bilan du panneau Anomalies se recoupe — ${name}`, async function () {
      await K().loadPage(make());
      K().toStructureOpen();
      K().click(byId('cg-abtn'));
      const legends = Array.from(byId('cg-apop').querySelectorAll('.cg-legend')).filter(el => /:/.test(el.textContent) && /dossiers dans UB Invest|lignes d'UB Invest/.test(el.textContent));
      assertEqual(legends.length, 2, 'les deux bilans (dossiers, lignes) sont là');
      legends.forEach(legend => {
        const numbers = Array.from(legend.querySelector('span').querySelectorAll('b')).map(b => Number(b.textContent.replace(/\D+/g, ''))); // la 1re phrase du bilan ; la 2e (prêts à écrire / à jour) est un autre découpage
        const total = numbers[0], parts = numbers.slice(1).reduce((sum, n) => sum + n, 0);
        assertEqual(parts, total, `les parties (${numbers.slice(1).join(' + ')}) font le total ${total} : ${text(legend.querySelector('span').textContent)}`);
      });
      K().unloadPage();
    }));

    it('un dossier d\'un envoi mis de côté : listé « non affiché » avec « envoi mis de côté » et un bouton qui ouvre l\'import', async function () {
      const tables = accTables();
      tables.Import_Financements = accRows().concat([K().exp(9, 'Projet d\'un envoi refusé', 'OPE-REFUSE', 'InnovationS', { Programme: ACC, Lot: '2026-12-01T09:00:00Z' })]);
      tables.Import_Lots = [{ id: 1, Lot: '2026-12-01T09:00:00Z', Statut: 'Refuse' }];
      await K().loadPage(tables);
      K().toStructureOpen();
      assertIncludes(text(groupRow().textContent), '1 non affiché');
      const block = section().closest('section');
      assertIncludes(text(block.textContent), 'Projet d\'un envoi refusé');
      assertIncludes(text(block.textContent).toLowerCase(), 'envoi mis de côté');
      const original = window.DashboardPage.openImportOn;
      const opened = [];
      window.DashboardPage.openImportOn = keys => { opened.push(keys); return Promise.resolve(); };
      try {
        K().click(block.querySelector('[data-cg-hidimp]'));
      } finally { window.DashboardPage.openImportOn = original; }
      assertEqual(opened.length, 1, 'le bouton ouvre l\'import (où les envois se rétablissent)');
      K().unloadPage();
    });
  });
})();
