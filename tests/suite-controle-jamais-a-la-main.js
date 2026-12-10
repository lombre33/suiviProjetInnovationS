/**
 * Non-regression suite : « À la main » n'existe plus dans le Contrôle de gestion — 08/12/2026.
 *
 * Antoine (08/12, 14:12, capture) : « tu as encore laissé passer une impasse… c'est si dur à identifier partout, le code dit « à la main », et de le corriger ? ». Un correctif sans bouton qui agit
 * (« À la main », « Choix à faire » sans rien à cliquer) laisse la personne devant une consigne : c'est une impasse, même quand le widget ne peut vraiment pas écrire (colonne en formule, dossier
 * sans N° OPE…) : le bouton OUVRE alors ce qu'il faut pour régler (la fiche du projet, la ligne OPE, le dossier dans l'import, la création du projet préremplie).
 *
 * Règles générales (jeux de situations, pas seulement le cas signalé) :
 *   1. aucun correctif n'a le ton « manual », aucun compteur « à la main » ;
 *   2. tout correctif est « auto » (l'import le règle à « Écrire »), déjà posé (« done »), ou porte au moins un bouton ;
 *   3. aucun texte visible du contrôle de gestion ne dit « à la main » / « manuellement » (le code des deux fichiers est balayé, commentaires exclus) ;
 *   4. « Créer dans Grist : X » d'un dossier sans N° OPE écrit le projet tout de suite (titre complet, acronyme par défaut, programme), SANS fenêtre (10/12/2026, Antoine : « pas besoin de passer par la modale »).
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const S = () => window.StructureCompareLogic;
  const norm = value => K().norm(value);

  const input = extra => Object.assign({
    rows: K().ROWS(), lots: [], projets: K().PROJETS(), lignes: K().LIGNES(), programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }],
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 8)
  }, extra);
  const fromTables = (tables, extra) => input(Object.assign({ rows: tables.Import_Financements, projets: tables.Projets, lignes: tables.Lignes_OPE }, tables.Programmes ? { programmes: tables.Programmes } : {}, extra));

  // Un dossier d'UB Invest sans aucun N° OPE (le cas d'Antoine : « Formation des personnels… »), jamais rapproché de force avec un autre.
  const BARE_NAME = 'Un dossier sans financement ni N° OPE';
  const bareRows = () => K().ROWS().concat([K().exp(90, BARE_NAME, '', '', { Programme: 'FARE', Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' })]);

  // Les situations : chacune fait naître d'autres correctifs (programme en formule, colonne de Projets en formule, dossier sans N° OPE, jeu de stress de la veille…).
  const SCENARIOS = () => [
    { nom: 'jeu de base', model: () => S().compute(input()) },
    { nom: 'dossier sans N° OPE', model: () => S().compute(input({ rows: bareRows() })) },
    { nom: 'colonne Programme de Programmes en formule', model: () => S().compute(input({ isFormula: (table, column) => table === 'Programmes' && column === 'Programme' })) },
    { nom: 'colonne Ligne_OPE_2 de Projets en formule', model: () => S().compute(input({ isFormula: (table, column) => table === 'Projets' && column === 'Ligne_OPE_2' })) },
    { nom: 'toutes les colonnes de Projets en formule', model: () => S().compute(input({ rows: bareRows(), isFormula: table => table === 'Projets' || table === 'Programmes' })) },
    { nom: 'jeu de stress (OPE partagée ×11, noms longs, acronymes coupés)', model: () => S().compute(fromTables(K().stressTables())) }
  ];
  const allNodes = model => model.programmes.flatMap(group => group.projects);

  describe('Contrôle de gestion — jamais « à la main » : chaque correctif a un bouton qui agit', function () {
    it('général : dans chaque situation, aucun correctif « manual » et tout correctif est automatique, déjà posé ou porte un bouton', function () {
      let seen = 0;
      SCENARIOS().forEach(scenario => {
        const model = scenario.model();
        assertTrue(model.ready, `${scenario.nom} : la comparaison est prête`);
        allNodes(model).forEach(node => node.fixes.forEach(fix => {
          seen += 1;
          assertTrue(fix.tone !== 'manual', `${scenario.nom} / ${node.name} / ${fix.gap} : ton « manual » (« ${fix.label} »)`);
          assertTrue(fix.tone === 'auto' || fix.tone === 'done' || fix.acts.length > 0, `${scenario.nom} / ${node.name} / ${fix.gap} : « ${fix.label} » n'a aucun bouton`);
          fix.acts.forEach(act => assertTrue(!!act.label && !!(act.change || act.local || act.immediate), `${scenario.nom} / ${node.name} : un bouton porte son libellé et son geste`));
        }));
        assertEqual(Object.keys(model.counts.fixes).join(','), 'auto,choice,done', `${scenario.nom} : plus de compteur « à la main »`);
      });
      assertTrue(seen >= 40, `${seen} correctifs examinés : les situations ne produisent plus rien ?`);
    });

    it('le détecteur : un correctif sans bouton est signalé, un correctif automatique ou posé ne l\'est pas', function () {
      const impasse = fix => fix.tone !== 'manual' && !(fix.tone === 'auto' || fix.tone === 'done' || fix.acts.length > 0);
      assertTrue(impasse({ tone: 'choice', acts: [] }), 'un choix sans bouton est une impasse');
      assertFalse(impasse({ tone: 'auto', acts: [] }));
      assertFalse(impasse({ tone: 'done', acts: [] }));
      assertFalse(impasse({ tone: 'choice', acts: [{ label: 'Ouvrir la fiche' }] }));
    });

    it('chaque situation a son bouton : dossier sans N° OPE → « Créer dans Grist » écrit tout de suite ; colonne en formule (le widget ne PEUT pas écrire) → la raison est dite et la fiche du projet s\'ouvre', function () {
      const kinds = fix => fix.acts.map(act => act.act);
      const bare = allNodes(S().compute(input({ rows: bareRows() }))).find(node => node.name === BARE_NAME);
      assertTrue(!!bare && bare.bare, 'le dossier sans N° OPE est dans la comparaison');
      const create = bare.fixes.find(fix => fix.gap === 'projet');
      assertTrue(kinds(create).includes('create-project'), 'un dossier sans projet de Grist : « Créer le projet » : ' + kinds(create).join(','));
      const act = create.acts.find(item => item.act === 'create-project');
      assertEqual(act.prefill.titre, BARE_NAME, 'le titre complet de l\'export');
      assertTrue(!!act.prefill.acronyme, 'l\'acronyme par défaut');
      assertEqual(act.prefill.programmeId, 1, 'le programme FARE de Grist');
      const blocked = allNodes(S().compute(input({ isFormula: (table, column) => table === 'Projets' && column === 'Ligne_OPE_2' })));
      const beta = blocked.find(node => node.name === 'Projet Beta');
      const extra = beta.fixes.find(fix => fix.gap === 'extra');
      assertEqual(kinds(extra)[0], 'open-project', 'OPE en trop sur une colonne en formule : la fiche du projet s\'ouvre');
      assertTrue(extra.cannotWrite.length > 20, 'et la raison est dite : ' + extra.cannotWrite);
      const noBailleur = allNodes(S().compute(input())).find(node => node.name === 'Projet Beta').fixes.find(fix => fix.gap === 'financeur');
      assertTrue(noBailleur.acts.length > 0, 'bailleur en trop : un bouton');
    });

    // Le code des deux fichiers du contrôle de gestion : aucun texte visible ne dit « à la main » (les commentaires qui racontent l'historique sont exclus).
    const withoutComments = text => text.split('\n').map(line => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return '';
      return line.replace(/\s\/\/\s.*$/, '');
    }).join('\n');
    it('général : aucun texte visible de la page Contrôle de gestion et de sa logique ne dit « à la main » ou « manuellement » ; le ton « manual » n\'existe plus', async function () {
      const files = ['js/pages/page-controle-gestion.js', 'js/pages/structure-compare-logic.js'];
      for (const file of files) {
        const code = withoutComments(await (await fetch('../' + file, { cache: 'no-store' })).text());
        assertTrue(code.length > 20000, `${file} : lu (${code.length} caractères)`);
        const found = code.match(/[^\n]*(à la main|manuellement)[^\n]*/gi) || [];
        assertDeepEqual(found.map(line => line.trim().slice(0, 140)), [], `${file} : texte « à la main »`);
        assertTrue(!/tone\s*===?\s*'manual'|'manual'\s*:|add\([^)]*'manual'/.test(code), `${file} : le ton « manual » est de retour`);
      }
    });

    // Le parcours (tests/run-parcours.js) applique la même règle à l'écran réel : on vérifie ici que SA règle `impasse` voit un correctif « À la main » et un correctif sans bouton, et laisse passer le reste.
    it('la règle `impasse` du parcours signale « À la main » et un correctif sans bouton, jamais un correctif automatique ou avec bouton', async function () {
      if (!window.__auditDom) await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'parcours/audit-dom.js'; script.onload = resolve; script.onerror = () => reject(new Error('audit-dom.js introuvable')); document.head.appendChild(script); });
      const host = document.createElement('div');
      const gap = (tone, word, inner) => `<div class="cg-gap"><div class="cg-gf"><span class="cg-fx is-${tone}">${word}</span>${inner}</div></div>`;
      host.innerHTML = gap('manual', 'À la main', '<span class="cg-flabel">Créer le projet dans Grist</span>') + gap('choice', 'Choix à faire', '<span class="cg-flabel">Retirer IdEx</span>')
        + gap('auto', 'Automatique', '<span class="cg-flabel is-auto">Relier OPE-X au projet</span>') + gap('choice', 'Choix à faire', '<button type="button" class="cg-act">Créer dans Grist : Projet X</button>');
      document.body.appendChild(host);
      try {
        const found = window.__auditDom().filter(item => item.kind === 'impasse').map(item => item.detail);
        assertEqual(found.length, 2, 'deux impasses attendues (« À la main », choix sans bouton) : ' + found.join(' | '));
        assertTrue(/un correctif a toujours un bouton/.test(found[0]) && /sans aucun bouton/.test(found[1]), found.join(' | '));
      } finally { host.remove(); }
    });

    it('à l\'écran : « Créer dans Grist » d\'un dossier sans N° OPE écrit le projet TOUT DE SUITE (titre complet, acronyme, programme), sans ouvrir la fenêtre de création, et le dit', async function () {
      const tables = K().stressTables();
      tables.Import_Financements = tables.Import_Financements.concat([K().exp(91, BARE_NAME, '', '', { Programme: 'FARE', Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' })]);
      K().unloadPage();
      await K().loadPage(tables, { schema: true });
      K().toStructureOpen();
      const row = Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).find(item => norm(item.textContent).indexOf(norm(BARE_NAME)) >= 0);
      assertTrue(!!row, 'la ligne du dossier sans N° OPE est affichée');
      K().click(row.querySelector('.cg-chev') || row);
      const detail = K().byId('cg-stbl').querySelector('tr.cg-sw[data-cg-sd="' + row.getAttribute('data-cg-srow') + '"]');
      assertTrue(!!detail, 'son détail s\'ouvre');
      assertTrue(!/à la main/i.test(norm(detail.textContent)), 'jamais « à la main » : ' + norm(detail.textContent).slice(0, 300));
      const button = Array.from(detail.querySelectorAll('[data-cg-fix]')).find(item => /Créer dans Grist/.test(item.textContent));
      assertTrue(!!button, 'le bouton « Créer dans Grist : … » : ' + norm(detail.textContent).slice(0, 300));
      const from = window.__TEST_CALLS__.length;
      K().click(button);
      await waitFor(() => window.__TEST_CALLS__.slice(from).some(call => call.type === 'AddRecord' && call.table === 'Projets'), 'le projet s\'écrit dans Grist', 8000);
      const added = window.__TEST_CALLS__.slice(from).find(call => call.type === 'AddRecord' && call.table === 'Projets');
      assertEqual(added.fields.Projet, BARE_NAME, 'titre complet repris de l\'export');
      assertEqual(added.fields.Acronyme, window.ImportHistoriqueLogic.defaultAcronyme(BARE_NAME), 'acronyme par défaut, jamais coupé');
      assertEqual(added.fields.Programme, 1, 'le programme FARE de Grist');
      const modal = document.getElementById('cp-project-modal');
      assertTrue(!modal || modal.classList.contains('cp-hidden'), 'aucune fenêtre de création ne s\'ouvre');
      await waitFor(() => /✓/.test(norm(detail.parentNode.textContent)) || /Créé ✓/.test(norm(button.textContent)), 'un message visible le dit', 6000);
      K().unloadPage();
    });
  });
})();
