/**
 * Non-regression suite : relecture après l'écriture de l'import financier + bilan de l'écriture — 30/11/2026.
 *
 * Antoine : « une fois cliqué sur "écrire 186 projets" et 23 à régler, ça a chargé [...] des projets à régler semblent avoir apparu mais je n'ai pas de bilan [...] étrange
 * que 25 bugs soient apparus d'un coup, non ? » (58 « à régler » après la relecture). Trois causes, reproduites ici :
 *  - un projet dont toutes les OPE sont partagées (OPE RH) n'était retrouvé, à la relecture, que par son nom : « à confirmer » alors qu'il venait d'être écrit
 *    (nom exact + OPE déjà rattachées = « sûr ») ;
 *  - le choix « ligne fille » (qui crée un projet, comme « nouveau projet ») était gardé après l'écriture : le projet était recréé à la relecture, ses N° OPE déjà pris ;
 *  - quand plus aucun choix ne restait en mémoire, la relecture reprenait l'ancien brouillon (Grist / navigateur) et ressuscitait les « nouveau projet » écrits.
 * Le bilan d'écriture dit, une fois Grist relu : les projets écrits et leur état, les montants retrouvés dans Lignes_OPE, les nouveaux « à régler » et leur cause ;
 * il survit à un rechargement de la page.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 10, 30);
  const LOT = '2026-11-30T09:00:00Z';
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  let nextId = 1;
  const exportLine = (project, ope, extra) => Object.assign({
    id: nextId++, Lot: LOT, Programme: 'FARE', Projet: project, Financeur: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31),
    Montant_attribue: 1000, Consomme_CP: 300, Structure: 'LAB1'
  }, extra || {});

  // ---- Règles pures -------------------------------------------------------------------------------------------------
  function entriesOf(rows) { const lines = L().latestVersions(rows).lines; return L().groupProjects(lines, L().checkLines(lines)).entries; }
  const contextOf = (projets, lignes) => L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
  const matchOf = (rows, projets, lignes) => { const ctx = contextOf(projets, lignes); return L().matchEntry(entriesOf(rows)[0], ctx); };
  const rh = id => ({ id, N_OPE: 'RH-1', installe_chez: 1, Type_ligne_OPE: 'RH' });

  describe('Import — relecture : un projet à OPE partagées seulement est retrouvé par son nom ET ses OPE', function () {
    it('nom exact + toutes ses OPE déjà dans ce projet : « sûr » (avant, « à confirmer » par le seul nom)', function () {
      nextId = 1;
      const rows = [exportLine('Projet RH seul', 'RH-1')];
      const match = matchOf(rows, [{ id: 10, Acronyme: 'PRS', Projet: 'Projet RH seul', Programme: 1, Ligne_OPE: ['L', 1] }], [rh(1)]);
      assertEqual(match.status, 'sure'); assertEqual(match.projectId, 10);
      assertIncludes(match.reason, 'Même nom et N° OPE RH-1');
    });

    it('même nom mais la ligne partagée n\'est pas dans ce projet : toujours « à confirmer » (rien n\'est deviné)', function () {
      nextId = 1;
      const rows = [exportLine('Projet RH seul', 'RH-1')];
      const match = matchOf(rows, [{ id: 10, Acronyme: 'PRS', Projet: 'Projet RH seul', Programme: 1, Ligne_OPE: ['L'] }], [rh(1)]);
      assertEqual(match.status, 'maybe');
    });

    it('une OPE de l\'export n\'est pas encore dans le projet (ligne à rattacher) : le nom seul ne suffit toujours pas', function () {
      nextId = 1;
      const rows = [exportLine('Projet RH seul', 'RH-1'), exportLine('Projet RH seul', 'OPE-NEUVE')];
      const match = matchOf(rows, [{ id: 10, Acronyme: 'PRS', Projet: 'Projet RH seul', Programme: 1, Ligne_OPE: ['L', 1] }], [rh(1)]);
      assertEqual(match.status, 'maybe');
    });

    it('deux projets de Grist au même nom portent la ligne partagée : pas de « sûr » deviné entre eux', function () {
      nextId = 1;
      const rows = [exportLine('Projet RH seul', 'RH-1')];
      const match = matchOf(rows, [{ id: 10, Acronyme: 'A', Projet: 'Projet RH seul', Programme: 1, Ligne_OPE: ['L', 1] }, { id: 11, Acronyme: 'B', Projet: 'Projet RH seul', Programme: 1, Ligne_OPE: ['L', 1] }], [rh(1)]);
      assertTrue(match.status !== 'sure', 'ambigu : ' + match.status);
    });
  });

  describe('Import — bilan d\'écriture : ce qui est dit après la relecture', function () {
    // Un projet à écrire, puis le tableau « relu » construit sur trois Grist différents.
    const journal = () => { nextId = 1; return [exportLine('Projet bilan', 'OPE-B1', { Consomme_AE: 400, Disponible_CP: 700 }), exportLine('Autre bilan', 'OPE-B2')]; };
    const tableOf = (rows, projets, lignes) => {
      const ctx = contextOf(projets, lignes), entries = entriesOf(rows);
      return L().buildTable({ entries, matches: new Map(entries.map(entry => [entry.key, L().matchEntry(entry, ctx)])), decisions: new Map(), edits: new Map(), ctx, now: NOW });
    };
    const done = { lot: 'LOT-1', error: null, ajouts: { Projets: [1, 2], Lignes_OPE: [1, 2] }, modifs: { Projets: [], Lignes_OPE: [] } };
    const grist = {
      projets: [{ id: 1, Acronyme: 'PB', Projet: 'Projet bilan', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' },
        { id: 2, Acronyme: 'AB', Projet: 'Autre bilan', Programme: 1, Ligne_OPE: ['L', 2], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }],
      lignes: [{ id: 1, N_OPE: 'OPE-B1', installe_chez: 1, Montant_attribue: 1000, totalCPConsomme: 300, Consomme_AE: 400, Disponible_CP: 700, Date_ouverture_OPE: UTC(2024, 1, 1), Date_fin_OPE: UTC(2027, 12, 31), Date_maj_conso: Math.floor(Date.UTC(2026, 10, 30) / 1000) },
        { id: 2, N_OPE: 'OPE-B2', installe_chez: 1, Montant_attribue: 1000, totalCPConsomme: 300, Date_ouverture_OPE: UTC(2024, 1, 1), Date_fin_OPE: UTC(2027, 12, 31) }]
    };

    it('tout est revenu : chaque projet écrit est « déjà à jour », ses montants sont retrouvés dans Lignes_OPE, aucun problème', function () {
      const rows = journal();
      const before = tableOf(rows, [], []);
      const bilan = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: tableOf(rows, grist.projets, grist.lignes), result: done });
      assertEqual(bilan.written, 2); assertEqual(bilan.clean, 2); assertEqual(bilan.problems.length, 0);
      assertEqual(bilan.montants.ecrits, 2); assertEqual(bilan.montants.verifies, 2); assertEqual(bilan.montants.absents, 0);
      assertEqual(bilan.made.projetsCrees, 2); assertEqual(bilan.made.opesCreees, 2);
      const first = bilan.items.find(item => item.name === 'Projet bilan');
      assertEqual(first.projet, 'créé'); assertEqual(first.opesCreees, 1);
      assertTrue(first.montants[0].valeurs.some(([label, value]) => label === 'Montant attribué' && value === 1000), 'les montants écrits sont listés par N° OPE : ' + JSON.stringify(first.montants));
      assertTrue(first.montants[0].valeurs.some(([label]) => label === 'Total CP consommé'));
    });

    it('un projet écrit qui ne revient pas « déjà à jour » est signalé avec sa cause ; un projet devenu « à régler » sans avoir été écrit aussi', function () {
      const rows = journal();
      const before = tableOf(rows, [], []);
      // « Projet bilan » n'est pas du tout retrouvé dans Grist ; « Autre bilan » est retrouvé, mais une autre ligne porte déjà sa ligne OPE : il devient à régler.
      const stale = tableOf(rows, [{ id: 2, Acronyme: 'AB', Projet: 'Autre bilan', Programme: 1, Ligne_OPE: ['L', 2] }, { id: 3, Acronyme: 'AB2', Projet: 'Autre bilan', Programme: 1, Ligne_OPE: ['L', 2] }], grist.lignes);
      const bilan = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: stale, result: done });
      assertTrue(bilan.clean < 2, 'au moins un projet n\'est pas revenu propre');
      const names = bilan.problems.map(p => p.name);
      assertTrue(names.includes('Projet bilan') && names.includes('Autre bilan'), 'les deux sont signalés : ' + names.join(', '));
      bilan.problems.forEach(p => { assertTrue(!!p.cause, 'une cause est dite pour ' + p.name); });
      assertTrue(bilan.problems.find(p => p.name === 'Projet bilan').cause.includes('pas retrouvé dans Grist'), 'cause : ' + bilan.problems.find(p => p.name === 'Projet bilan').cause);
      assertEqual(bilan.problems.every(p => p.kind === 'ecrit'), true);
      assertEqual(bilan.left, stale.todo);
    });

    it('un projet qui n\'était pas à régler avant l\'écriture et l\'est après, sans avoir été écrit : « devenu à régler », avec sa cause', function () {
      nextId = 1;
      // « Voisin » est prêt avant (une ligne OPE neuve) ; « Écrit » est écrit. Après la relecture, la ligne de « Voisin » est prise par deux projets : conflit.
      const rows = [exportLine('Écrit', 'OPE-E1'), exportLine('Voisin', 'OPE-V1')];
      const before = tableOf(rows, [], []);
      before.rows.find(row => row.entry.name === 'Voisin').state = 'skip'; // mis de côté : pas dans le plan
      before.plan = L().planFromTable(before, before.ctx);
      const after = tableOf(rows, [{ id: 1, Acronyme: 'E', Projet: 'Écrit', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' },
        { id: 2, Acronyme: 'V1', Projet: 'Autre', Programme: 1, Ligne_OPE: ['L', 2] }, { id: 3, Acronyme: 'V2', Projet: 'Autre 2', Programme: 1, Ligne_OPE: ['L', 2] }],
      [{ id: 1, N_OPE: 'OPE-E1', installe_chez: 1, Montant_attribue: 1000, totalCPConsomme: 300 }, { id: 2, N_OPE: 'OPE-V1', installe_chez: 1 }]);
      const bilan = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: after, result: { lot: 'LOT-2', error: null, ajouts: { Projets: [1], Lignes_OPE: [1] }, modifs: { Projets: [], Lignes_OPE: [] } } });
      assertEqual(bilan.written, 1);
      const fresh = bilan.problems.filter(p => p.kind === 'nouveau');
      assertEqual(fresh.length, 1); assertEqual(fresh[0].name, 'Voisin');
      assertIncludes(fresh[0].cause, 'plusieurs projets');
    });

    it('des montants absents de Lignes_OPE après l\'écriture sont comptés et nommés', function () {
      const rows = journal();
      const before = tableOf(rows, [], []);
      const bilan = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: tableOf(rows, grist.projets, grist.lignes.map(l => ({ id: l.id, N_OPE: l.N_OPE, installe_chez: l.installe_chez }))), result: done });
      assertEqual(bilan.montants.ecrits, 2); assertEqual(bilan.montants.absents, 2); assertEqual(bilan.montants.verifies, 0);
      assertEqual(bilan.clean, 0);
      assertTrue(bilan.problems.some(p => p.cause.includes('montants de OPE-B1 absents de Lignes_OPE')) && bilan.problems.some(p => p.cause.includes('montants de OPE-B2 absents de Lignes_OPE')), 'chaque projet dit quel N° OPE n\'a pas ses montants : ' + bilan.problems.map(p => p.cause).join(' | '));
    });

    it('une écriture interrompue garde son erreur dans le bilan ; sans écriture, aucun projet n\'est compté écrit', function () {
      const rows = journal();
      const before = tableOf(rows, [], []);
      const stopped = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: before, result: Object.assign({}, done, { error: new Error('Grist a refusé') }) });
      assertEqual(stopped.error, 'Grist a refusé');
      const none = L().buildBilan({ plan: before.plan, tableBefore: before, tableAfter: before, result: null, error: 'Écriture impossible : droits' });
      assertEqual(none.written, 0); assertEqual(none.made, null); assertIncludes(none.error, 'droits');
    });
  });

  // ---- Page : écrire, puis relire --------------------------------------------------------------------------------
  describe('Import — écrire puis relire : tout ce qui vient d\'être écrit revient « déjà à jour »', function () {
    const grist = name => CoreGrist.getTable(name);
    const BASE_PROJETS = [{ id: 10, Acronyme: 'MERE', Projet: 'Projet mère', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }];
    async function setup(rows, projets) {
      window.__mockSetTable('Import_Financements', columnar(rows));
      window.__mockSetTable('Projets', columnar(projets || BASE_PROJETS));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OLD-1', installe_chez: 1 }, { id: 2, N_OPE: 'RH-1', installe_chez: 1, Type_ligne_OPE: 'RH' }]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      window.__mockSetTable('Import_Lots', columnar([]));
      P().resetState();
      await P().open();
    }
    async function writeAll() {
      click(byId('ih-write-open'));
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => P().state.bilan, 'le bilan de l\'écriture');
    }
    const bilanText = () => (document.querySelector('.ih-banner') || { textContent: '' }).textContent;

    it('un lot varié (OPE propres, OPE partagée RH avec ou sans OPE propre, N° décision partagé, cinq OPE) : tout revient « déjà à jour », aucun nouvel « à régler »', async function () {
      nextId = 1;
      const rows = [
        exportLine('P1 simple', 'O-1'),
        exportLine('P2 deux opes', 'O-2'), exportLine('P2 deux opes', 'O-3'),
        exportLine('P3 partage A', 'O-4'), exportLine('P3 partage A', 'RH-1'),
        exportLine('P4 partage B', 'O-5'), exportLine('P4 partage B', 'RH-1'),
        exportLine('P5 seulement RH', 'RH-1'),
        exportLine('P6 decision', 'O-6', { N_decision: 'DEC-AAAAA-1' }), exportLine('P7 decision bis', 'O-7', { N_decision: 'DEC-AAAAA-1' }),
        exportLine('P9 cinq opes', 'O-9'), exportLine('P9 cinq opes', 'O-10'), exportLine('P9 cinq opes', 'O-11'), exportLine('P9 cinq opes', 'O-12'), exportLine('P9 cinq opes', 'O-13')
      ];
      await setup(rows);
      const count = P().state.table.projects;
      assertEqual(count, 8); assertEqual(P().state.table.todo, 0, 'rien à régler avant : ' + JSON.stringify(P().state.table.rows.filter(r => r.anomalies).map(r => r.entry.name)));
      await writeAll();
      const t = P().state.table;
      assertEqual(t.todo, 0, 'aucun « à régler » après la relecture : ' + t.rows.filter(r => r.anomalies).map(r => r.entry.name + ' => ' + L().rowCause(r)).join(' | '));
      assertEqual(t.okSame, count, 'les 8 projets écrits reviennent « déjà à jour »');
      assertEqual(t.plan.actionCount, 0, 'plus rien à écrire');
      const b = P().state.bilan;
      assertEqual(b.written, count); assertEqual(b.clean, count); assertEqual(b.problems.length, 0);
      assertEqual(b.montants.ecrits, 13, 'treize N° OPE (la ligne partagée RH-1 une seule fois) ont reçu leurs montants'); assertEqual(b.montants.absents, 0);
      assertIncludes(bilanText(), 'Écrit'); assertIncludes(bilanText(), 'les 8 projets écrits sont bien « déjà à jour »');
      assertIncludes(bilanText(), 'Montants : 13 N° OPE retrouvés dans Lignes_OPE');
      assertIncludes(bilanText(), 'Plus aucun projet à régler sur 8');
      assertTrue(bilanText().includes('détail'), 'le détail se déplie');
      // Les montants sont bien dans Lignes_OPE : une ligne par N° OPE, avec ses colonnes.
      const lignes = await grist('Lignes_OPE');
      const o1 = lignes.find(l => l.N_OPE === 'O-1');
      assertEqual(o1.Montant_attribue, 1000); assertEqual(o1.totalCPConsomme, 300);
    });

    // Aller-retour GÉNÉRAL (07/12/2026, passe de tests « exhaustive » demandée par Antoine) : des lots tirés au hasard (graine fixée, donc rejouables) — nombre de projets,
    // d'OPE par projet, OPE RH partagée, N° de décision partagé, montants, noms accentués — doivent tous revenir « déjà à jour » après « Écrire », sans doublon dans
    // Projets ni dans Lignes_OPE, avec les montants de l'export, et une seconde lecture ne doit plus rien proposer d'écrire.
    const prng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const WORDS = ['Alpha', 'Bêta', 'Gamma', 'Delta', 'Éole', 'Zéphyr', 'Océan', 'Ångström', 'Nova', 'Orphée', 'Sérénité', 'Hélios', 'Quartz', 'Ibis'];
    const THEMES = ['santé', 'matériaux', 'données', 'climat', 'énergie — stockage', "l'eau", 'sols & forêts', 'robotique'];
    function randomLot(seed) {
      const rnd = prng(seed), pick = list => list[Math.floor(rnd() * list.length)], between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
      nextId = 1;
      const rows = [], names = new Set();
      const count = between(2, 8);
      for (let p = 1; p <= count; p++) {
        let name; do { name = `${pick(WORDS)} ${pick(THEMES)}`; } while (names.has(name)); names.add(name);
        const kind = rnd();
        const opes = kind < 0.12 ? [] : Array.from({ length: between(1, 5) }, (_, j) => `O-${seed}-${p}-${j + 1}`);
        if (kind < 0.12 || rnd() < 0.3) opes.push('RH-1');
        const decision = rnd() < 0.25 ? `DEC-S${seed}-${between(1, 2)}` : null;
        opes.forEach(ope => {
          const attribue = between(0, 500) * 1000, consomme = Math.min(attribue, between(0, 400) * 1000);
          rows.push(exportLine(name, ope, Object.assign({ Montant_attribue: attribue, Consomme_CP: consomme }, decision ? { N_decision: decision } : {})));
        });
      }
      return rows;
    }
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].forEach(seed => {
      it(`lot tiré au hasard (graine ${seed}) : tout revient « déjà à jour », rien en double dans Projets ni Lignes_OPE, montants de l'export retrouvés, relecture sans rien à écrire`, async function () {
        const rows = randomLot(seed);
        const names = Array.from(new Set(rows.map(r => r.Projet)));
        const lot = `graine ${seed} : ${names.length} projets, ${rows.length} lignes`;
        await setup(rows);
        assertEqual(P().state.table.projects, names.length, `${lot} : un projet par nom d'export`);
        assertEqual(P().state.table.todo, 0, `${lot} : rien à régler avant l'écriture : ` + P().state.table.rows.filter(r => r.anomalies).map(r => r.entry.name + ' => ' + L().rowCause(r)).join(' | '));
        const before = await grist('Projets');
        await writeAll();
        const t = P().state.table;
        assertEqual(t.todo, 0, `${lot} : aucun « à régler » après la relecture : ` + t.rows.filter(r => r.anomalies).map(r => r.entry.name + ' => ' + L().rowCause(r)).join(' | '));
        assertEqual(t.okSame, names.length, `${lot} : tous les projets écrits reviennent « déjà à jour »`);
        assertEqual(t.plan.actionCount, 0, `${lot} : plus rien à écrire`);
        assertEqual(P().state.bilan.problems.length, 0, `${lot} : le bilan ne signale aucun problème`);
        const projets = await grist('Projets');
        assertEqual(projets.length, before.length + names.length, `${lot} : un projet créé par nom, pas un de plus`);
        names.forEach(name => assertEqual(projets.filter(p => p.Projet === name).length, 1, `${lot} : « ${name} » une seule fois`));
        const lignes = await grist('Lignes_OPE');
        const opes = Array.from(new Set(rows.map(r => r.N_OPE)));
        opes.forEach(ope => assertEqual(lignes.filter(l => l.N_OPE === ope).length, 1, `${lot} : N° OPE « ${ope} » sur une seule ligne de Lignes_OPE`));
        rows.filter(r => r.N_OPE !== 'RH-1' && !rows.some(o => o !== r && o.N_OPE === r.N_OPE)).forEach(r => {
          const ligne = lignes.find(l => l.N_OPE === r.N_OPE);
          assertEqual(ligne.Montant_attribue, r.Montant_attribue, `${lot} : montant attribué de ${r.N_OPE}`);
          assertEqual(ligne.totalCPConsomme, r.Consomme_CP, `${lot} : consommé de ${r.N_OPE}`);
        });
        // Seconde lecture : un rechargement complet ne ressuscite rien et ne crée rien.
        P().resetState(); await P().open();
        assertEqual(P().state.table.plan.actionCount, 0, `${lot} : relecture à froid, plus rien à écrire`);
        assertEqual((await grist('Projets')).length, projets.length, `${lot} : la relecture n'ajoute aucun projet`);
      });
    });

    it('« ligne fille » : le projet est écrit une seule fois ; le choix est oublié, la relecture ne le recrée pas', async function () {
      nextId = 1;
      await setup([exportLine('Projet fille', 'O-F1')]);
      P().state.decisions.set(P().state.entries[0].key, { mode: 'child', parentId: 10 });
      await P().load();
      assertEqual(P().state.table.todo, 0); assertEqual(P().state.table.okAdd, 1, 'le projet fille est à créer');
      await writeAll();
      const projets = await grist('Projets');
      assertEqual(projets.filter(p => p.Projet === 'Projet fille').length, 1, 'un seul projet fille');
      assertEqual(projets.find(p => p.Projet === 'Projet fille').Projet_Parent_le_cas_echeant_, 10, 'relié à sa mère');
      assertEqual(P().state.decisions.size, 0, 'le choix « ligne fille » est oublié');
      assertEqual(P().state.table.todo, 0, 'rien à régler : ' + P().state.table.rows.map(r => L().rowCause(r)).join(' | '));
      assertEqual(P().state.table.okSame, 1);
    });

    it('« nouveau projet » sur un même nom : une fois écrit, la relecture ne reprend pas l\'ancien brouillon (plus aucun choix en mémoire)', async function () {
      nextId = 1;
      await setup([exportLine('Projet mère', 'O-X1')]);   // même nom que le projet de Grist : « à confirmer »
      assertEqual(P().state.table.todo, 1);
      P().state.decisions.set(P().state.entries[0].key, { mode: 'new', projectId: null });
      await P().load();
      assertEqual(P().state.table.todo, 0); assertEqual(P().state.table.okAdd, 1);
      await P().flushDraft();
      assertTrue(!!localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:importBrouillon')), 'le brouillon (avec le choix) est bien gardé avant l\'écriture');
      await writeAll();
      assertEqual((await grist('Projets')).filter(p => p.Projet === 'Projet mère').length, 2, 'créé une fois');
      assertEqual(P().state.decisions.size, 0, 'le choix « nouveau » écrit n\'est pas ressuscité par le brouillon');
      assertEqual(P().state.table.todo, 0, 'rien à régler : ' + P().state.table.rows.map(r => L().rowCause(r)).join(' | '));
      assertEqual(P().state.table.okSame, 1);
      const saved = JSON.parse(localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:importBrouillon')) || 'null');
      assertTrue(!saved || !saved.json, 'le brouillon gardé dans le navigateur est vidé');
    });

    it('le bilan est une bulle « Dernière écriture » ouverte depuis la barre de filtres : rien dans la page ne pousse le tableau vers le bas ; elle s\'ouvre après l\'écriture, se ferme d\'un clic ailleurs ou d\'Échap et se rouvre par la puce', async function () {
      nextId = 1;
      await setup([exportLine('P1 simple', 'O-1')]);
      await writeAll();
      const pill = document.querySelector('.ih-last');
      assertTrue(!!pill && pill.closest('.ih-bar') !== null, 'la puce est dans la barre de filtres existante (pas une ligne de plus)');
      assertEqual(document.querySelectorAll('.ih-banner').length, 1, 'un seul élément « bandeau » : la bulle');
      const pop = document.querySelector('.ih-banner.ih-pop');
      assertTrue(!!pop && pop.id === 'ih-bilan-pop', 'la bulle est ouverte d\'elle-même après l\'écriture');
      assertFalse(!!document.querySelector('.ih-root > .ih-banner:not(.ih-pop)'), 'aucun bandeau dans le flux de la page');
      assertEqual(pill.getAttribute('aria-expanded'), 'true');
      // Échap la ferme, la puce la rouvre.
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertFalse(!!document.querySelector('#ih-bilan-pop'), 'Échap ferme la bulle'); assertEqual(document.querySelector('.ih-last').getAttribute('aria-expanded'), 'false');
      click(document.querySelector('.ih-last'));
      assertTrue(!!document.querySelector('#ih-bilan-pop'), 'la puce rouvre la bulle');
      // Un clic ailleurs la ferme ; un clic dedans non.
      click(document.querySelector('#ih-bilan-pop .ih-pop-head'));
      assertTrue(!!document.querySelector('#ih-bilan-pop'), 'un clic dans la bulle ne la ferme pas');
      click(document.querySelector('.ih-bar'));
      assertFalse(!!document.querySelector('#ih-bilan-pop'), 'un clic ailleurs ferme la bulle');
      assertTrue(!!document.querySelector('.ih-last'), 'le bilan reste atteignable par la puce');
    });

    it('la bulle est rangée : en-tête court, compteurs, une vérification par ligne ; le détail par projet est replié et la bulle ne dit pas « où sont les montants » en un paragraphe mais dans une bulle d\'aide « ? »', async function () {
      nextId = 1;
      await setup([exportLine('P1 simple', 'O-1')]);
      await writeAll();
      const pop = document.querySelector('#ih-bilan-pop');
      assertEqual(pop.querySelector('h3').textContent, 'Dernière écriture'); assertIncludes(pop.querySelector('.ih-pop-badge').textContent, 'Écrit');
      const tiles = Array.from(pop.querySelectorAll('.ih-kpi')).map(el => el.textContent.trim().replace(/\s+/g, ' '));
      assertDeepEqual(tiles, ['1 projet créé', '0 projet complété', '1 ligne OPE créée', '0 ligne OPE complétée'], 'quatre compteurs, les autres seulement quand ils servent');
      assertTrue(pop.querySelectorAll('.ih-pop-checks li').length >= 3, 'une ligne par vérification');
      assertIncludes(pop.querySelector('.ih-pop-checks').textContent, 'Plus aucun projet à régler sur 1');
      assertFalse(!!pop.querySelector('.ih-bilan-detail'), 'le détail par projet est replié');
      assertFalse(pop.textContent.includes('Où sont les montants ?'), 'plus de paragraphe d\'explication permanent');
      const help = pop.querySelector('.ih-q');
      assertTrue(!!help, 'bulle d\'aide « ? » sur la ligne des montants'); assertIncludes(help.getAttribute('title'), 'Lignes_OPE'); assertIncludes(help.getAttribute('title'), 'Montant attribué');
      click(pop.querySelector('[data-ih-bilan-detail]'));
      const detail = document.querySelector('#ih-bilan-pop .ih-bilan-detail');
      assertIncludes(detail.textContent, 'P1 simple'); assertIncludes(detail.textContent, 'Montant attribué');
    });

    it('le bilan survit à un rechargement de la page (puce dans la barre, bulle fermée) et se masque d\'un clic ; une nouvelle écriture le remplace', async function () {
      nextId = 1;
      await setup([exportLine('P1 simple', 'O-1')]);
      await writeAll();
      const first = P().state.bilan;
      assertEqual(first.written, 1);
      // Rechargement de la page : plus rien en mémoire, le tableau relu, mais le bilan du navigateur est là.
      const stored = localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:importBilan'));
      assertTrue(!!stored, 'le bilan est gardé dans le navigateur');
      P().state.result = null; P().state.bilan = null; P().state.bilanPop = false;
      await P().load();
      assertTrue(!!P().state.bilan, 'retrouvé à la réouverture');
      assertTrue(!!document.querySelector('.ih-bar .ih-last'), 'la puce « Dernière écriture » est dans la barre');
      assertFalse(!!document.querySelector('.ih-bilan'), 'bulle fermée après un rechargement : rien ne s\'affiche de plus');
      click(document.querySelector('.ih-last'));
      const banner = document.querySelector('.ih-bilan');
      assertTrue(!!banner, 'la bulle « Dernière écriture » s\'ouvre d\'un clic');
      assertIncludes(banner.textContent, 'Dernière écriture'); assertIncludes(banner.textContent, '1 projet créé'); assertIncludes(banner.textContent, 'le projet écrit est bien « déjà à jour »');
      click(banner.querySelector('[data-ih-bilan-detail]'));
      assertIncludes(document.querySelector('.ih-bilan-detail').textContent, 'P1 simple');
      click(document.querySelector('[data-ih-bilan-close]'));
      assertFalse(!!document.querySelector('.ih-bilan'), 'fermée'); assertTrue(!!localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:importBilan')), 'fermer la bulle garde le bilan');
      click(document.querySelector('.ih-last')); click(document.querySelector('[data-ih-bilan-clear]'));
      assertFalse(!!document.querySelector('.ih-last'), 'masqué : plus de puce');
      assertEqual(localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:importBilan')), null, 'effacé du navigateur');
    });
  });
})();
