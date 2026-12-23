/**
 * Non-regression suite : page « Contrôle de gestion » (04/12/2026, refaite le 08/12/2026).
 *
 * Antoine (08/12/2026) : « repartir des anomalies que l'on veut soulever, on en fait une structure, et après on avance sur l'UI » : six anomalies (budget du projet ≠ UB Invest, attribué non installé,
 * projet sans OPE, OPE sans projet, AE > attribué, CP > AE), puis le 10/12 une septième, « OPE sans engagement (AE = 0) » = les maillons cassés de la chaîne « fiche projet → déclaré UB Invest → installé sur l'OPE → engagé → payé » ; un bouton « Anomalies » dans la barre
 * remplace les grosses cartes ; un tableau en chaîne par programme. Le financeur (InnovationS par défaut, Idex, ou les deux) est la bascule du Dashboard. Règles pures : js/pages/control-gestion-logic.js ;
 * page : js/pages/page-controle-gestion.js ; panneau : js/pages/anomalies-panel.js.
 * Le positionné n'est pas exporté : le script d'export écrit disponible = positionné − consommé du DERNIER exercice (le positionné d'un exercice reprend le report du précédent : jamais de cumul, 10/12/2026), donc consommé + disponible le retrouve ; c'est « l'installé sur l'OPE ». Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const PROGRAMMES = [{ id: 1, Programme: 'P1' }];
  const proj = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const SEEN = Date.UTC(2026, 11, 4) / 1000;
  const ope = (id, code, extra) => Object.assign({ id, N_OPE: code, Date_maj_conso: SEEN, Consomme_AE: 0, totalCPConsomme: 0, Disponible_AE: 0, Disponible_CP: 0, Montant_attribue: 0 }, extra);

  // A : tout concorde ; B : projets 450 000 ≠ OPE 420 000 (cas 1) ; C : années 150 000 ≠ total 200 000 (3) ; D : positionné 67 392 ≠ attribué 80 000 (6) ; E : ligne OPE sans projet (2) ;
  // F : attribué 0 avec du consommé, projets 93 600 (1 et 4) ; G : payé 42 900 > engagé 31 200 (5) ; ZETA : projet avec un montant et sans ligne OPE (2).
  const LIGNES = () => [
    ope(1, 'OPE-A', { Montant_attribue: 300000, Attribue_2024: 150000, Attribue_2025: 150000, Consomme_AE: 210000, totalCPConsomme: 180000, Disponible_AE: 90000, Disponible_CP: 120000 }),
    ope(2, 'OPE-B', { Montant_attribue: 420000, Attribue_2023: 140000, Attribue_2024: 140000, Attribue_2025: 140000, Consomme_AE: 300000, totalCPConsomme: 250000, Disponible_AE: 120000, Disponible_CP: 170000 }),
    ope(3, 'OPE-C', { Montant_attribue: 200000, Attribue_2023: 50000, Attribue_2024: 50000, Attribue_2025: 50000, Consomme_AE: 120000, totalCPConsomme: 100000, Disponible_AE: 80000, Disponible_CP: 100000 }),
    ope(4, 'OPE-D', { Montant_attribue: 80000, Attribue_2024: 80000, Consomme_AE: 80000, totalCPConsomme: 80000, Disponible_AE: 6400, Disponible_CP: 6400 }),
    ope(5, 'OPE-E', { Montant_attribue: 150000, Attribue_2025: 150000, Consomme_AE: 60000, totalCPConsomme: 40000, Disponible_AE: 90000, Disponible_CP: 110000 }),
    ope(6, 'OPE-F', { Montant_attribue: 0, Consomme_AE: 35000, totalCPConsomme: 20000 }),
    ope(7, 'OPE-G', { Montant_attribue: 90000, Attribue_2025: 45000, Attribue_2026: 45000, Consomme_AE: 40000, totalCPConsomme: 55000, Disponible_AE: 50000, Disponible_CP: 35000 })
  ];
  const PROJETS = () => [
    proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2024_M10_Fonctionnement: 150000, c2025_M30_Personnel: 150000 }),
    proj(2, 'BETA', { Ligne_OPE: ['L', 2], c2023_M10_Fonctionnement: 150000, c2024_M10_Fonctionnement: 150000, c2025_M10_Fonctionnement: 150000 }),
    proj(3, 'GAMMA', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 200000 }),
    proj(4, 'DELTA', { Ligne_OPE: ['L', 4], c2024_M10_Fonctionnement: 80000 }),
    proj(6, 'ZETA', { Ligne_OPE: ['L', 6], c2026_M10_Fonctionnement: 120000 }),
    proj(7, 'ETA', { Ligne_OPE: ['L', 7], c2025_M10_Fonctionnement: 45000, c2026_M10_Fonctionnement: 45000 }),
    proj(8, 'SANSLIGNE', { c2026_M10_Fonctionnement: 60000 })
  ];
  // Le « Montant total » (colonne `Installe`) que le dernier envoi d'UB Invest porte pour chaque OPE : ici écrit À LA MAIN par le jeu d'essai (engagé + disponible d'une OPE cohérente), car le widget ne le calcule jamais
  // (R5, Antoine 10/12/2026). Une OPE sans consommé ni disponible n'a rien reçu : « pas reçu ».
  const installeFixture = ligne => (ligne.Disponible_AE !== undefined && ligne.Disponible_AE !== null && (ligne.Consomme_AE > 0 || ligne.totalCPConsomme > 0 || ligne.Disponible_AE > 0 || ligne.Disponible_CP > 0) ? ligne.Consomme_AE + ligne.Disponible_AE : null);
  const exportLinesOf = lignes => lignes.map(ligne => ({ N_OPE: ligne.N_OPE, Installe: installeFixture(ligne) }));
  const run = (extra) => {
    const input = Object.assign({ projets: PROJETS(), lignes: LIGNES(), depenses: [], grands: [], financeurs: null, noOpe: [], bailleur: {} }, extra);
    const installes = input.installes !== undefined ? input.installes : L().installeSplit(exportLinesOf(input.lignes));
    const dataset = L().buildDataset({ projets: input.projets, programmes: PROGRAMMES, lignes: input.lignes, depenses: input.depenses, grandsProgrammes: input.grands, financeurs: input.financeurs });
    return G().compute({ dataset, lignes: input.lignes, grands: input.grands, depenses: input.depenses, financeurs: input.financeurs, installes, noOpe: input.noOpe, bailleur: input.bailleur });
  };
  // Le dernier envoi du jeu : une ligne par OPE, avec ses montants par année (le Contrôle lit le déclaré UB Invest dans l'ENVOI, audit C1 du 17/12/2026 : le jeu de départ est cohérent, la ligne OPE de Grist est à jour).
  const yearsOfLigne = ligne => { const out = {}; window.CoreYears.attribue().forEach(year => { const value = ligne[`Attribue_${year}`]; if (value !== undefined && value !== null) out[`Attribue_${year}`] = value; }); return out; };
  const exportRowsOf = lignes => lignes.map((ligne, index) => Object.assign({ id: index + 1, Lot: 'LOT-2026-12-09T10-00-00', Programme: 'P1', Projet: ligne.N_OPE, N_OPE: ligne.N_OPE, Financeur: ligne.Bailleur ? 'Idex' : 'InnovationS', Montant_attribue: ligne.Montant_attribue, Installe: installeFixture(ligne) }, yearsOfLigne(ligne)));
  const installesOf = rows => L().installeSplit(rows.map(([code, value]) => ({ N_OPE: code, Installe: value })));
  const unitOf = (result, code) => result.units.find(unit => unit.codes.includes(code));
  const casesOf = (result, code) => unitOf(result, code).cases.slice().sort();

  describe('Contrôle de gestion — les dix anomalies, par N° OPE', function () {
    it('chaque anomalie se déclenche sur la bonne OPE et seulement sur elle (ligne sans projet et projet sans ligne comprises)', function () {
      const result = run();
      assertEqual(result.available, true);
      assertDeepEqual(casesOf(result, 'OPE-A'), [], 'tout concorde : aucune anomalie');
      assertDeepEqual(casesOf(result, 'OPE-B'), ['budget'], 'fiche projet 450 000 ≠ UB Invest 420 000');
      assertDeepEqual(casesOf(result, 'OPE-C'), [], 'années 150 000 ≠ total 200 000 : mis de côté par Antoine, plus une anomalie');
      assertDeepEqual(casesOf(result, 'OPE-D'), ['install'], 'installé 67 392 ≠ déclaré 80 000');
      assertDeepEqual(casesOf(result, 'OPE-E'), ['sans-projet'], 'ligne OPE sans projet');
      assertDeepEqual(casesOf(result, 'OPE-F'), ['ae', 'budget'], 'déclaré 0 avec de l\'engagé (AE > attribué) ; fiche projet 120 000 ≠ 0');
      assertDeepEqual(casesOf(result, 'OPE-G'), ['cp'], 'payé 55 000 > engagé 40 000');
      const noLine = result.units.find(unit => unit.noLine);
      assertTrue(!!noLine, 'le projet sans ligne OPE a sa ligne');
      assertDeepEqual(noLine.cases, ['sans-ope']);
      assertEqual(noLine.attO, null, 'pas de montant UB Invest à comparer');
      assertEqual(noLine.attP, 60000);
      assertDeepEqual(result.counts, { budget: 2, ligne: 0, absente: 0, install: 1, 'sans-ope': 1, 'sans-projet': 1, ae: 1, cp: 1, ae0: 0, 'sans-parent': 0 });
    });

    it('la liste est celle d\'Antoine, dans ses mots : dix anomalies en trois familles (la huitième, « Sans projet parent » (prolongation, réattribution), du 14/12 ; la neuvième, « Ligne OPE pas à jour », du 17/12 : audit C1 ; la dixième, « OPE absente du dernier envoi », du 23/12 : orange, jamais une disparition silencieuse), aucun des mots qu\'il ne comprenait pas', function () {
      assertDeepEqual(G().CASES.map(def => def.label), ['Budget du projet ≠ UB Invest', 'Ligne OPE pas à jour', 'OPE absente du dernier envoi', 'Attribué non installé', 'Projet sans OPE', 'OPE sans projet', 'AE > attribué', 'CP > AE', 'OPE sans engagement (AE = 0)', 'Sans projet parent']);
      assertDeepEqual(G().FAMILIES.map(family => family.key), ['budget', 'conso', 'structure']);
      G().CASES.forEach(def => {
        assertTrue(G().FAMILIES.some(family => family.key === def.family), def.key + ' a une famille');
        assertTrue(!!def.glyph && !!def.help, def.key + ' a son signe et son aide');
        assertTrue(!/Positionné|Hors suivi|Projets ≠ OPE|dépasse l'attribué/i.test(def.label), def.label);
      });
      assertDeepEqual(G().ASIDE.map(item => item.key), ['annees', 'detail'], 'les deux écarts mis de côté restent calculés');
    });

    it('les lignes sans projet ou sans OPE (un maillon manque) passent avant les autres, les OPE sans écart en dernier', function () {
      const result = run();
      const first = result.units.slice(0, 2).map(unit => unit.codes[0] || unit.projects[0].acronyme).sort();
      assertDeepEqual(first, ['OPE-E', 'SANSLIGNE']);
      assertEqual(result.units[result.units.length - 1].codes[0], 'OPE-C', 'sans anomalie, par N° OPE : OPE-A puis OPE-C');
    });

    // Recette métier R5 (fil expert, 14/12/2026) : un regroupement se compare « comme pour comme ». Les OPE dont l'installé n'est pas lu (ou diverge) ne font jamais un écart : leur déclaré n'est pas dans la base
    // de comparaison (`instBase`), elles se comptent à part (`instUnread`, `attUnread`). Général : toute combinaison lu / non lu / divergent, par programme et au total, partage le déclaré en deux parts qui se recoupent.
    it('un total partage le déclaré en deux : OPE où l\'installé est lu (instBase) et OPE non lues ou divergentes (attUnread), quelle que soit la raison du « pas reçu »', function () {
      const lignes = LIGNES().concat([ope(8, 'OPE-N', { Montant_attribue: 50000, Disponible_AE: null, Disponible_CP: null })]);
      const projets = PROJETS().concat([proj(9, 'NOUVEAU', { Ligne_OPE: ['L', 8], c2026_M10_Fonctionnement: 50000 })]);
      const variantes = {
        'un envoi complet sauf une OPE sans installé': L().installeSplit(exportLinesOf(lignes)),
        'une OPE divergente (deux « Montants totaux » différents)': L().installeSplit(exportLinesOf(lignes).concat([{ N_OPE: 'OPE-B', Installe: 1 }])),
        'aucun installé lu (script plus ancien)': L().installeSplit(lignes.map(ligne => ({ N_OPE: ligne.N_OPE }))),
        'aucun envoi': new Map()
      };
      Object.keys(variantes).forEach(label => {
        const result = run({ projets, lignes, installes: variantes[label] });
        const groups = G().groupByProgramme(result.units);
        const parts = [{ t: result.totals, units: result.units }].concat(groups.map(group => ({ t: group.totals, units: group.units })));
        parts.forEach(({ t, units }) => {
          assertTrue(Math.abs(t.instBase + t.attUnread - t.attO) < 0.5, `${label} : déclaré ${t.attO} = lu ${t.instBase} + non lu ${t.attUnread}`);
          assertEqual(t.instN + t.instUnread, units.filter(unit => unit.attO > 0).length, `${label} : chaque OPE déclarée est lue ou non lue, jamais les deux`);
        });
        assertTrue(result.units.filter(unit => unit.attO > 0).length >= 6, 'garde-fou : des OPE déclarées dans le jeu');
      });
      const one = run({ projets, lignes }).totals;
      assertEqual(one.instUnread, 1, 'OPE-N : sa ligne est déclarée (50 000) et l\'envoi ne donne pas son installé'); assertEqual(one.attUnread, 50000);
      assertEqual(run({ projets, lignes, installes: variantes['une OPE divergente (deux « Montants totaux » différents)'] }).totals.instUnread, 2, 'OPE-N non lue + OPE-B divergente : aucune valeur choisie, toutes deux dites à part');
      const none = run({ projets, lignes, installes: variantes['aucun installé lu (script plus ancien)'] }).totals;
      assertEqual(none.instN, 0); assertEqual(none.inst, 0); assertEqual(none.instBase, 0);
      assertEqual(none.attUnread, none.attO, 'rien n\'est lu : tout le déclaré est « pas reçu », aucun écart');
    });

    // Recette métier R5 (fil expert, 14/12/2026) : engagé et payé d'une OPE dont RIEN n'a été reçu se lisent « pas reçu », jamais 0. Garde-fou ajouté en le codant : un montant reçu n'est jamais caché (la colonne
    // « Installe » est AUSSI vide quand les exercices divergent, alors que le consommé est bien arrivé), et un installé lu (même 0) a ses lignes reçues : son 0 reste une valeur.
    it('engagé et payé « pas reçus » (consoUnread) seulement si l\'installé n\'est pas lu ET que rien n\'est arrivé : jamais un montant reçu caché, un installé lu (même 0) garde ses 0', function () {
      const lignes = [
        ope(1, 'OPE-REF', { Montant_attribue: 100000, Consomme_AE: 40000, totalCPConsomme: 30000, Disponible_AE: 60000, Disponible_CP: 70000 }), // lue, avec un installé non nul : l'envoi porte la colonne
        ope(2, 'OPE-RIEN', { Montant_attribue: 100000 }),                                                                                       // rien reçu : ni installé, ni consommé, ni disponible
        ope(3, 'OPE-CONSO', { Montant_attribue: 100000, Consomme_AE: 40000, totalCPConsomme: 10000 }),                                           // installé vide (exercices divergents) MAIS consommé arrivé
        ope(4, 'OPE-ZERO', { Montant_attribue: 100000 }),                                                                                       // installé lu à 0 : ses lignes sont reçues, ses 0 sont des valeurs
        ope(5, 'OPE-DIV', { Montant_attribue: 100000 })                                                                                         // installé divergent : l'envoi a bien des lignes
      ];
      const rows = exportLinesOf(lignes).map(row => (row.N_OPE === 'OPE-ZERO' ? { N_OPE: row.N_OPE, Installe: 0 } : row)).concat([{ N_OPE: 'OPE-DIV', Installe: 5 }, { N_OPE: 'OPE-DIV', Installe: 9 }]);
      const result = run({ projets: [], lignes, installes: L().installeSplit(rows) });
      const flag = code => unitOf(result, code).consoUnread;
      assertEqual(flag('OPE-REF'), false, 'installé lu : rien à masquer');
      assertEqual(flag('OPE-RIEN'), true, 'ni installé ni consommé reçus : « pas reçu », pas un 0');
      assertEqual(flag('OPE-CONSO'), false, 'installé vide mais consommé reçu : jamais caché');
      assertEqual(unitOf(result, 'OPE-CONSO').ae, 40000); assertEqual(unitOf(result, 'OPE-CONSO').cp, 10000);
      assertEqual(unitOf(result, 'OPE-ZERO').instState, 'read');
      assertEqual(flag('OPE-ZERO'), false, 'un installé lu à 0 a ses lignes reçues : ses 0 sont des valeurs');
      assertEqual(unitOf(result, 'OPE-DIV').instState, 'divergent');
      assertEqual(flag('OPE-DIV'), false, 'divergent : des lignes sont arrivées, aucune valeur n\'est choisie mais rien n\'est « pas reçu »');
      // Général : pour toute OPE de tout jeu, « pas reçu » ⇒ installé non lu ET rien reçu ; un consommé ou un disponible reçu l'exclut toujours ; un total ne change pas.
      [run(), run({ installes: new Map() }), result].forEach((r, n) => r.units.forEach(unit => {
        if (unit.consoUnread) assertTrue(unit.instState === 'unread' && !unit.hasConso && unit.ae === 0 && unit.cp === 0 && unit.dispoAE === 0 && unit.dispoCP === 0, `jeu ${n} · ${unit.codes[0]} : « pas reçu » n'est dit que si rien n'est arrivé`);
        if (unit.hasConso || unit.instState !== 'unread') assertFalse(unit.consoUnread, `jeu ${n} · ${unit.codes[0]} : un montant reçu ou un installé lu n'est jamais « pas reçu »`);
      }));
      assertTrue(run({ installes: new Map() }).units.some(unit => unit.consoUnread) === false, 'garde-fou : sans aucun envoi lu, les OPE qui ont du consommé gardent leurs montants');
      assertEqual(result.totals.ae, 40000 + 40000, 'les totaux ne changent pas : un « pas reçu » vaut 0 dans la somme (rien reçu)');
    });

    it('la chaîne : budget de la fiche projet, déclaré UB Invest, installé, engagé, payé ; l\'installé ne se compare qu\'au déclaré des OPE où il est connu', function () {
      const t = run().totals;
      assertEqual(t.attP, 1300000, 'budget saisi dans les fiches projet (projet sans ligne compris)');
      assertEqual(t.attO, 1240000, 'déclaré dans les lignes OPE');
      assertEqual(t.ae, 845000); assertEqual(t.cp, 725000);
      assertEqual(t.inst, 1246400, 'installé = positionné AE (engagé + disponible AE), OPE par OPE');
      assertEqual(t.instBase, 1240000, 'le déclaré de ces mêmes OPE (OPE-F, déclarée à 0, n\'a pas d\'installé)');
      assertTrue(t.instN > 0 && t.instN < t.units, 'le nombre d\'OPE où l\'installé est connu (' + t.instN + ') est dit avec le total : il est inférieur au nombre d\'OPE (' + t.units + ')');
    });

    it('les totaux se somment : ceux des programmes font le total, une OPE est dans UN seul programme, quel que soit le jeu', function () {
      const projets = PROJETS().concat([proj(9, 'SANSPROG', { Programme: 0, Ligne_OPE: ['L', 8], c2026_M10_Fonctionnement: 50000 })]);
      const lignes = LIGNES().concat([ope(8, 'OPE-N', { Montant_attribue: 50000, Consomme_AE: 10000, totalCPConsomme: 5000, Disponible_AE: 31200, Disponible_CP: 45000 })]);
      const result = run({ projets, lignes });
      const groups = G().groupByProgramme(result.units);
      assertDeepEqual(groups.map(group => group.name), ['P1', 'Sans programme', 'Sans projet'], 'alphabétique, puis « Sans programme », puis les OPE sans projet');
      assertEqual(groups.reduce((n, group) => n + group.units.length, 0), result.units.length, 'chaque OPE dans un seul programme');
      ['attP', 'attO', 'inst', 'instBase', 'instN', 'instUnread', 'attUnread', 'aeNoInst', 'aeNoInstN', 'ae', 'cp', 'units'].forEach(key => assertEqual(groups.reduce((total, group) => total + group.totals[key], 0), result.totals[key], 'total ' + key));
      assertEqual(groups[0].flagged, groups[0].units.filter(unit => unit.cases.length).length, 'le nombre « à vérifier » compte les lignes avec au moins une anomalie');
      assertEqual(groups[2].units[0].codes[0], 'OPE-E');
      assertDeepEqual(G().groupByProgramme([]), []);
    });

    // R5 (Antoine, 10/12/2026) : l'installé est le « Montant total » de la synthèse d'OPE d'UB Invest, lu tel quel dans le dernier envoi (colonne `Installe`) ; le widget ne le retrouve jamais par un calcul
    // (l'ancien « engagé + disponible » donnait 37 354 au lieu de 19 500 sur ANR-21-EXES-0004, et ne disait rien d'OPE-2026-0430).
    it('l\'installé est celui qu\'UB Invest donne, tel quel : jamais engagé + disponible, même quand les deux concordent ou non', function () {
      // OPE-D : consommé 80 000 + disponible 6 400 = 67 392 par le calcul ; UB Invest dit 80 000 : c'est 80 000 qui compte (= déclaré : aucune anomalie).
      const result = run({ installes: installesOf([['OPE-A', 260000], ['OPE-D', 80000], ['OPE-B', 420000], ['OPE-G', 90000]]) });
      assertEqual(unitOf(result, 'OPE-D').inst, 80000, 'lu, pas calculé (67 392)');
      assertDeepEqual(casesOf(result, 'OPE-D'), [], 'installé 80 000 = déclaré 80 000');
      assertEqual(unitOf(result, 'OPE-D').posAE, undefined, 'plus de positionné retrouvé par calcul');
      // OPE-A : engagé 210 000 + disponible 90 000 = 234 000 = déclaré par le calcul ; UB Invest dit 202 800 : l'écart est celui d'UB Invest.
      assertEqual(unitOf(result, 'OPE-A').inst, 260000);
      assertDeepEqual(casesOf(result, 'OPE-A'), ['install'], 'installé 260 000 ≠ déclaré 300 000');
      assertEqual(unitOf(result, 'OPE-A').instState, 'read');
    });

    it('OPE-2026-0430 : un installé lu à 0 pour 123 552 déclarés est une valeur (0), pas un « pas reçu » : « attribué non installé », le reste à installer est le déclaré entier', function () {
      const lignes = LIGNES().concat([ope(8, 'OPE-0430', { Montant_attribue: 123552, Consomme_AE: 1000, Disponible_AE: 122772 })]);
      const projets = PROJETS().concat([proj(9, 'ZERO', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 123552 })]);
      const result = run({ lignes, projets, installes: installesOf([['OPE-0430', 0], ['OPE-A', 260000]]) }); // l'envoi porte d'autres installés : le 0 de l'OPE est une vraie valeur
      assertEqual(unitOf(result, 'OPE-0430').inst, 0); assertEqual(unitOf(result, 'OPE-0430').instState, 'read');
      assertDeepEqual(casesOf(result, 'OPE-0430'), ['install'], 'attribué non installé');
      assertEqual(result.totals.instN, 2, 'deux OPE ont leur installé lu : OPE-0430 (0) et OPE-A');
    });

    it('colonne absente, vide, ou OPE absente du dernier envoi : « pas reçu » (instState), jamais une valeur retrouvée ni une anomalie ; seul « pas reçu » le dit', function () {
      [['sans la colonne', null], ['colonne vide', installesOf(LIGNES().map(ligne => [ligne.N_OPE, null]))], ['OPE absentes de l\'envoi', installesOf([])], ['texte vide', installesOf(LIGNES().map(ligne => [ligne.N_OPE, '']))]].forEach(([label, installes]) => {
        const result = run({ installes });
        result.units.filter(unit => !unit.noLine && unit.attO !== null).forEach(unit => {
          assertEqual(unit.inst, null, `${label} : ${unit.codes[0]} sans installé`); assertEqual(unit.instRead, null);
          assertEqual(unit.instState, 'unread', `${label} : ${unit.codes[0]} « pas reçu »`);
          assertFalse(unit.cases.includes('install'), `${label} : ${unit.codes[0]} ne porte aucun écart d'installé`);
        });
        assertEqual(result.totals.instN, 0); assertEqual(result.totals.inst, 0);
        assertEqual(result.counts.install, 0, `${label} : aucune anomalie « attribué non installé » inventée`);
      });
    });

    // Antoine (14/12) : « super clair sur les feedback pour identifier et remonter à la source » : chaque installé « pas reçu » porte sa CAUSE (colonne absente, envoi sans la colonne, case vide, totaux différents,
    // OPE absente du dernier envoi, aucun envoi), jamais un « non lu » muet ; les totaux les comptent par cause (somme = nombre d'OPE pas reçues).
    it('chaque installé « pas reçu » porte sa cause : colonne absente, envoi sans la colonne, case vide, totaux différents, OPE absente de l\'envoi, aucun envoi', function () {
      const lignes = LIGNES();
      const rows = exportLinesOf(lignes);
      const whyOf = (installes, code) => unitOf(run({ projets: [], lignes, installes }), code).instWhy;
      // colonne absente de l'envoi : aucune ligne n'a la propriété
      const noColumn = L().installeSplit(rows.map(row => ({ N_OPE: row.N_OPE })));
      assertEqual(whyOf(noColumn, 'OPE-A'), 'no-column', 'la colonne n\'existe pas dans l\'envoi : ouvrir la page Import');
      // colonne présente mais vide ou à 0 partout : l'envoi ne la porte pas encore
      assertEqual(whyOf(L().installeSplit(rows.map(row => ({ N_OPE: row.N_OPE, Installe: null }))), 'OPE-A'), 'not-sent', 'colonne vide partout : script à relancer');
      assertEqual(whyOf(L().installeSplit(rows.map(row => ({ N_OPE: row.N_OPE, Installe: 0 }))), 'OPE-A'), 'not-sent', 'colonne remplie à 0 par Grist : script à relancer');
      // colonne portée pour d'autres OPE, vide pour celle-ci : le script l'a laissée vide
      const partial = L().installeSplit(rows.map(row => (row.N_OPE === 'OPE-B' ? { N_OPE: row.N_OPE, Installe: null } : row)));
      assertEqual(whyOf(partial, 'OPE-B'), 'empty'); assertEqual(whyOf(partial, 'OPE-A'), null, 'une OPE lue n\'a pas de cause');
      // totaux différents d'une ligne à l'autre : divergent, avec les valeurs
      const split = L().installeSplit(rows.concat([{ N_OPE: 'OPE-D', Installe: 1 }, { N_OPE: 'OPE-D', Installe: 9 }]));
      const unit = unitOf(run({ projets: [], lignes, installes: split }), 'OPE-D');
      assertEqual(unit.instWhy, 'divergent'); assertEqual(unit.instState, 'divergent');
      assertDeepEqual(unit.instValues, split.get(L().opeKey ? L().opeKey('OPE-D') : 'OPE-D').values, 'les totaux qui divergent sont dits'); assertTrue(unit.instValues.length >= 2);
      // OPE absente du dernier envoi, ou aucun envoi du tout
      assertEqual(whyOf(L().installeSplit(rows.filter(row => row.N_OPE !== 'OPE-C')), 'OPE-C'), 'absent', 'l\'envoi existe mais n\'a pas cette OPE');
      assertEqual(whyOf(new Map(), 'OPE-A'), 'no-shipment', 'aucun envoi dans Grist');
      // Général : sur chacun de ces jeux, toute OPE déclarée dont l'installé n'est pas reçu a une cause connue, et les totaux les comptent par cause
      const KNOWN = ['no-shipment', 'no-column', 'not-sent', 'absent', 'empty', 'divergent'];
      [noColumn, partial, split, new Map(), L().installeSplit(rows.filter(row => row.N_OPE !== 'OPE-C'))].forEach((installes, n) => {
        const result = run({ projets: [], lignes, installes });
        result.units.filter(u => u.attO > 0 && u.inst === null).forEach(u => assertTrue(KNOWN.includes(u.instWhy), `jeu ${n} · ${u.codes[0]} : cause « ${u.instWhy} » connue`));
        result.units.filter(u => u.inst !== null).forEach(u => assertEqual(u.instWhy, null, `jeu ${n} · ${u.codes[0]} : une OPE reçue n'a pas de cause`));
        const total = Object.keys(result.totals.instUnreadWhy).reduce((sum, key) => sum + result.totals.instUnreadWhy[key], 0);
        assertEqual(total, result.totals.instUnread, `jeu ${n} : les causes se comptent une fois chacune`);
      });
    });

    it('des « Montants totaux » différents d\'une ligne à l\'autre d\'une même OPE sont « divergent » : aucun n\'est choisi ; plusieurs lignes comparées ensemble : somme seulement si chacune est lue', function () {
      const split = installesOf([['OPE-A', 300000], ['OPE-A', 250000], ['OPE-B', 420000], ['OPE-B', 420000.004]]);
      assertEqual(split.get('OPE-A').state, 'divergent'); assertEqual(split.get('OPE-A').value, null);
      assertEqual(split.get('OPE-B').state, 'read', 'les mêmes valeurs (au demi-centime) : lue'); assertEqual(split.get('OPE-B').value, 420000);
      assertEqual(unitOf(run({ installes: split }), 'OPE-A').instState, 'divergent');
      assertEqual(unitOf(run({ installes: split }), 'OPE-A').inst, null);
      // Deux lignes OPE sur le même rang d'un projet : l'installé de l'unité est la somme de leurs « Montants totaux », seulement si les deux sont lus.
      const lignes = LIGNES().concat([ope(8, 'OPE-M1', { Montant_attribue: 10000, Consomme_AE: 100, Disponible_AE: 100 }), ope(9, 'OPE-M2', { Montant_attribue: 20000, Consomme_AE: 100, Disponible_AE: 100 })]);
      const projets = PROJETS().concat([proj(9, 'MULTI', { Ligne_OPE: ['L', 8, 9], c2025_M10_Fonctionnement: 30000 })]);
      const both = run({ lignes, projets, installes: installesOf([['OPE-M1', 10000], ['OPE-M2', 20000]]) });
      assertEqual(unitOf(both, 'OPE-M1').inst, 30000); assertEqual(unitOf(both, 'OPE-M1').instState, 'read');
      const half = run({ lignes, projets, installes: installesOf([['OPE-M1', 10000]]) });
      assertEqual(unitOf(half, 'OPE-M1').inst, null, 'une seule des deux lue : jamais une somme partielle'); assertEqual(unitOf(half, 'OPE-M1').instState, 'unread');
    });

    it('le calcul est abandonné : changer le consommé ou le disponible ne change JAMAIS l\'installé ; un déclaré à 0 garde l\'installé lu à l\'écran mais ne le compare pas', function () {
      const lignes = LIGNES(); lignes[3].Disponible_AE = 999999; lignes[3].Consomme_AE = 1;
      assertEqual(unitOf(run({ lignes, installes: installesOf([['OPE-D', 80000]]) }), 'OPE-D').inst, 80000, 'lu : insensible au consommé et au disponible');
      const zero = run({ installes: installesOf([['OPE-F', 5000]]) });
      assertEqual(unitOf(zero, 'OPE-F').instRead, 5000, 'lu : affiché');
      assertEqual(unitOf(zero, 'OPE-F').inst, null, 'déclaré 0 : pas de comparaison (pas de faux écart sur une ligne jamais importée)');
      assertFalse(unitOf(zero, 'OPE-F').cases.includes('install'));
    });

    it('un envoi qui ne porte AUCUN installé non nul (colonne tout juste créée, remplie à 0 par Grist, ou pas encore envoyée) : « pas reçu » partout, jamais « 0 » (garde-fou, pas une règle de calcul)', function () {
      const zeros = LIGNES().map(ligne => [ligne.N_OPE, 0]);
      const split = L().installeSplit(zeros.map(([code, value]) => ({ N_OPE: code, Installe: value })));
      assertTrue(split.size > 0);
      split.forEach((item, code) => { assertEqual(item.state, 'unread', `${code} : « pas reçu »`); assertEqual(item.value, null); });
      const result = run({ installes: installesOf(zeros) });
      result.units.filter(unit => !unit.noLine && unit.attO !== null).forEach(unit => {
        assertEqual(unit.instState, 'unread', `${unit.codes[0]} « pas reçu »`); assertEqual(unit.inst, null);
        assertFalse(unit.cases.includes('install'), `${unit.codes[0]} : aucun faux « attribué non installé »`);
      });
      assertEqual(result.counts.install, 0, 'aucune anomalie d\'installé inventée par une colonne remplie à 0');
      // dès que l'envoi porte un installé, le 0 d'une OPE est une vraie valeur (cas OPE-2026-0430 d'Antoine)
      const carried = L().installeSplit([{ N_OPE: 'OPE-2026-0001', Installe: 0 }, { N_OPE: 'OPE-2026-0002', Installe: 123552 }]);
      assertEqual(carried.get('OPE-2026-0001').state, 'read'); assertEqual(carried.get('OPE-2026-0001').value, 0);
      assertEqual(carried.get('OPE-2026-0002').value, 123552);
    });

    it('DashboardLogic.installeSplit lit « Installe » telle quelle : 0 est une valeur, vide / texte / absente ne le sont pas', function () {
      const split = L().installeSplit([{ N_OPE: 'ope-2026-0001', Installe: 0 }, { N_OPE: 'OPE-2026-0002', Installe: null }, { N_OPE: 'OPE-2026-0003' }, { N_OPE: 'OPE-2026-0004', Installe: '' }, { N_OPE: 'OPE-2026-0005', Installe: 'n/a' }, { N_OPE: 'OPE-2026-0006', Installe: 158400.5 }, { N_OPE: '', Installe: 5 }]);
      assertEqual(split.get('OPE-2026-0001').state, 'read'); assertEqual(split.get('OPE-2026-0001').value, 0);
      ['OPE-2026-0002', 'OPE-2026-0003', 'OPE-2026-0004', 'OPE-2026-0005'].forEach(code => { assertEqual(split.get(code).state, 'unread', code); assertEqual(split.get(code).value, null); });
      assertEqual(split.get('OPE-2026-0006').value, 158400.5, 'aucun arrondi');
      assertEqual(split.size, 6, 'une ligne sans N° OPE n\'est pas lue');
      assertEqual(L().installeSplit(null).size, 0);
    });

    it('attribué non installé : seulement quand UB Invest a donné son « Montant total » ET pour un déclaré > 0 (pas de faux écart sur une ligne jamais importée) ; le reste à installer est dit', function () {
      const lignes = LIGNES().concat([ope(8, 'OPE-VIDE', { Montant_attribue: 50000 })]);
      const projets = PROJETS().concat([proj(9, 'VIDE', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 50000 })]);
      const result = run({ lignes, projets });
      assertDeepEqual(casesOf(result, 'OPE-VIDE'), [], 'aucun installé donné par UB Invest : « pas reçu », pas un faux écart');
      assertEqual(unitOf(result, 'OPE-VIDE').inst, null); assertEqual(unitOf(result, 'OPE-VIDE').instState, 'unread');
      assertEqual(unitOf(result, 'OPE-F').inst, null, 'déclaré 0 : pas d\'installé à comparer');
      const given = run({ installes: installesOf([['OPE-A', 260000]]) }); // UB Invest : 260 000 installés pour 300 000 déclarés
      assertDeepEqual(casesOf(given, 'OPE-A'), ['install']);
      assertEqual(unitOf(given, 'OPE-A').inst, 260000);
    });

    it('AE > attribué fusionne « consommé sans attribué » et « consommé au-dessus de l\'attribué » (déclaré 0 compris) ; CP > AE seulement au-delà de 0,50 € (égaux à 0,50 € près, comme le Dashboard)', function () {
      const over = LIGNES(); over[0].Consomme_AE = 305000; over[0].Disponible_AE = 0; // OPE-A : engagé 305 000 pour 300 000 déclarés
      assertTrue(casesOf(run({ lignes: over }), 'OPE-A').includes('ae'), 'engagé au-dessus du déclaré');
      assertTrue(!casesOf(run({ lignes: over }), 'OPE-A').includes('cp'), 'le payé reste sous l\'engagé');
      assertTrue(unitOf(run(), 'OPE-F').cases.includes('ae'), 'déclaré à 0 avec de l\'engagé : même anomalie');
      const edge = LIGNES(); edge[6].totalCPConsomme = 40000.4; // OPE-G : payé = engagé + 0,40 €
      assertTrue(!casesOf(run({ lignes: edge }), 'OPE-G').includes('cp'), '0,40 € de plus : dans la tolérance (égaux à 0,50 € près)');
      edge[6].totalCPConsomme = 40001;
      assertTrue(casesOf(run({ lignes: edge }), 'OPE-G').includes('cp'), '1 € de plus : CP > AE');
      const equal = LIGNES(); equal[0].Consomme_AE = 300000; equal[0].Disponible_AE = 0; equal[0].totalCPConsomme = 300000;
      assertDeepEqual(casesOf(run({ lignes: equal }), 'OPE-A'), [], 'engagé = déclaré, payé = engagé : rien');
    });

    // 10/12/2026 (Antoine, carte « OPE sans engagement ») : un montant est déclaré à UB Invest et rien n'est engagé. Famille Consommation, à côté de « AE > attribué » et « CP > AE ».
    const unengaged = (extra) => LIGNES().concat([ope(8, 'OPE-H', Object.assign({ Montant_attribue: 70000, Attribue_2025: 70000, Disponible_AE: 70000, Disponible_CP: 70000 }, extra))]);
    const withH = (lignes) => ({ lignes, projets: PROJETS().concat([proj(9, 'THETA', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 70000 })]) });
    it('« OPE sans engagement (AE = 0) » : un montant déclaré, des montants écrits par l\'export (disponible), rien d\'engagé ; jamais sur une OPE jamais importée, sans montant déclaré, déjà engagée ou sans colonne d\'engagé', function () {
      const code = 'OPE-H';
      assertDeepEqual(casesOf(run(withH(unengaged())), code), ['ae0'], 'déclaré 70 000, disponible 70 000, engagé 0 : seule cette anomalie');
      assertDeepEqual(casesOf(run(withH(unengaged({ Consomme_AE: 100, Disponible_AE: 69900 }))), code), [], 'dès que de l\'argent est engagé : plus d\'anomalie');
      assertDeepEqual(casesOf(run(withH(unengaged({ Disponible_AE: 0, Disponible_CP: 0 }))), code).filter(key => key === 'ae0'), [], 'rien écrit par l\'export (ni consommé, ni payé, ni disponible) : engagé inconnu, pas un engagé à 0');
      assertDeepEqual(casesOf(run(withH(unengaged({ Montant_attribue: 0, Attribue_2025: 0 }))), code).filter(key => key === 'ae0'), [], 'rien de déclaré : rien à engager');
      assertDeepEqual(casesOf(run(withH(unengaged({ Consomme_AE: 0.3 }))), code), ['ae0'], 'un engagé de 0,30 € est dans la tolérance de 0,50 € : c\'est encore « rien d\'engagé »');
      const noAE = unengaged().map(item => { const copy = Object.assign({}, item); delete copy.Consomme_AE; return copy; });
      const result = run(withH(noAE));
      assertTrue(!result.withAE && result.units.every(unit => !unit.cases.includes('ae0')), 'sans colonne d\'engagé, aucune OPE n\'est « sans engagement » (tout serait à 0)');
    });

    it('« OPE sans engagement » suit le financeur choisi comme toutes les anomalies : une OPE Idex n\'est ni listée ni comptée sous InnovationS, elle l\'est sous Idex et sous « les deux »', function () {
      const lignes = unengaged({ Bailleur: ['L', 'Idex'] });
      const h = view => run(Object.assign(withH(lignes), { bailleur: view }));
      assertEqual(h({ innovations: true, idex: false }).counts.ae0, 0, 'InnovationS seul : masquée');
      assertTrue(!unitOf(h({ innovations: true, idex: false }), 'OPE-H'), 'ni listée');
      assertEqual(h({ innovations: false, idex: true }).counts.ae0, 1, 'Idex seul : comptée');
      assertEqual(h({ innovations: true, idex: true }).counts.ae0, 1, 'les deux : comptée');
      assertEqual(h({ innovations: true, idex: true }).counts.ae0, h({ innovations: true, idex: true }).units.filter(unit => unit.cases.includes('ae0')).length, 'le compteur est le nombre de lignes listées');
    });

    it('chaque anomalie a sa famille, son signe, son aide, et la page sait la dire et la corriger : « Écart » et « Où corriger » pour CHAQUE clé de CASES', async function () {
      const all = LIGNES().concat([ope(8, 'OPE-H', { Montant_attribue: 70000, Attribue_2025: 70000, Disponible_AE: 70000, Disponible_CP: 70000 })]);
      all[6].Bailleur = ['L', 'InnovationS'];
      await loadPage({ Lignes_OPE: all, Projets: PROJETS().concat([proj(9, 'THETA', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 70000 })]) });
      const seen = new Set();
      Array.from(byId('cg-root').querySelectorAll('tr[data-cg-row]')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') click(row); });
      Array.from(byId('cg-root').querySelectorAll('.cg-gap')).forEach(gap => {
        const label = norm(gap.querySelector('.cg-gt b').textContent), def = G().CASES.find(item => item.label === label);
        assertTrue(!!def, `anomalie inconnue dans le détail : ${label}`);
        seen.add(def.key);
        assertTrue(norm(gap.querySelector('.cg-gt').textContent).length > label.length + 10, `${label} : une phrase qui dit l\'écart`);
        assertTrue(gap.querySelectorAll('.cg-gf button').length > 0, `${label} : au moins un bouton « Où corriger »`);
      });
      assertTrue(seen.has('ae0'), 'OPE-H montre son écart « OPE sans engagement » : ' + Array.from(seen).join(','));
      const h = Array.from(byId('cg-root').querySelectorAll('.cg-gap')).find(gap => /OPE sans engagement/.test(gap.textContent));
      assertIncludes(norm(h.querySelector('.cg-gt').textContent), 'Attribué 70 000 € · engagé 0 € · rien n\'est engagé sur cette OPE (70 000 € disponibles)');
      unloadPage();
    });

    it('mis de côté par Antoine : le consommé qui diffère du détail des dépenses et les années qui ne font pas le total restent calculés, jamais affichés comme anomalies', function () {
      const depenses = [{ Code_operation: 'OPE-A', AE_consomme: 210000, CP_consomme: 150000 }, { Code_operation: 'ope-g', AE_consomme: 40000, CP_consomme: 55000 }];
      const result = run({ depenses });
      assertTrue(unitOf(result, 'OPE-A').aside.includes('detail'), 'payé 180 000 sur la ligne, 150 000 dans le détail');
      assertTrue(!unitOf(result, 'OPE-G').aside.includes('detail'), 'le détail concorde (code insensible à la casse)');
      assertTrue(unitOf(result, 'OPE-B').aside.includes('detail'), 'consommé sans aucun détail importé pour cette OPE');
      assertEqual(result.hasDetail, true);
      assertTrue(!result.units.some(unit => unit.cases.some(key => key === 'detail' || key === 'annees')), 'jamais dans les anomalies');
      assertEqual(run().hasDetail, false);
      assertDeepEqual(unitOf(run(), 'OPE-A').aside, [], 'Depenses_OPE vide : rien à comparer');
      assertTrue(unitOf(run(), 'OPE-C').aside.includes('annees'), 'années 150 000 pour un total de 200 000');
      assertTrue(!unitOf(run(), 'OPE-F').aside.includes('annees'), 'aucune année dans l\'export : rien à vérifier');
      assertEqual(unitOf(run(), 'OPE-C').yearsO[2022], 0);
    });

    it('plusieurs lignes OPE sur un même rang forment une seule unité comparée ensemble', function () {
      const lignes = [ope(1, 'OPE-X1', { Montant_attribue: 100000 }), ope(2, 'OPE-X2', { Montant_attribue: 60000 })];
      const projets = [proj(1, 'DOUBLE', { Ligne_OPE: ['L', 1, 2], c2025_M10_Fonctionnement: 160000 })];
      const result = run({ lignes, projets });
      assertEqual(result.units.length, 1);
      assertEqual(result.units[0].multi, true);
      assertDeepEqual(result.units[0].codes.slice().sort(), ['OPE-X1', 'OPE-X2']);
      assertEqual(result.units[0].attO, 160000); assertEqual(result.units[0].attP, 160000);
      assertDeepEqual(result.units[0].cases, []);
    });

    it('la date des dernières données UB Invest : le plus récent envoi validé (date de l\'export, à défaut de réception) ; aucun envoi validé = inconnue', function () {
      const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
      assertEqual(G().lastImportDate([{ Statut: 'Valide', Donnees_au: day(2026, 12, 1), Recu_le: day(2026, 12, 5) + 7200 }, { Statut: 'Valide', Donnees_au: day(2026, 11, 20) }]), '2026-12-01', 'la date de l\'export, pas celle de réception');
      assertEqual(G().lastImportDate([{ Statut: 'Valide', Recu_le: day(2026, 12, 4) + 36000 }]), '2026-12-04', 'à défaut, la date de réception');
      assertEqual(G().lastImportDate([{ Statut: 'Annule', Donnees_au: day(2026, 12, 9) }, { Statut: 'A valider', Donnees_au: day(2026, 12, 8) }, { Statut: 'Valide', Donnees_au: day(2026, 12, 2) }]), '2026-12-02', 'les envois annulés ou à valider ne comptent pas');
      assertEqual(G().lastImportDate([{ Statut: 'A valider', Donnees_au: day(2026, 12, 8) }]), '');
      assertEqual(G().lastImportDate(null), '');
    });
  });

  describe('Contrôle de gestion — financeur (InnovationS par défaut, Idex, ou les deux) et lecture du total', function () {
    const withIdex = () => { const lignes = LIGNES(); lignes[6].Bailleur = ['L', 'Idex']; return lignes; };

    it('par défaut InnovationS seul : l\'OPE Idex est masquée et comptée à part ; Idex seul ne montre qu\'elle ; les deux montrent tout ; jamais « aucun »', function () {
      const lignes = withIdex();
      const inn = run({ lignes });
      assertEqual(inn.units.length, 7, 'OPE-G (Idex) masquée : 6 OPE + le projet sans ligne');
      assertTrue(!unitOf(inn, 'OPE-G'));
      assertEqual(inn.counts.cp, 0, 'les compteurs suivent le périmètre (OPE-G, Idex, est la seule en CP > AE)');
      assertEqual(inn.outOfScope.count, 1); assertEqual(inn.outOfScope.amount, 90000);
      const idex = run({ lignes, bailleur: { innovations: false, idex: true } });
      assertEqual(idex.units.length, 1);
      assertEqual(idex.units[0].codes[0], 'OPE-G');
      assertEqual(run({ lignes, bailleur: { innovations: true, idex: true } }).units.length, 8);
      assertEqual(run({ lignes, bailleur: { innovations: false, idex: false } }).units.length, 7, 'les deux décochées = InnovationS, comme au Dashboard');
    });

    it('le total de la table (non affiché, calculé) se décompose en affiché + hors financeur choisi + lignes sans N° OPE ou en double', function () {
      const lignes = withIdex().concat([ope(9, '', { Montant_attribue: 5000 }), ope(10, 'OPE-A', { Montant_attribue: 7000 })]);
      const result = run({ lignes });
      const b = result.bar;
      assertEqual(b.tableTotal, 1240000 + 12000, 'toute la table Lignes_OPE');
      assertEqual(b.other, 90000, 'l\'OPE Idex');
      assertEqual(b.unlinked, 12000, 'sans N° OPE (5 000) et second exemplaire d\'OPE-A (7 000)');
      assertEqual(b.shown + b.other + b.unlinked, b.tableTotal, 'rien ne se perd : le total affiché s\'explique entièrement');
    });

    it('sans colonne Montant_attribue (l\'import n\'a rien écrit), la page n\'a rien à contrôler ; jeu de données absent = indisponible', function () {
      const lignes = LIGNES().map(line => { const copy = Object.assign({}, line); delete copy.Montant_attribue; return copy; });
      assertEqual(run({ lignes }).available, false);
      assertEqual(G().compute(null).available, false);
    });

    it('les OPE à plusieurs financeurs gardent le détail par financeur dans leur fiche', function () {
      const split = L().financeurSplit([
        { N_OPE: 'OPE-B', Financeur: 'InnovationS', Montant_attribue: 300000 }, { N_OPE: 'OPE-B', Financeur: 'Idex', Montant_attribue: 120000 }
      ]);
      const unit = unitOf(run({ financeurs: split }), 'OPE-B');
      assertDeepEqual(unit.financeurs.map(item => item.name), ['InnovationS', 'Idex']);
      assertEqual(unitOf(run(), 'OPE-B').financeurs.length, 0, 'un seul financeur : rien à signaler');
    });

    it('filtre : par anomalie (une OPE reste si elle porte l\'une des anomalies choisies) et par recherche (N° OPE, libellé, projet)', function () {
      const result = run();
      assertEqual(G().filterUnits(result.units, new Set(), '').length, result.units.length);
      assertDeepEqual(G().filterUnits(result.units, new Set(['budget']), '').map(unit => unit.codes[0]).sort(), ['OPE-B', 'OPE-F']);
      assertEqual(G().filterUnits(result.units, new Set(['budget', 'sans-ope']), '').length, 3);
      assertDeepEqual(G().filterUnits(result.units, new Set(), 'gamma').map(unit => unit.codes[0]), ['OPE-C'], 'recherche par projet, sans tenir compte de la casse');
      assertDeepEqual(G().filterUnits(result.units, new Set(['budget']), 'ope-b').map(unit => unit.codes[0]), ['OPE-B']);
    });
  });

  // ===========================================================================================================
  // Page
  const P = () => window.DashboardPage;
  const CG = () => window.ControlGestionPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  async function loadPage(extra, options) {
    const tables = Object.assign({ Projets: PROJETS(), Programmes: PROGRAMMES, Lignes_OPE: withIdex(), Depenses_OPE: [] }, extra || {});
    // Le dernier envoi d'UB Invest : une ligne par OPE du jeu avec son « Montant total » (colonne `Installe`, R5), sauf si le test fournit le sien (`Import_Financements`, ou `null` : un envoi sans la colonne).
    if (!(extra && 'Import_Financements' in extra)) tables.Import_Financements = exportRowsOf(tables.Lignes_OPE);
    if (tables.Import_Financements === null) delete tables.Import_Financements;
    Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow(); CG().resetState();
    window.SubNav.wire(); // le financeur du sous-header (comme app.js au démarrage)
    P().state.engine = 'maison';
    window.__TEST_CALLS__.length = 0;
    await CG().open();
    await waitFor(() => CG().state.status === 'ready' && (options && options.noTable ? !!CG().state.model : !!(byId('cg-tbl') && byId('cg-tbl').querySelector('tr.cg-prog'))), 'page contrôle de gestion affichée');
    if (!(options && (options.noTable || options.folded))) expandAll(); // les programmes sont repliés à l'ouverture : la plupart des tests lisent les lignes
  }
  const expandAll = () => { const all = byId('cg-root').querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) click(all); };
  function unloadPage() { byId('view-controle-gestion').classList.add('hidden'); CG().resetState(); P().resetState(); P().resetPrefsRow(); }
  const withIdex = () => { const lignes = LIGNES(); lignes[6].Bailleur = ['L', 'Idex']; return lignes; };
  const rowsShown = () => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).map(row => norm(row.querySelector('.cg-code').textContent).replace(/^›\s*/, ''));
  const anomalyBtn = () => byId('cg-root').querySelector('[data-cg-abtn]');
  const option = key => byId('cg-root').querySelector(`[data-cg-afilter="${key}"]`);
  const openPanel = () => { if (!byId('cg-apop')) click(anomalyBtn()); assertTrue(!!byId('cg-apop'), 'panneau ouvert'); };
  const rowOfCode = code => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => row.querySelector('.cg-code') && row.querySelector('.cg-code').textContent.includes(code));
  const rowOfProject = name => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => { const ref = row.querySelector('.cg-pn .cg-ref'); return ref && norm(ref.textContent) === name; });
  // Un montant lu à l'écran, avec son signe (« −1 823 » → −1823, « +780 » → 1000) ; null s'il n'y a aucun chiffre (« — », « sans OPE »).
  // Le montant d'une cellule, sans le « N pas reçus » qu'un total range sous son installé (recette R5 du 14/12 : ce n'est pas un montant).
  const moneyText = cell => { const copy = cell.cloneNode(true); Array.from(copy.querySelectorAll('.cg-unr')).forEach(el => el.remove()); return norm(copy.textContent); };
  const signed = cell => { const text = moneyText(cell); return /\d/.test(text) ? (/^[−-]/.test(text) ? -1 : 1) * Number(text.replace(/[^\d]/g, '')) : null; };
  const amount = cell => { const text = moneyText(cell); return /\d/.test(text) ? Number(text.replace(/[^\d-]/g, '')) : 0; };
  // Colonnes d'une ligne : 0 nom · 1 fiche projet · 2 ✓/écart · 3 déclaré UB Invest · 4 ✓/écart · 5 installé · 6 engagé · 7 ✓/écart · 8 payé · 9 taux
  const cellsOf = row => Array.from(row.children);
  const eurText = n => norm(L().eur(n)).replace(/ €$/, '');
  // Mise en page : les vraies feuilles du widget et la vraie police (Manrope), dans un conteneur de largeur connue (comme tests/suite-subnav.js).
  async function visibly(fn, sheets) {
    const host = byId('app-dom'), before = host.getAttribute('style');
    const style = document.createElement('style');
    style.textContent = (await Promise.all((sheets || ['../style.css']).map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
    await document.fonts.ready;
    if (!document.fonts.check('700 13px Manrope')) { style.remove(); throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée'); }
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1200px';
    try { await fn(); } finally {
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }

  describe('Page Contrôle de gestion — la chaîne des chiffres, le bouton Anomalies, le tableau', function () {
    it('la page cachée s\'ouvre (Alt+Maj+G ou open) sans écrire dans Grist ; plus de grosses cartes, un tableau dont les colonnes suivent la chaîne : fiche projet, UB Invest, installé, engagé, payé, taux', async function () {
      await loadPage({}, { folded: true });
      assertEqual(byId('view-controle-gestion').classList.contains('hidden'), false);
      assertEqual(byId('cg-root').querySelectorAll('.cg-tile, .cg-fam, .cg-chain, .cg-card, .cg-bar, .cg-legend, [data-cg-case]').length, 0, 'ni cartes du haut, ni compteurs par cas, ni barre du total');
      const heads = Array.from(byId('cg-tbl').querySelectorAll('thead tr:last-child th')).map(th => norm(th.textContent));
      assertDeepEqual(heads, ['Acronyme · N° OPE', 'Montant projet Grist', 'Attribué UB Invest', 'Installé sur l\'OPE', 'Engagé (AE)', 'Payé (CP)', 'Taux AE / CP'], 'l\'ordre demandé par Antoine, le taux en dernière colonne');
      const writes = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || ''));
      assertEqual(writes.filter(call => call.table !== 'Preferences_Widget').length, 0, 'lecture seule');
      unloadPage();
    });

    it('par défaut InnovationS seul : l\'OPE Idex n\'est pas listée ; « Idex » ne montre qu\'elle ; « Les deux » toutes ; le financeur est celui du sous-header (le même que le Dashboard)', async function () {
      await loadPage();
      assertTrue(!rowsShown().includes('OPE-G'));
      assertEqual(rowsShown().length, 7);
      assertIncludes(norm(byId('cg-sum').textContent), '7 sur 7 OPE · 1 masquée', 'le compte dit son unité (OPE) et ce qui est masqué par le financeur choisi');
      click(byId('cg-root').querySelector('[data-subnav-fin="idex"]'));
      assertDeepEqual(rowsShown(), ['OPE-G']);
      assertEqual(P().bailleurMode(), 'idex', 'le financeur du sous-header est celui du Dashboard');
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertEqual(rowsShown().length, 8);
      click(byId('cg-root').querySelector('[data-subnav-fin="inn"]'));
      assertEqual(rowsShown().length, 7);
      assertEqual(byId('cg-root').querySelector('[data-subnav-fin="inn"]').getAttribute('aria-pressed'), 'true');
      unloadPage();
    });

    // Relecture indépendante n°3 (08/12) : la pastille « Installé − déclaré » d'un total ne recoupait pas les colonnes voisines (Total 3 127 318 → 2 730 390 affichait −307 710, pas −396 928).
    // Recette métier R5 (fil expert, 14/12/2026) : « une pastille orange doit dire un souci réel, pas un manque de lecture ». Sur un regroupement (programme, total), la pastille compare l'installé des OPE où il est LU
    // au déclaré de ces mêmes OPE (comme pour comme) ; elle est orange seulement s'il y a un vrai écart sur elles ; les OPE non lues se disent en gris sous le montant installé (« N pas reçus », le survol donne leur déclaré)
    // et ne sont jamais un écart. Jamais de ✓ tant que des OPE ne sont pas lues (le déclaré affiché n'est pas tout l'installé affiché). La somme se recoupe : déclaré = déclaré des OPE lues + déclaré des OPE non lues.
    it('un programme ou le total compare l\'installé des OPE lues au déclaré de ces mêmes OPE (orange seulement pour un vrai écart) et dit « N pas reçus » en gris : un manque de lecture n\'est jamais une pastille orange', async function () {
      const lignes = LIGNES().concat([ope(8, 'OPE-N', { Montant_attribue: 50000, Disponible_AE: null, Disponible_CP: null })]);
      const projets = PROJETS().concat([proj(9, 'NOUVEAU', { Ligne_OPE: ['L', 8], c2026_M10_Fonctionnement: 50000 })]);
      await loadPage({ Projets: projets, Lignes_OPE: lignes });
      const regroupements = () => Array.from(byId('cg-root').querySelectorAll('tr.cg-tot, tr.cg-prog'));
      const arithmetic = title => {
        const found = norm(title).match(/Attribué ([\d  ]+) € = ([\d  ]+) € sur (\d+) OPE \(installé reçu\) \+ ([\d  ]+) € sur (\d+) OPE \(installé pas reçu\)/);
        const n = text => Number(text.replace(/[^\d]/g, ''));
        return found ? { declared: n(found[1]), read: n(found[2]), nRead: Number(found[3]), unread: n(found[4]), nUnread: Number(found[5]) } : null;
      };
      const linkOf = row => row.querySelectorAll('td.cg-lk')[1];
      const unreadOf = row => cellsOf(row)[5].querySelector('.cg-unr');
      const rows = regroupements();
      assertTrue(rows.length >= 2, 'garde-fou : un total et au moins un programme');
      const withUnread = rows.filter(row => unreadOf(row));
      assertTrue(withUnread.length >= 2, 'garde-fou : le total et le programme d\'OPE-N disent leurs OPE non lues');
      rows.forEach(row => {
        const label = norm(cellsOf(row)[0].textContent).slice(0, 14), pill = linkOf(row).querySelector('.cg-df'), unread = unreadOf(row);
        const money = cellsOf(row).filter(cell => cell.classList.contains('is-r')).map(cell => signed(cell)); // fiche projet, déclaré, installé, engagé, payé
        if (pill) {
          assertFalse(pill.classList.contains('is-mute'), label + ' : une pastille d\'installé sur un regroupement est orange (un vrai écart sur les OPE lues), jamais grise');
          assertTrue(/écart sur les \d+ OPE dont l'installé est reçu : .* installés pour .* attribués/.test(pill.getAttribute('title')), label + ' : le survol dit « écart sur les N OPE lues » et donne les deux montants comparés : ' + pill.getAttribute('title'));
        }
        if (unread) {
          assertTrue(!linkOf(row).querySelector('.cg-gl'), label + ' : jamais de ✓ tant que des OPE ne sont pas lues');
          assertTrue(/^\d+ pas reçus?$/.test(norm(unread.textContent)), label + ' : « N pas reçus » : ' + norm(unread.textContent));
          assertTrue(/ne (le )?recalcule jamais/.test(unread.getAttribute('title')), label + ' : le survol promet de ne rien recalculer');
          const sum = arithmetic(unread.getAttribute('title'));
          assertTrue(!!sum, label + ' : le survol donne l\'arithmétique « déclaré = lu + non lu » : ' + unread.getAttribute('title'));
          assertEqual(sum.declared, money[1], label + ' : le déclaré du survol est celui de la colonne voisine');
          assertEqual(sum.read + sum.unread, sum.declared, label + ' : déclaré = lu + non lu, pour qui soustrait à la main');
          assertEqual(sum.nUnread, Number(norm(unread.textContent).match(/^\d+/)[0]), label + ' : le nombre d\'OPE non lues du survol est celui du « N pas reçus » affiché');
          if (pill) assertIncludes(pill.getAttribute('title'), 'Attribué ' + norm(L().eur(sum.declared)), label + ' : la pastille orange donne la même arithmétique');
          assertTrue(!/<(?:span|b)[^>]*cg-df/.test(unread.outerHTML) && !unread.classList.contains('cg-df'), label + ' : « pas reçus » n\'est pas une pastille d\'écart');
        }
      });
      // Le cas du fil expert : OPE-N (39 000 déclarés, installé non lu) ne fait aucun écart ; sans elle, ses voisines sont toutes lues.
      const total = rows.find(row => row.classList.contains('cg-tot'));
      assertEqual(norm(unreadOf(total).textContent), '1 pas reçu', 'singulier : une seule OPE non lue');
      assertIncludes(norm(unreadOf(total).getAttribute('title')), 'Attribué 1 290 000 € = 1 240 000 € sur 6 OPE (installé reçu) + 50 000 € sur 1 OPE (installé pas reçu)', 'l\'arithmétique du fil expert : déclaré = lu + non lu');
      const gap = linkOf(total).querySelector('.cg-df');
      assertEqual(gap ? signed(gap) : 0, 1246400 - 1240000, 'l\'écart du total est celui des OPE lues (OPE-D : 67 392 installés pour 80 000 déclarés), pas −' + 50000 + ' à cause d\'OPE-N');
      unloadPage();
    });

    it('rien n\'est lu (script plus ancien) : aucune pastille orange sur les regroupements, « N pas reçus » partout où il y a du déclaré, jamais un ✓', async function () {
      const lignes = withIdex();
      const rows = exportRowsOf(lignes).map(row => { const copy = Object.assign({}, row); delete copy.Installe; return copy; });
      await loadPage({ Lignes_OPE: lignes, Import_Financements: rows });
      const regroupements = Array.from(byId('cg-root').querySelectorAll('tr.cg-tot, tr.cg-prog'));
      assertTrue(regroupements.length >= 2, 'garde-fou : un total et des programmes');
      // Antoine (14/12) : « UB Invest fera forcément remonter un total installé » : un total absent n'est pas « non lu » (jargon du widget) mais « pas reçu », et tout l'écran le dit pareil, survols compris.
      assertFalse(/non lu/i.test(byId('cg-root').innerHTML), 'aucun « non lu » ni « non lues » à l\'écran ni dans les survols : « pas reçu »');
      regroupements.forEach(row => {
        const label = norm(cellsOf(row)[0].textContent).slice(0, 14), link = row.querySelectorAll('td.cg-lk')[1];
        assertEqual(link.querySelector('.cg-df'), null, label + ' : pas de pastille d\'écart : rien n\'est lu, donc rien à comparer');
        assertEqual(link.querySelector('.cg-gl'), null, label + ' : pas de ✓');
        const unread = cellsOf(row)[5].querySelector('.cg-unr');
        assertTrue(!!unread && /^\d+ pas reçus?$/.test(norm(unread.textContent)), label + ' : « N pas reçus » à la place de l\'installé');
        assertEqual(signed(cellsOf(row)[5]), null, label + ' : aucun installé affiché : « — »');
        const title = norm(unread.getAttribute('title')), declared = signed(cellsOf(row)[3]);
        assertIncludes(title, 'Attribué ' + norm(L().eur(declared)) + ' = 0 € sur 0 OPE (installé reçu) + ' + norm(L().eur(declared)), label + ' : rien n\'est lu, tout le déclaré est « pas reçu » : ' + title);
      });
      unloadPage();
    });

    it('une OPE dont rien n\'a été reçu affiche « pas reçu » en engagé et en payé (pas 0) ; un consommé reçu, un installé lu (même 0) ou divergent gardent leurs montants', async function () {
      const lignes = [
        ope(1, 'OPE-REF', { Montant_attribue: 100000, Consomme_AE: 40000, totalCPConsomme: 30000, Disponible_AE: 60000, Disponible_CP: 70000 }),
        ope(2, 'OPE-RIEN', { Montant_attribue: 100000 }),
        ope(3, 'OPE-CONSO', { Montant_attribue: 100000, Consomme_AE: 40000, totalCPConsomme: 10000 }),
        ope(4, 'OPE-ZERO', { Montant_attribue: 100000 })
      ];
      const projets = lignes.map((ligne, i) => proj(i + 1, 'PRJ' + (i + 1), { Ligne_OPE: ['L', ligne.id], c2026_M10_Fonctionnement: 100000 }));
      const rows = exportRowsOf(lignes).map(row => (row.N_OPE === 'OPE-ZERO' ? Object.assign({}, row, { Installe: 0 }) : (row.N_OPE === 'OPE-CONSO' ? Object.assign({}, row, { Installe: null }) : row)));
      await loadPage({ Projets: projets, Lignes_OPE: lignes, Import_Financements: rows });
      const cell = (code, i) => norm(cellsOf(rowOfCode(code))[i].textContent);
      assertEqual(cell('OPE-RIEN', 5), 'pas reçu', 'garde-fou : son installé n\'est pas lu');
      assertEqual(cell('OPE-RIEN', 6), 'pas reçu', 'rien reçu : l\'engagé n\'est pas un 0'); assertEqual(cell('OPE-RIEN', 8), 'pas reçu', 'rien reçu : le payé n\'est pas un 0');
      assertIncludes(cellsOf(rowOfCode('OPE-RIEN'))[6].querySelector('span').title, 'le 0 n\'est pas une valeur reçue');
      assertEqual(cell('OPE-CONSO', 5), 'pas reçu', 'installé vide (exercices divergents)');
      assertEqual(cell('OPE-CONSO', 6), '40 000', 'mais le consommé est arrivé : jamais caché'); assertEqual(cell('OPE-CONSO', 8), '10 000');
      assertEqual(cell('OPE-ZERO', 6), '0', 'installé lu à 0 : l\'engagé à 0 est une valeur'); assertEqual(cell('OPE-ZERO', 8), '0');
      assertEqual(cell('OPE-REF', 6), '40 000'); assertEqual(cell('OPE-REF', 8), '30 000');
      // Recette R5 (fil expert, 14/12) : l'engagé du total compte toutes les OPE, l'installé seulement celles où il est reçu : « engagé > installé » ne doit pas se lire comme une anomalie, le total dit la part
      // de l'engagé qui vient d'OPE sans installé affiché (ici OPE-CONSO : 31 200 sur 2 OPE dont l'installé n'est pas reçu) ; rien quand tout est reçu.
      const totalRow = byId('cg-tbl').querySelector('tr.cg-tot'), aeNote = cellsOf(totalRow)[6].querySelector('.cg-unr');
      assertTrue(!!aeNote, 'garde-fou : une note sous l\'engagé du total');
      assertEqual(norm(aeNote.textContent), 'dont 40 000 sans installé');
      assertIncludes(norm(aeNote.title), '40 000 € viennent de 2 OPE dont l\'installé n\'est pas affiché');
      assertEqual(signed(cellsOf(totalRow)[6]), 40000 + 40000, 'le montant du total est l\'engagé de toutes les OPE (OPE-REF 40 000 + OPE-CONSO 40 000), la note n\'en fait pas partie');
      // Une cellule « pas reçu » ne porte ni ✓ ni pastille d'écart entre l'engagé et le payé, ni taux.
      const none = cellsOf(rowOfCode('OPE-RIEN'));
      assertTrue(!none[7].querySelector('.cg-gl') && !none[7].querySelector('.cg-df'), 'engagé → payé : un tiret, jamais un ✓ ni un écart');
      assertEqual(norm(none[9].textContent), '—', 'le taux n\'est pas calculé');
      unloadPage();
    });

    // Antoine (14/12) : « il faut être super clair sur les feedback pour pouvoir identifier et remonter à la source des problèmes / écarts facilement » : un « pas reçu » nu est interdit.
    it('chaque « pas reçu » dit sa cause et le geste qui la règle : sur la cellule de l\'OPE, sur le total et dans une ligne au-dessus du tableau ; rien quand tout est reçu', async function () {
      const lignes = LIGNES();
      const base = exportRowsOf(lignes), without = column => base.map(row => { const copy = Object.assign({}, row); delete copy[column]; return copy; });
      const mixed = base.filter(row => row.N_OPE !== 'OPE-C').map(row => (row.N_OPE === 'OPE-B' ? Object.assign({}, row, { Installe: null }) : row)).concat([Object.assign({}, base.find(row => row.N_OPE === 'OPE-D'), { id: 999, Projet: 'OPE-D, autre ligne de financement', Installe: 1 })]); // une autre ligne du même envoi (clé différente : sinon la plus récente remplacerait l'autre)
      const cases = [
        { label: 'colonne absente', min: 5, rows: without('Installe'), causes: [/n'existe pas encore dans Grist/], fixes: [/ouvrir une fois la page Import UB Invest/, /synchroniser\.bat/, /Ctrl\+F5/] },
        { label: 'envoi sans la colonne', min: 5, rows: base.map(row => Object.assign({}, row, { Installe: null })), causes: [/ne contient pas encore le « Montant total »/], fixes: [/git pull du script/, /synchroniser\.bat/] },
        { label: 'causes mêlées : case vide, OPE absente, totaux différents', min: 3, rows: mixed, causes: [/case laissée vide par le script/, /pas dans le dernier envoi d'UB Invest/, /totaux différents d'un exercice à l'autre/], fixes: [/console de synchroniser\.bat/, /vérifier son numéro dans UB Invest/] }
      ];
      for (const one of cases) {
        await loadPage({ Lignes_OPE: lignes, Import_Financements: one.rows });
        expandAll();
        const line = norm(byId('cg-instwhy').textContent);
        assertTrue(line.startsWith('Installé pas reçu ·'), one.label + ' : une ligne au-dessus du tableau : ' + line);
        // Zéro impasse (audit du 15/12/2026, M13) : le geste dit en toutes lettres a aussi son bouton, qui ouvre l'import (où l'on voit les envois reçus).
        const open = byId('cg-instwhy').querySelector('button[data-cg-hidimp]');
        assertTrue(!!open && norm(open.textContent) === 'Ouvrir l\'import', one.label + ' : la ligne a son bouton « Ouvrir l\'import » : ' + (open ? open.textContent : 'absent'));
        if (one.label === 'colonne absente') {
          const original = window.DashboardPage.openImportOn; let opened = 0;
          window.DashboardPage.openImportOn = () => { opened++; };
          try { open.click(); } finally { window.DashboardPage.openImportOn = original; }
          assertEqual(opened, 1, 'un clic ouvre l\'import');
        }
        one.causes.forEach(re => assertTrue(re.test(line), `${one.label} : la ligne dit la cause ${re} : ${line}`));
        one.fixes.forEach(re => assertTrue(re.test(line), `${one.label} : la ligne dit le geste ${re} : ${line}`));
        const shown = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).map(row => ({ code: row.querySelector('.cg-code') ? norm(row.querySelector('.cg-code').textContent) : '?', span: cellsOf(row)[5].querySelector('span.cg-none[title]') })).filter(item => item.span && /^(pas reçu|divergent)$/.test(norm(item.span.textContent)));
        const cells = shown.map(item => item.span);
        assertTrue(cells.length >= one.min, one.label + ' : des OPE affichent « pas reçu » ou « divergent » (' + shown.map(item => item.code).join(', ') + ')');
        cells.forEach(span => assertTrue(/À faire : .{12,}/.test(span.title) && /(n'est pas reçu\. Cause : |différents d'un exercice)/.test(span.title), `${one.label} : jamais un « pas reçu » nu, la cause et le geste au survol : ${span.title}`));
        if (one.label.startsWith('causes mêlées')) {
          const divergentCell = shown.find(item => item.code === 'OPE-D').span;
          assertIncludes(divergentCell.title, 'À faire : faire corriger le « Montant total » dans UB Invest', 'totaux différents : le geste est de les faire corriger dans UB Invest, pas seulement « le widget ne tranche pas »');
          assertIncludes(divergentCell.title, 'le widget n\'en choisit aucun');
          const emptyCell = shown.find(item => item.code === 'OPE-B').span;
          assertIncludes(emptyCell.title, 'pas de ligne comptable', 'la case vide dit les raisons possibles au survol de l\'OPE (pas dans la ligne, qui reste courte)');
          assertFalse(/pas de ligne comptable/.test(line), 'la ligne au-dessus du tableau reste courte : les raisons possibles sont au survol');
        }
        // La ligne compte les OPE par cause : leur somme est le nombre de « pas reçus » du total.
        const counted = Array.from(line.matchAll(/(\d+) OPE : /g)).reduce((sum, found) => sum + Number(found[1]), 0);
        const totalUnread = Number((norm(cellsOf(byId('cg-tbl').querySelector('tr.cg-tot'))[5].querySelector('.cg-unr').textContent).match(/^\d+/) || [0])[0]);
        assertEqual(counted, totalUnread, one.label + ' : la ligne et le total comptent les mêmes OPE');
        assertTrue(/Pourquoi : .*OPE : /.test(cellsOf(byId('cg-tbl').querySelector('tr.cg-tot'))[5].querySelector('.cg-unr').title), one.label + ' : le survol du total (cellule installé) donne les causes avec leur nombre');
        unloadPage();
      }
      await loadPage({ Lignes_OPE: lignes, Import_Financements: base });
      assertEqual(norm(byId('cg-instwhy').textContent), '', 'tout est reçu : aucune ligne');
      // Tout est reçu : la seule note sous l'engagé est celle d'OPE-F (déclarée à 0, avec 35 000 engagés : son installé n'est pas comparé), jamais une note pour des OPE « pas reçues ».
      const aeNoteAll = cellsOf(byId('cg-tbl').querySelector('tr.cg-tot'))[6].querySelector('.cg-unr');
      assertEqual(aeNoteAll ? norm(aeNoteAll.textContent) : null, 'dont 35 000 sans installé', 'tout est reçu : seule OPE-F (déclarée à 0) est sans installé affiché');
      unloadPage();
    });

    // Antoine 08/12/2026 (capture : 157 500 → 155 677 avec un ✓ vert) : « entre les deux colonnes AE et CP, tout au vert même quand il y a des écarts » ; « et avoir le montant qui diffère ».
    // Règle pour CHAQUE paire de colonnes voisines (fiche projet → UB Invest, UB Invest → installé, engagé → payé), lignes d'OPE, de programme et de total : montants égaux (à 0,50 € près) = ✓ vert ; sinon l'écart
    // est TOUJOURS chiffré (« −1 823 »), en gris s'il est normal (payé < engagé : pas encore tout payé), en orange s'il est anormal ; jamais de ✓ entre deux montants qui diffèrent.
    it('jamais de ✓ entre deux montants qui diffèrent : égaux = ✓, sinon l\'écart chiffré (gris si normal, orange si anormal), sur chaque paire de colonnes, ligne d\'OPE, de programme et de total', async function () {
      // OPE-N : déclarée 39 000, installé non lu : son programme et le total disent « 1 pas reçu » au lieu d'un écart (recette R5, 14/12/2026).
      await loadPage({ Projets: PROJETS().concat([proj(9, 'NOUVEAU', { Ligne_OPE: ['L', 8], c2026_M10_Fonctionnement: 50000 })]), Lignes_OPE: LIGNES().concat([ope(8, 'OPE-N', { Montant_attribue: 50000, Consomme_AE: 10000, totalCPConsomme: 5000, Disponible_AE: null, Disponible_CP: null })]) });
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]')); // OPE-G (payé > engagé) comprise
      expandAll();
      const rows = Array.from(byId('cg-tbl').querySelectorAll('tbody > tr.cg-main, tbody > tr.cg-prog, tbody > tr.cg-tot'));
      assertTrue(rows.length >= 10, 'garde-fou : des lignes d\'OPE, de programme et de total (' + rows.length + ')');
      const PAIRS = [[1, 2, 3, 'fiche projet → UB Invest'], [3, 4, 5, 'UB Invest → installé'], [6, 7, 8, 'engagé → payé']];
      const seen = { ok: 0, mute: 0, warn: 0, unread: 0 }, wrong = [];
      rows.forEach(row => {
        const cells = Array.from(row.children), label = (row.classList.contains('cg-main') ? norm(row.querySelector('.cg-code').textContent) : norm(cells[0].textContent).slice(0, 14));
        PAIRS.forEach(([a, l, b, name]) => {
          const left = signed(cells[a]), right = signed(cells[b]), link = cells[l];
          if (left === null || right === null) return; // un montant absent (« — ») : rien à comparer
          const ok = link.querySelector('.cg-gl.is-ok'), pill = link.querySelector('.cg-df');
          // Un regroupement dont des OPE ne sont pas lues (recette R5, 14/12) : l'écart entre ses deux montants est dit par « N pas reçus » sous l'installé ; la pastille compare les OPE lues entre elles. Jamais de ✓ dans ce cas.
          if (cells[b].querySelector('.cg-unr')) { if (ok) wrong.push(`${label} · ${name} : ✓ alors que des OPE ne sont pas lues`); else seen.unread += 1; return; }
          const equal = Math.abs(right - left) <= 0.5;
          if (equal) { if (!ok || pill) wrong.push(`${label} · ${name} : ${left} = ${right} doit porter un ✓`); else seen.ok += 1; return; }
          if (ok) { wrong.push(`${label} · ${name} : ✓ entre ${left} et ${right}`); return; }
          if (!pill) { wrong.push(`${label} · ${name} : ${left} ≠ ${right} sans écart chiffré`); return; }
          if (signed(pill) !== right - left) wrong.push(`${label} · ${name} : la pastille ${norm(pill.textContent)} n'est pas l'écart ${right - left}`);
          const normal = l === 7 && right < left; // payé < engagé : pas encore tout payé
          if (normal && !pill.classList.contains('is-mute')) wrong.push(`${label} · ${name} : l'écart normal ${norm(pill.textContent)} doit être gris`);
          if (!normal && pill.classList.contains('is-mute') && !/n'est pas lu/.test(pill.getAttribute('title'))) wrong.push(`${label} · ${name} : l'écart anormal ${norm(pill.textContent)} ne doit pas être gris`);
          seen[pill.classList.contains('is-mute') ? 'mute' : 'warn'] += 1;
        });
      });
      assertDeepEqual(wrong, [], 'une paire de colonnes ne dit jamais « identiques » quand les montants diffèrent');
      assertTrue(seen.ok >= 3 && seen.mute >= 1 && seen.warn >= 3, 'garde-fou : le jeu montre des ✓, des écarts gris et des écarts orange : ' + JSON.stringify(seen));
      assertTrue(seen.unread >= 1, 'garde-fou : un regroupement montre « N pas reçus » à la place d\'un écart : ' + JSON.stringify(seen));
      const ae = rows.find(row => row.classList.contains('cg-main') && /OPE-A/.test(row.textContent));
      assertEqual(norm(ae.children[7].textContent), '−30 000', 'OPE-A : engagé 210 000, payé 180 000 : « −30 000 », en gris, jamais ✓');
      unloadPage();
    });

    it('un bouton « Anomalies » dans la barre (pas une ligne de plus) dit combien de lignes sont à vérifier ; son panneau range les dix anomalies en trois familles, avec leur nombre', async function () {
      await loadPage();
      const btn = anomalyBtn(), top = byId('cg-top');
      assertTrue(!!btn && top.contains(btn) && top.querySelector('.filter-search'), 'dans la barre, avec la recherche');
      assertEqual(norm(btn.textContent), 'Anomalies 5', '5 lignes à vérifier : OPE-B, OPE-D, OPE-E, OPE-F et le projet sans OPE');
      assertEqual(btn.getAttribute('aria-expanded'), 'false'); assertEqual(byId('cg-apop'), null, 'fermé par défaut');
      click(btn);
      assertEqual(anomalyBtn().getAttribute('aria-expanded'), 'true', 'le bouton est redessiné : on relit le nouveau');
      const pop = byId('cg-apop');
      assertDeepEqual(Array.from(pop.querySelectorAll('.cg-ap-h')).map(h => norm(h.textContent)), ['Budget, de la fiche projet à l\'OPE', 'Consommation', 'Structure des projets']);
      const lines = Array.from(pop.querySelectorAll('[data-cg-afilter]')).map(el => `${norm(el.querySelector('.cg-al').textContent)}=${norm(el.querySelector('.cg-an').textContent)}`);
      assertDeepEqual(lines, ['Budget du projet ≠ UB Invest=2', 'Ligne OPE pas à jour=0', 'OPE absente du dernier envoi=0', 'Attribué non installé=1', 'Projet sans OPE=1', 'OPE sans projet=1', 'AE > attribué=1', 'CP > AE=0', 'OPE sans engagement (AE = 0)=0', 'Sans projet parent=0'], 'les compteurs suivent le financeur choisi : OPE-G (Idex) n\'est pas comptée');
      assertEqual(option('cp').classList.contains('is-zero'), true, 'une anomalie à 0 est estompée');
      assertTrue(Array.from(pop.querySelectorAll('[role="checkbox"]')).every(el => el.getAttribute('aria-checked') === 'false'));
      assertIncludes(norm(pop.querySelector('.cg-apf').textContent), 'Voir 7 OPE');
      unloadPage();
    });

    it('cocher une anomalie filtre le tableau et pose une puce dans la légende ; la décocher, retirer la puce, « Tout effacer » et « Tout afficher » rétablissent ; Échap et un clic ailleurs ferment le panneau', async function () {
      await loadPage();
      openPanel();
      click(option('budget'));
      assertDeepEqual(rowsShown().sort(), ['OPE-B', 'OPE-F']);
      assertEqual(option('budget').getAttribute('aria-checked'), 'true');
      assertTrue(!!byId('cg-apop'), 'le panneau reste ouvert pour cocher la suivante');
      assertEqual(norm(anomalyBtn().textContent), 'Anomalies 1', 'une anomalie choisie : le bouton le dit (en bleu)');
      assertEqual(anomalyBtn().classList.contains('is-sel'), true);
      assertIncludes(byId('cg-sum').textContent, '2 sur 7 OPE');
      const tag = byId('cg-capl').querySelector('.cg-tag');
      assertIncludes(norm(tag.textContent), 'Budget du projet ≠ UB Invest');
      click(option('install'));
      assertEqual(rowsShown().length, 3, 'une OPE reste si elle porte l\'une des anomalies choisies');
      click(option('install'));
      assertEqual(rowsShown().length, 2);
      assertIncludes(norm(byId('cg-apop').querySelector('.cg-apf').textContent), 'Voir 2 OPE');
      click(byId('cg-capl').querySelector('[data-cg-aun="budget"]'));
      assertEqual(rowsShown().length, 7, 'la croix de la puce retire le filtre');
      assertEqual(byId('cg-capl').querySelector('.cg-tag'), null);
      assertEqual(byId('cg-apop'), null, 'un clic hors du panneau le ferme');
      openPanel();
      click(option('ae'));
      assertDeepEqual(rowsShown(), ['OPE-F']);
      click(byId('cg-apop').querySelector('[data-cg-aclear]'));
      assertEqual(rowsShown().length, 7, '« Tout effacer »');
      click(option('cp'));
      assertEqual(rowsShown().length, 0, 'CP > AE : aucune dans le périmètre InnovationS');
      assertIncludes(byId('cg-root').textContent, 'Aucune OPE pour ce filtre');
      assertTrue(!!byId('cg-reset'), '« Tout afficher » est là dès qu\'un filtre est posé');
      click(byId('cg-reset'));
      assertEqual(rowsShown().length, 7, '« Tout afficher » vide le filtre');
      assertEqual(byId('cg-capl').querySelector('.cg-tag'), null);
      openPanel();
      byId('cg-apop').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(byId('cg-apop'), null, 'Échap');
      openPanel();
      click(byId('cg-tbl').querySelector('tr.cg-main'));
      assertEqual(byId('cg-apop'), null, 'un clic ailleurs ferme le panneau ET ouvre la ligne cliquée');
      assertEqual(byId('cg-tbl').querySelector('tr.cg-main').getAttribute('aria-expanded'), 'true');
      openPanel();
      click(byId('cg-apop').querySelector('[data-cg-aclose]'));
      assertEqual(byId('cg-apop'), null, '« Voir N OPE » ferme');
      unloadPage();
    });

    it('« OPE sans engagement (AE = 0) » se coche comme les autres : la ligne reste, la puce se pose dans la légende, le détail dit l\'écart et propose un bouton', async function () {
      const all = LIGNES().concat([ope(8, 'OPE-H', { Montant_attribue: 70000, Attribue_2025: 70000, Disponible_AE: 70000, Disponible_CP: 70000 })]);
      all[6].Bailleur = ['L', 'InnovationS'];
      await loadPage({ Lignes_OPE: all, Projets: PROJETS().concat([proj(9, 'THETA', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 70000 })]) });
      openPanel();
      assertEqual(norm(option('ae0').querySelector('.cg-an').textContent), '1', 'le compteur du panneau');
      assertEqual(option('ae0').classList.contains('is-zero'), false, 'une anomalie qui a un cas n\'est pas estompée');
      click(option('ae0'));
      assertDeepEqual(rowsShown(), ['OPE-H'], 'cocher l\'anomalie ne laisse que l\'OPE sans engagement');
      assertEqual(option('ae0').getAttribute('aria-checked'), 'true');
      assertIncludes(norm(byId('cg-capl').querySelector('.cg-tag').textContent), 'OPE sans engagement (AE = 0)');
      assertEqual(norm(anomalyBtn().textContent), 'Anomalies 1');
      click(byId('cg-capl').querySelector('[data-cg-aun="ae0"]'));
      assertTrue(rowsShown().length > 1, 'la croix de la puce rétablit toutes les lignes');
      unloadPage();
    });

    it('les programmes sont repliés à l\'ouverture, avec leurs totaux ; les totaux sont aussi la première ligne ; chercher ou filtrer déplie ; « Tout déplier » déplie tout', async function () {
      await loadPage({}, { folded: true });
      assertEqual(byId('cg-tbl').querySelectorAll('tr.cg-main').length, 0, 'aucune ligne d\'OPE tant qu\'un programme est replié');
      const progs = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-prog'));
      assertDeepEqual(progs.map(row => row.querySelector('b').textContent), ['P1', 'Sans projet']);
      assertTrue(progs.every(row => row.getAttribute('aria-expanded') === 'false'));
      assertIncludes(norm(progs[0].textContent), '6 OPE · 4 à vérifier');
      assertIncludes(norm(byId('cg-tbl').querySelector('tr.cg-tot').textContent), 'Total7 OPE', 'la ligne de total dit combien d\'OPE (le texte brut n\'a pas d\'espace entre les cellules)');
      const search = byId('cg-search');
      search.value = 'beta'; search.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(rowsShown(), ['OPE-B'], 'la recherche déplie le programme qui a des lignes');
      assertEqual(byId('cg-search'), search, 'le champ n\'est pas recréé pendant la frappe (il garde son focus)');
      click(byId('cg-reset'));
      assertEqual(byId('cg-tbl').querySelectorAll('tr.cg-main').length, 0, 'sans filtre, les programmes se replient comme avant');
      const again = byId('cg-search'); // « Tout afficher » redessine la barre : on relit le champ
      again.value = 'beta'; again.dispatchEvent(new Event('input', { bubbles: true }));
      assertEqual(rowsShown().length, 1, 'la recherche déplie de nouveau');
      click(byId('cg-tbl').querySelector('tr.cg-prog'));
      assertEqual(rowsShown().length, 0, 'un programme replié à la main le reste, même filtré');
      click(byId('cg-tbl').querySelector('tr.cg-prog'));
      assertEqual(rowsShown().length, 1, 'rouvert à la main');
      click(byId('cg-reset'));
      assertEqual(rowsShown().length, 6, 'ce qu\'on a ouvert soi-même reste ouvert (P1), le reste se replie');
      click(byId('cg-root').querySelector('[data-cg-pgall]'));
      assertEqual(rowsShown().length, 7);
      assertEqual(norm(byId('cg-root').querySelector('[data-cg-pgall]').textContent), 'Tout replier');
      click(byId('cg-root').querySelector('[data-cg-pgall]'));
      assertEqual(byId('cg-tbl').querySelectorAll('tr.cg-main').length, 0);
      unloadPage();
    });

    it('les totaux affichés se somment : chaque programme est la somme de ses lignes, la première ligne la somme des programmes (cinq montants)', async function () {
      await loadPage();
      const rows = Array.from(byId('cg-tbl').querySelectorAll('tbody > tr.cg-prog, tbody > tr.cg-main, tbody > tr.cg-tot'));
      const total = rows.find(row => row.classList.contains('cg-tot')), AMOUNTS = [1, 3, 5, 6, 8];
      const sumOver = (list, i) => list.reduce((n, row) => n + amount(cellsOf(row)[i]), 0);
      let current = null, groups = [];
      rows.forEach(row => { if (row.classList.contains('cg-prog')) { current = { head: row, lines: [] }; groups.push(current); } else if (row.classList.contains('cg-main')) current.lines.push(row); });
      assertEqual(groups.length, 2); assertTrue(groups.every(group => group.lines.length > 0), 'garde-fou : des lignes sous chaque programme');
      AMOUNTS.forEach(i => {
        groups.forEach(group => assertEqual(amount(cellsOf(group.head)[i]), sumOver(group.lines, i), 'programme, colonne ' + i));
        assertEqual(amount(cellsOf(total)[i]), sumOver(groups.map(group => group.head), i), 'total, colonne ' + i);
      });
      assertEqual(amount(cellsOf(total)[3]), 1240000 - 90000, 'déclaré UB Invest de toutes les OPE d\'InnovationS (sans OPE-G, Idex)');
      unloadPage();
    });

    it('entre deux colonnes voisines, un ✓ (montants identiques) ou l\'écart chiffré (gris s\'il est normal, orange sinon) ; sans projet / sans OPE dits en toutes lettres', async function () {
      await loadPage();
      const link = (row, i) => cellsOf(row)[i];
      const ok = cell => !!cell.querySelector('.cg-gl.is-ok') && !cell.querySelector('.cg-df');
      const a = rowOfCode('OPE-A');
      assertTrue(ok(link(a, 2)) && ok(link(a, 4)), 'OPE-A : fiche projet = UB Invest = installé : deux ✓');
      assertEqual(norm(link(a, 7).textContent), '−30 000', 'OPE-A : engagé 210 000, payé 180 000 : l\'écart chiffré, jamais un ✓');
      assertTrue(link(a, 7).querySelector('.cg-df').classList.contains('is-mute') && !link(a, 7).querySelector('.cg-gl'), 'payé < engagé : écart normal, en gris, sans coche');
      const b = rowOfCode('OPE-B');
      assertEqual(norm(link(b, 2).textContent), '−30 000', 'fiche projet 450 000, UB Invest 420 000 : −30 000');
      assertIncludes(link(b, 2).querySelector('.cg-df').title, 'Attribué UB Invest − montant projet Grist');
      assertTrue(ok(link(b, 4)) && !ok(link(b, 7)), 'OPE-B : installé = déclaré (✓) ; engagé 300 000 ≠ payé 250 000 (écart chiffré, pas de ✓)');
      const equalPaid = rowOfCode('OPE-D');
      assertTrue(ok(link(equalPaid, 7)), 'OPE-D : engagé 80 000 = payé 80 000 : le seul cas du jeu où engagé → payé porte un ✓');
      const d = rowOfCode('OPE-D');
      assertEqual(norm(link(d, 4).textContent), '+6 400', 'installé 67 392 pour 80 000 déclarés');
      assertIncludes(link(d, 4).querySelector('.cg-df').title, 'Installé au-dessus de l\'attribué');
      const e = rowOfCode('OPE-E');
      assertEqual(norm(link(e, 2).textContent), 'sans projet'); assertEqual(norm(cellsOf(e)[0].textContent).includes('Aucun projet'), true);
      assertEqual(norm(cellsOf(e)[1].textContent), '—', 'pas de budget de fiche projet');
      const none = rowOfProject('SANSLIGNE');
      assertEqual(norm(link(none, 2).textContent), 'sans OPE'); assertEqual(norm(cellsOf(none)[0].textContent).includes('sans OPE'), true);
      assertEqual(norm(cellsOf(none)[1].textContent), '60 000'); assertEqual(norm(cellsOf(none)[3].textContent), '—');
      assertTrue(!!link(none, 4).querySelector('.cg-dash') && !!link(none, 7).querySelector('.cg-dash'), 'rien à comparer : un tiret, jamais un faux ✓');
      assertTrue(!!link(rowOfCode('OPE-F'), 4).querySelector('.cg-dash'), 'déclaré 0 : pas d\'installé à comparer');
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      const g = rowOfCode('OPE-G');
      assertEqual(norm(link(g, 7).textContent), '+15 000', 'payé 55 000 pour 40 000 engagés');
      assertIncludes(link(g, 7).querySelector('.cg-df').title, 'Payé au-dessus de l\'engagé');
      assertFalse(link(g, 7).querySelector('.cg-df').classList.contains('is-mute'), 'payé > engagé : orange, pas gris');
      unloadPage();
    });

    it('les montants au-dessus du déclaré sont en orange ; le taux AE / CP est en % du déclaré UB Invest, avec la règle d\'arrondi du Dashboard', async function () {
      await loadPage();
      const a = cellsOf(rowOfCode('OPE-A'));
      assertEqual(norm(a[9].textContent), '70 % / 60 %', 'engagé 210 000 et payé 180 000 sur 300 000 déclarés');
      assertIncludes(norm(a[9].querySelector('.cg-rt').title), 'Engagé (AE) : 210 000 € sur 300 000 € attribués par UB Invest');
      assertEqual(a[6].classList.contains('cg-over'), false);
      const f = cellsOf(rowOfCode('OPE-F'));
      assertEqual(f[6].classList.contains('cg-over'), true, 'engagé 35 000 pour 0 déclaré : en orange');
      assertEqual(norm(f[9].textContent), '— / —', 'rien de déclaré : pas de pourcentage, mais dit');
      assertEqual(f[9].querySelectorAll('.cg-rt.is-over').length, 2);
      assertEqual(norm(cellsOf(rowOfProject('SANSLIGNE'))[9].textContent), '—');
      assertEqual(norm(cellsOf(byId('cg-tbl').querySelector('tr.cg-tot'))[9].textContent), `${L().pctText(805000, 1150000)} / ${L().pctText(670000, 1150000)}`, 'le total, sans l\'OPE Idex : engagé 805 000 et payé 670 000 sur 1 150 000 déclarés');
      unloadPage();
    });

    it('une ligne s\'ouvre au clic : « Écart | Où corriger » (un écart par ligne, ses boutons à droite), le détail par année seulement en creusant', async function () {
      await loadPage();
      const row = rowOfCode('OPE-B');
      click(row);
      assertEqual(row.getAttribute('aria-expanded'), 'true');
      const detail = row.nextElementSibling;
      assertEqual(detail.hidden, false);
      const text = norm(detail.textContent);
      assertIncludes(text, 'Écart'); assertIncludes(text, 'Où corriger');
      assertIncludes(text, 'Budget du projet ≠ UB Invest · Fiche projet 450 000 € · UB Invest 420 000 € · écart −30 000 €');
      assertTrue(!!detail.querySelector('[data-cg-project]') && !!detail.querySelector('[data-cg-mimport]'), 'où corriger : la fiche projet, ou l\'import');
      assertTrue(!text.includes('Attribué par année') && !text.includes('Consommation de l\'OPE'), 'le détail par année n\'est pas là d\'emblée');
      const more = detail.querySelector('[data-cg-years]');
      assertEqual(norm(more.textContent), 'Voir le détail par année');
      click(more);
      const open = norm(row.nextElementSibling.textContent);
      assertIncludes(open, 'Attribué par année'); assertIncludes(open, 'Consommation de l\'OPE'); assertIncludes(open, 'Fiche projet'); assertIncludes(open, 'UB Invest');
      assertEqual(norm(row.nextElementSibling.querySelector('[data-cg-years]').textContent), 'Masquer le détail par année');
      click(row.nextElementSibling.querySelector('[data-cg-years]'));
      assertTrue(!norm(row.nextElementSibling.textContent).includes('Attribué par année'));
      click(row);
      assertEqual(detail.hidden, true);
      unloadPage();
    });

    it('chaque anomalie dit ce qui ne va pas avec les mots d\'Antoine (déclaré, installé, restent à installer) et où le corriger', async function () {
      const short = LIGNES(); short[0].Disponible_AE = 50000; short[6].Bailleur = ['L', 'Idex']; // OPE-A : 260 000 installés pour 300 000 déclarés
      await loadPage({ Lignes_OPE: short });
      const detailOf = row => { if (row.getAttribute('aria-expanded') !== 'true') click(row); return norm(row.nextElementSibling.textContent); };
      const install = detailOf(rowOfCode('OPE-A'));
      assertIncludes(install, 'Attribué non installé · Attribué 300 000 € · installé 260 000 € · 40 000 € restent à installer');
      assertTrue(!!rowOfCode('OPE-A').nextElementSibling.querySelector('[data-cg-ope-open]'), 'installation des fonds : la ligne OPE');
      assertIncludes(detailOf(rowOfCode('OPE-E')), 'OPE sans projet · La ligne OPE (150 000 €) n\'est reliée à aucun projet.');
      assertIncludes(detailOf(rowOfProject('SANSLIGNE')), 'Projet sans OPE · Le projet a 60 000 € de budget et aucune ligne OPE reliée.');
      assertIncludes(detailOf(rowOfCode('OPE-F')), 'AE > attribué · Engagé 35 000 € · attribué 0 € · dépasse de 35 000 € (rien n\'est attribué par UB Invest pour cette OPE)');
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertIncludes(detailOf(rowOfCode('OPE-G')), 'CP > AE · Payé 55 000 € · engagé 40 000 € · +15 000 €');
      assertIncludes(detailOf(rowOfCode('OPE-D')), '6 400 € de plus que l\'attribué');
      assertTrue(!/Positionné − engagé|positionné − engagé/.test(byId('cg-root').textContent), 'positionné − engagé = disponible, par construction : jamais affiché comme un écart');
      unloadPage();
    });

    // R5 (Antoine, 10/12/2026) : l'installé affiché est le « Montant total » d'UB Invest, lu tel quel dans le dernier envoi ; jamais engagé + disponible.
    it('l\'installé affiché est celui du dernier envoi d\'UB Invest (pas engagé + disponible) ; « pas reçu » quand l\'envoi ne le porte pas, jamais une valeur retrouvée ; la table de consommation n\'en recalcule plus', async function () {
      const lignes = withIdex();
      // OPE-D : engagé 80 000 + disponible 6 400 = 67 392 par calcul ; UB Invest donne 80 000. OPE-B : l'envoi n'a pas d'installé pour elle.
      const rows = exportRowsOf(lignes).map(row => (row.N_OPE === 'OPE-D' ? Object.assign({}, row, { Installe: 80000 }) : (row.N_OPE === 'OPE-B' ? Object.assign({}, row, { Installe: null }) : row)));
      await loadPage({ Lignes_OPE: lignes, Import_Financements: rows });
      const d = cellsOf(rowOfCode('OPE-D')), b = cellsOf(rowOfCode('OPE-B'));
      assertEqual(amount(d[5]), 80000, 'l\'installé d\'UB Invest, tel quel : ' + norm(d[5].textContent));
      assertTrue(!!d[4].querySelector('.cg-g, .cg-ok, [class*="ok"]') || /✓/.test(norm(d[4].textContent)), 'installé 80 000 = déclaré 80 000 : ✓ : ' + d[4].innerHTML.slice(0, 120));
      assertEqual(norm(b[5].textContent), 'pas reçu', 'aucun installé donné pour OPE-B : « pas reçu », pas 420 000 retrouvé');
      assertIncludes(b[5].querySelector('span').title, 'ne le recalcule jamais');
      assertTrue(!!b[4].querySelector('.cg-dash'), 'rien à comparer : un tiret, jamais un ✓');
      click(rowOfCode('OPE-A'));
      const detail = rowOfCode('OPE-A').nextElementSibling;
      const years = detail.querySelector('[data-cg-years]'); if (years) click(years);
      const heads = Array.from(rowOfCode('OPE-A').nextElementSibling.querySelectorAll('.cg-mini th')).map(th => norm(th.textContent));
      assertFalse(heads.includes('Installé'), 'la table de consommation ne recalcule plus un installé : ' + heads.join(' | '));
      assertTrue(!/positionné AE|engagé \+ disponible/i.test(byId('cg-root').textContent), 'plus un mot sur un installé retrouvé par calcul');
      assertIncludes(norm(byId('cg-root').querySelector('.cg-foot').textContent), 'Montant total');
      unloadPage();
    });

    // Audit C2 (17/12/2026) : le tableau « Déclaré par année » n'était qu'en 2022-2026. Une colonne par année du programme jusqu'à l'année EN COURS, et toute année à venir qui porte un montant d'un côté ou de l'autre.
    it('« Déclaré par année » : les années écoulées et l\'année en cours, plus une année à venir seulement si elle porte un montant ; au 01/01/2027, 2027 s\'ajoute seule', async function () {
      const lignes = withIdex().map(ligne => (ligne.N_OPE === 'OPE-A' ? Object.assign({}, ligne, { Montant_attribue: 320000, Attribue_2027: 20000 }) : ligne));
      const yearHeads = () => {
        click(rowOfCode('OPE-A'));
        const detail = rowOfCode('OPE-A').nextElementSibling, toggle = detail.querySelector('[data-cg-years]'); if (toggle) click(toggle);
        return Array.from(rowOfCode('OPE-A').nextElementSibling.querySelectorAll('.cg-mini')[0].querySelectorAll('th')).map(th => norm(th.textContent)).filter(text => /^\d{4}$/.test(text));
      };
      await loadPage({ Lignes_OPE: lignes });
      assertDeepEqual(yearHeads(), ['2022', '2023', '2024', '2025', '2026', '2027'], 'au 17/12/2026 : 2027 est là parce qu\'UB Invest y porte 20 000 ; 2028 à 2030 ne portent rien, pas de colonne de zéros');
      unloadPage();
      await loadPage({ Lignes_OPE: withIdex() });
      assertDeepEqual(yearHeads(), ['2022', '2023', '2024', '2025', '2026'], 'sans montant à venir : les années écoulées et l\'année en cours');
      unloadPage();
      const before = window.CoreYears.setToday(new Date('2027-01-01T12:00:00Z'));
      try {
        await loadPage({ Lignes_OPE: withIdex() });
        assertDeepEqual(yearHeads(), ['2022', '2023', '2024', '2025', '2026', '2027'], 'le 01/01/2027, 2027 est l\'année en cours : sa colonne apparaît sans qu\'un montant l\'y oblige');
        unloadPage();
      } finally { window.CoreYears.setToday(before); }
    });

    it('un envoi sans la colonne « Installe » (script plus ancien) : « pas reçu » sur chaque OPE déclarée, aucune anomalie « attribué non installé » inventée', async function () {
      const lignes = withIdex();
      const rows = exportRowsOf(lignes).map(row => { const copy = Object.assign({}, row); delete copy.Installe; return copy; });
      await loadPage({ Lignes_OPE: lignes, Import_Financements: rows });
      const shown = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).filter(row => row.querySelector('.cg-code') && /OPE-[A-G]/.test(row.querySelector('.cg-code').textContent));
      assertTrue(shown.length >= 6, 'garde-fou : les OPE du jeu sont affichées');
      shown.forEach(row => {
        const code = norm(row.querySelector('.cg-code').textContent), installed = norm(cellsOf(row)[5].textContent);
        assertTrue(installed === 'pas reçu' || installed === '—', `${code} : « ${installed} » (jamais un montant retrouvé)`);
      });
      assertEqual(CG().state.model.counts.install, 0, 'aucune anomalie d\'installé inventée');
      unloadPage();
    });

    it('« Dans l\'import » ouvre le dossier qui porte l\'OPE ; sans dossier dans l\'import, le bouton le dit au lieu de ne rien faire', async function () {
      await loadPage({ Import_Financements: null }); // aucun envoi d'UB Invest dans Grist
      const row = rowOfCode('OPE-B');
      click(row);
      const button = row.nextElementSibling.querySelector('[data-cg-mimport]');
      assertEqual(norm(button.textContent), 'Dans l\'import');
      click(button);
      assertEqual(button.disabled, true); assertEqual(norm(button.textContent), 'Pas dans l\'import');
      assertIncludes(button.title, 'Aucun dossier');
      unloadPage();
    });

    it('la date des dernières données UB Invest est dans la légende (rien si aucun envoi validé) ; le bouton « Comparer à UB Invest » y est aussi', async function () {
      await loadPage();
      assertEqual(byId('cg-root').querySelector('.cg-capr .cg-cn'), null, 'aucun envoi validé dans le jeu d\'essai : pas de date inventée');
      assertEqual(norm(byId('cg-root').querySelector('.cg-capr [data-cg-ub-toggle]').textContent), 'Comparer à UB Invest');
      P().state.importLots = [{ Statut: 'Valide', Donnees_au: Date.UTC(2026, 11, 4) / 1000 }];
      CG().refresh();
      assertEqual(norm(byId('cg-root').querySelector('.cg-capr .cg-cn').textContent), 'Données UB Invest au 04/12/2026');
      unloadPage();
    });

    it('mise en page à 1 100 px (feuilles et police du widget) : le tableau tient sans défilement latéral, une ligne par OPE, le nom du projet reste lisible', async function () {
      await loadPage();
      P().state.importLots = [{ Statut: 'Valide', Donnees_au: Date.UTC(2026, 11, 4) / 1000 }]; CG().refresh(); // la date des données est dans la légende : le cas le plus chargé
      await visibly(async () => {
        byId('app-dom').style.width = '1100px';
        const barWidth = () => byId('cg-root').querySelector('.cg-top').getBoundingClientRect().width;
        byId('app-dom').style.width = (1100 + 1052 - barWidth()) + 'px';
        click(byId('cg-tbl').querySelector('tr.cg-main'));
        const box = byId('cg-tbl');
        assertTrue(box.scrollWidth <= box.clientWidth + 1, 'pas de défilement latéral : ' + box.scrollWidth + ' pour ' + box.clientWidth);
        const rows = Array.from(box.querySelectorAll('tr.cg-main, tr.cg-prog, tr.cg-tot'));
        // Une OPE tient sur une ligne ; un programme ou le total peut porter jusqu'à deux petites lignes de notes (« N pas reçus » sous l'installé, « dont X sans installé » sous l'engagé).
        rows.forEach(row => assertTrue(row.getBoundingClientRect().height <= (row.classList.contains('cg-main') ? 56 : 66), 'une seule ligne par OPE (' + Math.round(row.getBoundingClientRect().height) + ' px) : ' + norm(row.textContent).slice(0, 40)));
        Array.from(box.querySelectorAll('.cg-pn .cg-ref')).forEach(ref => assertTrue(ref.scrollWidth <= ref.clientWidth + 1, 'nom du projet coupé : ' + ref.textContent));
        Array.from(box.querySelectorAll('td.is-r, td.cg-lk, td.cg-rate')).forEach(td => assertTrue(td.scrollWidth <= td.clientWidth + 1, 'montant coupé : ' + norm(td.textContent) + ' (' + td.className + ', ' + td.scrollWidth + ' pour ' + td.clientWidth + ')'));
        const bar = byId('cg-root').querySelector('.cg-top');
        assertTrue(bar.getBoundingClientRect().height <= 70, 'la barre, bouton « Anomalies » compris, reste sur une ligne');
        assertTrue(bar.querySelector('.filter-search').getBoundingClientRect().width >= 96, 'et la recherche reste utilisable (le filtre Financeur unique est dans cette barre, Antoine 08/12) : ' + Math.round(bar.querySelector('.filter-search').getBoundingClientRect().width) + ' px');
        assertEqual(bar.querySelectorAll('[data-subnav-fin]').length, 3, 'le filtre Financeur du sous-header est dans la barre');
        assertEqual(byId('cg-root').querySelectorAll('[data-cg-fin]').length, 0, 'aucune seconde bascule Financeur (ni dans la légende du tableau)');
        const cap = byId('cg-root').querySelector('.cg-cap');
        assertTrue(cap.getBoundingClientRect().height <= 40, 'la légende reste sur une ligne (' + Math.round(cap.getBoundingClientRect().height) + ' px) avec la date et « Comparer à UB Invest »');
        openPanel();
        const pop = byId('cg-apop').getBoundingClientRect(), page = byId('cg-root').getBoundingClientRect();
        assertTrue(pop.right <= page.right + 1 && pop.left >= page.left - 1, 'le panneau reste dans la page');
      }, ['../css/fonts.css', '../style.css', '../kanban.css', '../css/controle-gestion.css']);
      unloadPage();
    });

    it('un nom de projet long n\'est jamais coupé par « … » : il passe à la ligne (le tableau tient toujours sans défilement latéral, les montants restent entiers)', async function () {
      const LONG = 'Plateforme mutualisée de calcul scientifique à haute performance et de stockage de données de recherche';
      const projets = PROJETS().map((row, i) => (i === 0 ? Object.assign({}, row, { Acronyme: LONG }) : row));
      await loadPage({ Projets: projets });
      await visibly(async () => {
        byId('app-dom').style.width = '1100px';
        const barWidth = () => byId('cg-root').querySelector('.cg-top').getBoundingClientRect().width;
        byId('app-dom').style.width = (1100 + 1052 - barWidth()) + 'px';
        const box = byId('cg-tbl');
        const ref = Array.from(box.querySelectorAll('.cg-pn .cg-ref')).find(el => norm(el.textContent) === LONG);
        assertTrue(!!ref, 'garde-fou : le projet au nom long est à l\'écran');
        assertTrue(ref.scrollWidth <= ref.clientWidth + 1 && getComputedStyle(ref).textOverflow !== 'ellipsis' && getComputedStyle(ref.parentElement).textOverflow !== 'ellipsis', 'le nom est entier, sans « … »');
        const line = parseFloat(getComputedStyle(ref).lineHeight) || 16;
        assertTrue(ref.getBoundingClientRect().height > line * 1.5, 'il passe sur plusieurs lignes : ' + Math.round(ref.getBoundingClientRect().height) + ' px');
        assertTrue(box.scrollWidth <= box.clientWidth + 1, 'toujours pas de défilement latéral : ' + box.scrollWidth + ' pour ' + box.clientWidth);
        Array.from(box.querySelectorAll('td.is-r, td.cg-lk, td.cg-rate')).forEach(td => assertTrue(td.scrollWidth <= td.clientWidth + 1, 'montant coupé : ' + norm(td.textContent)));
        Array.from(box.querySelectorAll('td.cg-who, .cg-wm')).forEach(el => assertTrue(el.scrollWidth <= el.clientWidth + 1, 'la cellule du nom ne déborde pas (le N° OPE et les pastilles passent à la ligne, rien n\'est caché : un clic sur une pastille ne la fait pas défiler) : ' + norm(el.textContent).slice(0, 40)));
        Array.from(box.querySelectorAll('.cg-wh .cg-chev')).forEach(chev => {
          assertEqual(getComputedStyle(chev).flexShrink, '0', 'le chevron ne rétrécit jamais (un nom long et des pastilles ne l\'écrasent pas)');
          assertTrue(chev.getBoundingClientRect().width >= 13, 'chevron entier : ' + chev.getBoundingClientRect().width + ' px');
        });
      }, ['../css/fonts.css', '../style.css', '../kanban.css', '../css/controle-gestion.css']);
      unloadPage();
    });

    it('le panneau « Anomalies » est un composant réutilisable : il rend les groupes qu\'on lui donne, sans rien savoir de la vue (la vue Structure le reprendra)', function () {
      const groups = [{ label: 'Projets', items: [{ key: 'missing', label: 'Absent', glyph: '✕', tone: 'bad', count: 3, help: 'aide' }, { key: 'confirm', label: 'À confirmer', glyph: '?', tone: 'warn', count: 0 }] }];
      const html = window.AnomaliesPanel.popHtml({ groups, selected: new Set(['missing']), shown: 1, noun: ['dossier', 'dossiers'] });
      const host = document.createElement('div'); host.innerHTML = html;
      assertEqual(host.querySelectorAll('[data-cg-afilter]').length, 2);
      assertEqual(host.querySelector('[data-cg-afilter="missing"]').getAttribute('aria-checked'), 'true');
      assertEqual(host.querySelector('[data-cg-afilter="confirm"]').classList.contains('is-zero'), true);
      assertIncludes(norm(host.querySelector('.cg-apf').textContent), 'Voir 1 dossier');
      assertTrue(!!host.querySelector('[data-cg-aclear]') && !!host.querySelector('[data-cg-aclose]'));
      const tags = document.createElement('div'); tags.innerHTML = window.AnomaliesPanel.tagsHtml(groups, new Set(['missing']));
      assertEqual(tags.querySelectorAll('.cg-tag').length, 1); assertEqual(tags.querySelector('[data-cg-aun]').getAttribute('data-cg-aun'), 'missing');
      assertEqual(norm(new DOMParser().parseFromString(window.AnomaliesPanel.buttonHtml({ selected: new Set(), flagged: 7, open: false }), 'text/html').body.textContent), 'Anomalies 7');
      assertEqual(norm(new DOMParser().parseFromString(window.AnomaliesPanel.buttonHtml({ selected: new Set(['x', 'y']), flagged: 7, open: true }), 'text/html').body.textContent), 'Anomalies 2');
    });

    it('le lien « Ouvrir le contrôle de gestion » de l\'onglet Écarts des alertes ouvre la page et ferme le tiroir ; « ← Dashboard » revient', async function () {
      await loadPage();
      byId('view-controle-gestion').classList.add('hidden'); byId('view-dashboard').classList.remove('hidden');
      window.renderDashboard();
      await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
      const original = CG().open;
      let opened = 0;
      CG().open = () => { opened += 1; return Promise.resolve(); };
      try {
        click(byId('db-alerts-btn'));
        click(byId('db-alerts').querySelector('[data-db-alert-tab="ecart"]'));
        click(byId('db-alerts').querySelector('[data-db-control-open]'));
        assertEqual(opened, 1, 'la page s\'ouvre');
        assertEqual(byId('db-alerts').hidden, true, 'le tiroir se ferme');
      } finally { CG().open = original; }
      await CG().open();
      assertEqual(byId('cg-root').querySelector('[data-cg-back]'), null, 'plus de bouton « ← Dashboard » : le sous-header (Dashboard | Import UB Invest | Contrôle de gestion) ramène au Dashboard');
      CG().back(); // la fonction de retour reste disponible
      assertEqual(byId('view-dashboard').classList.contains('hidden'), false);
      assertEqual(byId('view-controle-gestion').classList.contains('hidden'), true);
      byId('view-dashboard').classList.add('hidden');
      unloadPage();
    });

    it('« Lecture impossible » ne laisse pas dans une impasse : le bouton « Réessayer » relit les données et la page revient (zéro impasse)', async function () {
      await loadPage();
      const real = P().loadExpenses;
      let fail = true;
      P().loadExpenses = async function () { if (fail) throw new Error('réseau coupé'); return real.apply(this, arguments); };
      try {
        await CG().open();
        assertIncludes(norm(byId('cg-root').textContent), 'Lecture impossible : réseau coupé');
        const retry = byId('cg-root').querySelector('[role="alert"] [data-cg-retry]');
        assertTrue(!!retry && /Réessayer/.test(retry.textContent), 'le message porte le bouton qui règle le problème');
        fail = false;
        click(retry);
        await waitFor(() => CG().state.status === 'ready' && !!byId('cg-tbl') && !!byId('cg-tbl').querySelector('tr.cg-prog'), 'la page est revenue');
        assertEqual(byId('cg-root').querySelector('[role="alert"]'), null);
      } finally { P().loadExpenses = real; }
      unloadPage();
    });

    it('sans montant UB Invest dans Lignes_OPE : un message clair, aucun tableau, aucun bouton Anomalies, aucune erreur', async function () {
      await loadPage({ Lignes_OPE: [{ id: 1, N_OPE: 'OPE-A' }] }, { noTable: true });
      assertIncludes(byId('cg-root').textContent, 'Aucun montant UB Invest');
      assertEqual(byId('cg-tbl'), null);
      assertEqual(anomalyBtn(), null);
      unloadPage();
    });
  });

  // ===========================================================================================================
  // Totaux d'UB Invest saisis à la main (demande d'Antoine du 04/12/2026 : « un champ libre pour rentrer le total attribué par année tel que je le vois sur UB Invest »)
  describe('Contrôle de gestion — totaux attribués par année : calculés et saisis (règles pures)', function () {
    it('le total de chaque année vient des lignes OPE (Attribue_<année>) et des projets (2023-2026) du financeur choisi ; 2022 n\'a pas d\'équivalent dans Projets', function () {
      const years = run({ lignes: withIdex() }).totals.years;
      // Audit C2 (17/12/2026) : toutes les années du programme (2022 à 2030) ont leur ligne ; 2027 à 2029 ont un budget de fiche (zéro ici), 2022 et 2030 n'en ont pas de colonne.
      assertDeepEqual(Object.keys(years).map(Number), window.CoreYears.list());
      assertDeepEqual([2022, 2023, 2024, 2025, 2026].map(year => years[year].o), [0, 190000, 420000, 490000, 0], 'OPE, sans l\'OPE Idex');
      assertDeepEqual([2022, 2023, 2024, 2025, 2026].map(year => years[year].p), [null, 150000, 380000, 300000, 380000], 'Projets : 2022 absent, projet sans ligne OPE compris');
      assertDeepEqual([2027, 2028, 2029, 2030].map(year => [years[year].o, years[year].p]), [[0, 0], [0, 0], [0, 0], [0, null]], 'les années à venir : rien de saisi, et 2030 n\'a pas de budget de fiche');
      const both = run({ lignes: withIdex(), bailleur: { innovations: true, idex: true } }).totals.years;
      assertEqual(both[2025].o, 535000, 'avec l\'OPE Idex : +45 000');
      assertEqual(both[2026].o, 45000);
    });

    it('un montant se lit comme on le tape : espaces, virgule des centimes, points de milliers, signe euro ; vide = rien ; du texte = refusé', function () {
      const read = G().parseAmount;
      assertEqual(read('1 250 000'), 1250000); assertEqual(read('1 250 000 €'), 1250000); assertEqual(read('1250000'), 1250000);
      assertEqual(read('1 250 000,50'), 1250000.5); assertEqual(read('1.250.000'), 1250000); assertEqual(read('1.250,5'), 1250.5); assertEqual(read('1,250.50'), 1250.5);
      assertEqual(read('1.234'), 1234, 'un point suivi de trois chiffres = séparateur de milliers');
      assertEqual(read('12,5'), 12.5); assertEqual(read('0'), 0); assertEqual(read('-500'), -500);
      assertEqual(read(''), null); assertEqual(read('   '), null); assertEqual(read(null), null);
      ['abc', '12a', '1.2345', '12.5.3', '1,2,3', '12 €uros 3'].forEach(text => assertTrue(Number.isNaN(read(text)), `« ${text} » est refusé`));
    });

    it('ce qui est lu dans Grist est nettoyé : JSON abîmé, autre financeur, montants non numériques écartés', function () {
      assertDeepEqual(G().cleanUbTotals('{"inn":{"2023":190000,"2024":"400000"},"idex":{"2025":10}}'), { inn: { 2023: 190000, 2024: 400000 }, idex: { 2025: 10 } });
      assertDeepEqual(G().cleanUbTotals('pas du json'), { inn: {}, idex: {} });
      assertDeepEqual(G().cleanUbTotals(''), { inn: {}, idex: {} });
      assertDeepEqual(G().cleanUbTotals({ inn: { 2023: 'x', 2024: null, 2025: '', '20x': 5, 2026: 0 }, autre: { 2023: 1 } }), { inn: { 2026: 0 }, idex: {} });
      assertEqual(G().hasUbTotals({ inn: {}, idex: {} }), false); assertEqual(G().hasUbTotals({ inn: {}, idex: { 2025: 0 } }), true, '0 est une saisie');
    });

    it('la comparaison donne, année par année, UB Invest − OPE et UB Invest − Projets ; le total ne porte que sur les années saisies ; « les deux » additionne', function () {
      const model = run();
      const cmp = G().compareUb(model, { inn: { 2023: 190000, 2024: 400000 }, idex: {} }, 'inn');
      const by = year => cmp.rows.find(row => row.year === year);
      assertEqual(cmp.rows.length, window.CoreYears.list().length); assertEqual(cmp.entered, 2);
      assertEqual(by(2022).ub, null); assertEqual(by(2022).eo, null); assertEqual(by(2022).differs, false, 'rien saisi : rien à comparer');
      assertEqual(by(2023).eo, 0, 'UB Invest = OPE'); assertEqual(by(2023).ep, 40000, 'mais 40 000 de plus que Projets'); assertEqual(by(2023).differs, true);
      assertEqual(by(2024).eo, -20000); assertEqual(by(2024).ep, 20000);
      assertEqual(cmp.differing, 2);
      assertDeepEqual([cmp.total.ub, cmp.total.o, cmp.total.eo, cmp.total.p, cmp.total.ep], [590000, 610000, -20000, 530000, 60000]);
      const only2022 = G().compareUb(model, { inn: { 2022: 0 }, idex: {} }, 'inn');
      assertEqual(only2022.rows[0].eo, 0); assertEqual(only2022.rows[0].ep, null, '2022 : pas de total Projets'); assertEqual(only2022.differing, 0, '0 saisi et 0 calculé : concorde');
      assertEqual(G().compareUb(model, { inn: {}, idex: {} }, 'inn').total, null);
      const both = G().compareUb(model, { inn: { 2024: 100 }, idex: { 2024: 50, 2025: 5 } }, 'both');
      assertEqual(both.rows.find(row => row.year === 2024).ub, 150); assertEqual(both.rows.find(row => row.year === 2025).ub, 5, 'une seule saisie : elle compte seule'); assertEqual(both.rows.find(row => row.year === 2023).ub, null);
      assertEqual(G().compareUb(model, { inn: { 2024: 100 }, idex: { 2024: 50 } }, 'idex').rows.find(row => row.year === 2024).ub, 50, 'Idex lit ses propres saisies');
    });
  });

  describe('Page Contrôle de gestion — comparer à UB Invest (bulle de la légende du tableau)', function () {
    const ubBtn = () => byId('cg-root').querySelector('[data-cg-ub-toggle]');
    const ubIn = year => (byId('cg-ub') ? byId('cg-ub').querySelector(`[data-cg-ub-input="${year}"]`) : null);
    const typeIn = (input, text) => { input.value = text; input.dispatchEvent(new Event('change', { bubbles: true })); };
    const rowOf = year => norm(byId('cg-ub').querySelector(`[data-cg-ub-year="${year}"]`).textContent);
    const prefsWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget');
    const openBubble = () => { click(ubBtn()); assertTrue(!!byId('cg-ub'), 'bulle ouverte'); };

    it('un bouton dans la légende du tableau (aucune ligne ajoutée) ouvre une bulle : une ligne par année, un champ libre pour le total d\'UB Invest', async function () {
      await loadPage();
      assertEqual(norm(ubBtn().textContent), 'Comparer à UB Invest');
      assertTrue(!!ubBtn().closest('.cg-capr') && !!ubBtn().closest('.cg-capw'), 'à droite de la légende du tableau');
      assertEqual(byId('cg-ub'), null, 'fermée par défaut');
      assertEqual(ubBtn().getAttribute('aria-expanded'), 'false');
      openBubble();
      assertEqual(ubBtn().getAttribute('aria-expanded'), 'true');
      assertDeepEqual(Array.from(byId('cg-ub').querySelectorAll('[data-cg-ub-input]')).map(input => input.getAttribute('data-cg-ub-input')), window.CoreYears.list().map(String));
      assertIncludes(norm(byId('cg-ub').textContent), 'UB Invest (à saisir)');
      assertIncludes(norm(byId('cg-ub').textContent), 'InnovationS');
      assertIncludes(rowOf(2024), '420 000', 'le total OPE calculé de l\'année est déjà là');
      assertIncludes(rowOf(2024), '380 000', 'et le total Projets');
      assertTrue(Array.from(byId('cg-ub').querySelectorAll('input')).every(input => input.getAttribute('aria-label')), 'chaque champ est nommé');
      unloadPage();
    });

    it('saisir un total l\'enregistre, compare à l\'OPE et aux Projets sans redessiner le champ, et résume l\'état sur le bouton ; vider le champ retire la comparaison', async function () {
      await loadPage();
      openBubble();
      const input = ubIn(2023);
      typeIn(input, '190 000');
      assertEqual(P().getUbTotals().inn[2023], 190000);
      assertEqual(ubIn(2023), input, 'le champ n\'est pas recréé : on peut enchaîner avec Tab');
      assertEqual(input.value, '190 000');
      assertIncludes(rowOf(2023), '+40 000 €', 'UB Invest − Projets (150 000)');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : 1 année en écart');
      assertTrue(ubBtn().classList.contains('is-diff'));
      typeIn(ubIn(2024), '400000,00 €');
      assertEqual(P().getUbTotals().inn[2024], 400000);
      assertIncludes(rowOf(2024), '−20 000 €', 'UB Invest − OPE');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : 2 années en écart');
      assertIncludes(norm(byId('cg-ub').querySelector('[data-cg-ub-total]').textContent), '590 000', 'total des années saisies');
      typeIn(ubIn(2023), ''); typeIn(ubIn(2024), '');
      assertDeepEqual(P().getUbTotals().inn, {}, 'champ vidé = saisie retirée');
      assertEqual(norm(ubBtn().textContent), 'Comparer à UB Invest');
      typeIn(ubIn(2022), '0');
      assertEqual(P().getUbTotals().inn[2022], 0, '0 est une vraie saisie');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : concorde');
      assertTrue(ubBtn().classList.contains('is-ok'));
      unloadPage();
    });

    it('un montant incompréhensible est signalé sur le champ et n\'est pas enregistré', async function () {
      await loadPage();
      openBubble();
      typeIn(ubIn(2025), '1 200 000');
      typeIn(ubIn(2025), 'beaucoup');
      assertTrue(ubIn(2025).classList.contains('is-bad')); assertEqual(ubIn(2025).getAttribute('aria-invalid'), 'true');
      assertIncludes(ubIn(2025).title, 'Montant non reconnu');
      assertEqual(P().getUbTotals().inn[2025], 1200000, 'la saisie précédente reste');
      ubIn(2025).dispatchEvent(new Event('input', { bubbles: true }));
      assertEqual(ubIn(2025).classList.contains('is-bad'), false, 'la marque disparaît dès qu\'on retape');
      unloadPage();
    });

    it('les totaux sont retenus par personne dans Preferences_Widget (Dash_ub_totaux), rien d\'autre n\'est écrit ; ils sont réappliqués à la réouverture', async function () {
      await loadPage();
      await window.loadKanbanUserPreferences();
      await window.loadDashboardUserPreferences();
      window.__TEST_CALLS__.length = 0;
      openBubble();
      typeIn(ubIn(2024), '400 000');
      await P().savePreferences();
      assertEqual(prefsWrites().slice(-1)[0].fields.Dash_ub_totaux, '{"inn":{"2024":400000},"idex":{}}');
      typeIn(ubIn(2024), '');
      await P().savePreferences();
      assertEqual(prefsWrites().slice(-1)[0].fields.Dash_ub_totaux, '', 'plus rien de saisi : colonne vide');
      typeIn(ubIn(2024), '400000');
      await P().savePreferences();
      const others = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || '') && call.table !== 'Preferences_Widget');
      assertEqual(others.length, 0, 'aucune donnée du projet n\'est touchée');
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Dash_ub_totaux: ['{"inn":{"2024":400000},"idex":{"2025":10},"x":1}'] });
      try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* ignore */ }
      P().resetState(); P().resetPrefsRow();
      await window.loadDashboardUserPreferences();
      assertDeepEqual(P().getUbTotals(), { inn: { 2024: 400000 }, idex: { 2025: 10 } });
      unloadPage();
    });

    it('chaque financeur a ses propres saisies : la bascule du bandeau les échange sans fermer la bulle ; « Les deux » les additionne et ne les laisse pas modifier', async function () {
      await loadPage();
      P().setUbTotal('inn', 2024, 400000); P().setUbTotal('idex', 2025, 100);
      CG().refresh();
      openBubble();
      assertEqual(ubIn(2024).value, '400 000'); assertEqual(ubIn(2025).value, '');
      click(byId('cg-root').querySelector('[data-subnav-fin="idex"]'));
      assertTrue(!!byId('cg-ub'), 'la bulle reste ouverte');
      assertEqual(ubIn(2024).value, ''); assertEqual(ubIn(2025).value, '100'); assertIncludes(norm(byId('cg-ub').textContent), 'Idex');
      typeIn(ubIn(2026), '45 000');
      assertDeepEqual(P().getUbTotals().idex, { 2025: 100, 2026: 45000 }); assertDeepEqual(P().getUbTotals().inn, { 2024: 400000 });
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertTrue(Array.from(byId('cg-ub').querySelectorAll('input')).every(input => input.disabled), 'en « les deux » on ne saisit pas');
      assertEqual(ubIn(2024).value, '400 000'); assertEqual(ubIn(2025).value, '100'); assertEqual(ubIn(2026).value, '45 000');
      assertIncludes(norm(byId('cg-ub').textContent), 'additionne');
      unloadPage();
    });

    it('Échap, « Fermer » et un clic ailleurs referment la bulle ; un clic sur une ligne du tableau la ferme ET ouvre la ligne', async function () {
      await loadPage();
      openBubble();
      ubIn(2024).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(byId('cg-ub'), null, 'Échap'); assertEqual(ubBtn().getAttribute('aria-expanded'), 'false');
      openBubble();
      click(byId('cg-ub').querySelector('[data-cg-ub-close]'));
      assertEqual(byId('cg-ub'), null, '« Fermer »');
      openBubble();
      click(ubBtn());
      assertEqual(byId('cg-ub'), null, 'le bouton rebascule');
      openBubble();
      const row = byId('cg-tbl').querySelector('tr.cg-main');
      click(row);
      assertEqual(byId('cg-ub'), null, 'clic ailleurs');
      assertEqual(row.getAttribute('aria-expanded'), 'true', 'la ligne cliquée s\'est bien ouverte');
      assertEqual(row.nextElementSibling.hidden, false);
      unloadPage();
    });

    it('sans montant UB Invest dans Lignes_OPE : pas de bouton (rien à comparer)', async function () {
      await loadPage({ Lignes_OPE: [{ id: 1, N_OPE: 'OPE-A' }] }, { noTable: true });
      assertEqual(ubBtn(), null);
      unloadPage();
    });
  });
  // Doublons de Projets (point 14, 07/12/2026) — Antoine : « pourquoi un onglet Doublons ? dans les outils existants » : une anomalie sur la ligne, « Fusionner… » sur place.
  describe('Page Contrôle de gestion — doublons de Projets sur la ligne de l\'OPE', function () {
    const schemaOf = rows => {
      const cols = { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] };
      Object.keys(columnar(rows)).filter(col => col !== 'id').forEach(col => { cols.id.push(cols.id.length + 1); cols.parentId.push(1); cols.colId.push(col); cols.type.push(col === 'Programme' ? 'Ref:Programmes' : (col === 'Ligne_OPE' ? 'RefList:Lignes_OPE' : (/^c20\d\d_/.test(col) ? 'Numeric' : 'Text'))); cols.widgetOptions.push(''); cols.description.push(''); });
      window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
      window.__mockSetTable('_grist_Tables_column', cols);
    };
    const withTwin = () => PROJETS().concat([proj(11, 'ALPHA', { Ligne_OPE: ['L', 1], c2024_M10_Fonctionnement: 150000, c2025_M30_Personnel: 150000 })]); // ALPHA existe deux fois, même OPE, mêmes montants
    const rowOfOpe = code => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => row.querySelector('.cg-code').textContent.includes(code));

    it('la barre n\'a pas d\'entrée « Doublons » ; la ligne de l\'OPE portée par deux fois le même projet a la pastille « Doublon », son détail dit avec qui, « Fusionner… » ouvre la fusion', async function () {
      window.DuplicatesUI._reset();
      schemaOf(withTwin());
      await loadPage({ Projets: withTwin(), Notifications: [], Historique_Suppressions: [] });
      schemaOf(withTwin()); // loadPage a remis un schéma vide : on remet celui du jeu d'essai avant la lecture des doublons
      window.DuplicatesUI._reset();
      try {
        CG().refresh();
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'pastille « Doublon » sur la ligne OPE-A');
        assertEqual(Array.from(byId('cg-root').querySelectorAll('.cg-top [data-cg-view]')).map(button => button.getAttribute('data-cg-view')).join(','), 'montants,structure', 'aucune entrée « Doublons » dans la barre');
        assertEqual(norm(rowOfOpe('OPE-A').querySelector('.dup-flag').textContent), 'Doublon');
        assertEqual(rowOfOpe('OPE-B').querySelector('.dup-flag'), null, 'une OPE sans doublon n\'a pas de pastille');
        const row = rowOfOpe('OPE-A');
        click(row);
        const detail = row.nextElementSibling;
        const text = norm(detail.textContent);
        assertTrue(text.includes('Doublon') && text.includes('#11') && text.includes('#1'), text);
        const merge = detail.querySelector('[data-dup-open]');
        assertTrue(!!merge && norm(merge.textContent) === 'Fusionner…', 'bouton « Fusionner… » dans le détail');
        click(merge);
        await waitFor(() => !!document.querySelector('#dup-layer .dup-dlg'), 'fenêtre de fusion');
        assertTrue(norm(document.querySelector('#dup-layer .dup-dlg h3').textContent).includes('Fusionner ALPHA'));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); unloadPage(); }
    });

    it('« Pas un doublon » dans le détail de la ligne : la pastille disparaît du contrôle sans ouvrir la fenêtre, le choix est retenu (historique, « écarté ») et se défait avec Ctrl+Z', async function () {
      window.DuplicatesUI._reset();
      schemaOf(withTwin());
      await loadPage({ Projets: withTwin(), Notifications: [], Historique_Suppressions: [] });
      schemaOf(withTwin());
      window.DuplicatesUI._reset();
      try {
        CG().refresh();
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'pastille « Doublon » sur la ligne OPE-A');
        byId('view-controle-gestion').classList.remove('hidden'); // la page est à l'écran : c'est elle qui se redessine quand les doublons changent
        const row = rowOfOpe('OPE-A');
        click(row);
        const dismiss = row.nextElementSibling.querySelector('[data-dup-dismiss]');
        assertTrue(!!dismiss && norm(dismiss.textContent) === 'Pas un doublon', 'le bouton est dans le détail, à côté de « Fusionner… »');
        click(dismiss);
        await waitFor(() => !!rowOfOpe('OPE-A') && !rowOfOpe('OPE-A').querySelector('.dup-flag'), 'la pastille disparaît');
        assertEqual(document.querySelector('#dup-layer .dup-dlg'), null, 'aucune fenêtre');
        const history = await window.grist.docApi.fetchTable('Historique_Suppressions');
        assertEqual(history.Motif.join(','), 'écarté');
        assertEqual(JSON.parse(history.Modifs[0]).ids.slice().sort((a, b) => a - b).join(','), '1,11', 'pour ce groupe de lignes');
        assertFalse(!!(rowOfOpe('OPE-A').nextElementSibling && rowOfOpe('OPE-A').nextElementSibling.querySelector('[data-dup-open]')), 'plus de « Fusionner… »');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'Ctrl+Z ramène la pastille');
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); unloadPage(); }
    });
  });

  // ===========================================================================================================
  // Hiérarchie parent / fils dans la vue Montants (Antoine, 10/12/2026 : la vue Structure est juste ; la vue Montants montrait « Poste CHACCO INPulse » et « Poste Chargé d'accompagnement… », fils de « Pilotage RH DIPE »,
  // comme des projets à part, « sans OPE » et en orange, sans rien qui dise de qui ils dépendent : « parent, puis ses fils en retrait avec « rattaché à … » »). AFFICHAGE SEULEMENT : comment compter le montant d'un fils sous l'OPE
  // de son parent est une règle de calcul à valider par le fil expert puis par Antoine, donc ni les montants, ni les totaux, ni les anomalies ne bougent.
  const PROGRAMMES_2 = [{ id: 1, Programme: 'P1' }, { id: 2, Programme: 'P2' }];
  const KIN_LIGNES = () => [
    ope(10, 'OPE-M', { Montant_attribue: 300000, Consomme_AE: 100000, totalCPConsomme: 100000, Disponible_AE: 200000, Disponible_CP: 200000 }),
    ope(11, 'OPE-F2', { Montant_attribue: 50000, Consomme_AE: 20000, totalCPConsomme: 20000, Disponible_AE: 30000, Disponible_CP: 30000 }),
    ope(12, 'OPE-B1', { Montant_attribue: 10000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 9000, Disponible_CP: 9000 }),
    ope(13, 'OPE-B2', { Montant_attribue: 10000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 9000, Disponible_CP: 9000 })
  ];
  // MERE porte l'OPE ; FILS1 n'a pas d'OPE (budget saisi) ; FILS2 a la sienne ; PETIT est le fils de FILS1 (deux niveaux) ; AUTRE est un fils d'un autre programme ; B1 et B2 se disent parent l'un de l'autre ;
  // REATTR partage l'OPE de MERE (une réattribution : même ligne, donc rien à ranger).
  const KIN_PROJETS = () => [
    proj(20, 'MERE', { Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 300000 }),
    proj(21, 'FILS1', { Projet_Parent_le_cas_echeant_: 20, c2026_M10_Fonctionnement: 45000 }),
    proj(22, 'FILS2', { Projet_Parent_le_cas_echeant_: 20, Ligne_OPE: ['L', 11], c2026_M10_Fonctionnement: 50000 }),
    proj(23, 'PETIT', { Projet_Parent_le_cas_echeant_: 21, c2026_M10_Fonctionnement: 10000 }),
    proj(24, 'AUTRE', { Projet_Parent_le_cas_echeant_: 20, Programme: 2, c2026_M10_Fonctionnement: 7000 }),
    proj(25, 'BOUCLE1', { Projet_Parent_le_cas_echeant_: 26, Ligne_OPE: ['L', 12], c2026_M10_Fonctionnement: 10000 }),
    proj(26, 'BOUCLE2', { Projet_Parent_le_cas_echeant_: 25, Ligne_OPE: ['L', 13], c2026_M10_Fonctionnement: 10000 }),
    proj(27, 'REATTR', { Projet_Parent_le_cas_echeant_: 20, Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 0 })
  ];
  const kinCompute = (extra) => {
    const input = Object.assign({ projets: KIN_PROJETS(), lignes: KIN_LIGNES(), depenses: [], grands: [], financeurs: null, bailleur: {} }, extra);
    const dataset = L().buildDataset({ projets: input.projets, programmes: PROGRAMMES_2, lignes: input.lignes, depenses: input.depenses, grandsProgrammes: input.grands, financeurs: input.financeurs });
    return G().compute({ dataset, lignes: input.lignes, grands: input.grands, depenses: input.depenses, financeurs: input.financeurs, bailleur: input.bailleur });
  };
  const unitOfProject = (result, acronyme) => result.units.find(unit => unit.projects[0] && unit.projects[0].acronyme === acronyme);

  describe('Contrôle de gestion — Montants : un fils se range sous son parent, « rattaché à … » (règles pures, affichage seulement)', function () {
    it('chaque unité dit de qui elle dépend (le parent, même sans ligne à lui) et quelle unité le porte ; le parent, une chaîne qui boucle et une réattribution sur la même OPE ne disent rien', function () {
      const result = kinCompute();
      const mere = unitOfProject(result, 'MERE'), fils1 = unitOfProject(result, 'FILS1'), fils2 = unitOfProject(result, 'FILS2'), petit = unitOfProject(result, 'PETIT'), autre = unitOfProject(result, 'AUTRE');
      assertEqual(mere.mother, null, 'le parent n\'est rattaché à rien');
      assertDeepEqual(fils1.mother, { id: 20, label: 'MERE' }); assertEqual(fils1.motherUnitId, mere.id, 'FILS1 (sans OPE) est porté par l\'unité de MERE');
      assertDeepEqual(fils2.mother, { id: 20, label: 'MERE' }); assertEqual(fils2.motherUnitId, mere.id, 'FILS2 (OPE à lui) aussi');
      assertDeepEqual(petit.mother, { id: 21, label: 'FILS1' }); assertEqual(petit.motherUnitId, fils1.id, 'un petit-fils dépend de son parent immédiat');
      assertEqual(autre.mother.label, 'MERE'); assertEqual(autre.motherUnitId, mere.id, 'même un fils d\'un autre programme sait de qui il dépend');
      assertEqual(mere.projects.map(project => project.acronyme).sort().join(','), 'MERE,REATTR', 'garde-fou : la réattribution est dans la MÊME unité que son parent');
      assertTrue(result.units.every(unit => unit !== mere || !unit.mother), 'une unité qui contient déjà le parent et le fils ne se range pas sous elle-même');
      assertTrue(!!unitOfProject(result, 'BOUCLE1').mother && !!unitOfProject(result, 'BOUCLE2').mother, 'la chaîne qui boucle garde son libellé, sans planter');
    });

    it('une réattribution (le fils) sur la MÊME OPE que son parent : l\'unité n\'est pas « rattachée » à elle-même, même quand c\'est le fils qu\'elle affiche en premier (le plus gros budget)', function () {
      const projets = [proj(30, 'PARENT', { Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 100000 }), proj(31, 'REATT', { Projet_Parent_le_cas_echeant_: 30, Ligne_OPE: ['L', 10], c2025_M10_Fonctionnement: 500000 })];
      const result = kinCompute({ projets, lignes: KIN_LIGNES().slice(0, 1) });
      assertEqual(result.units.length, 1, 'une seule ligne : une OPE');
      assertEqual(result.units[0].projects[0].acronyme, 'REATT', 'garde-fou : c\'est le fils que la ligne affiche en premier');
      assertEqual(result.units[0].mother, null, 'son parent est déjà dans la ligne : rien à dire');
      assertEqual(result.units[0].motherUnitId, '');
    });

    it('rien ne change que l\'ordre : mêmes unités, mêmes montants et mêmes anomalies avec ou sans rangement, totaux de chaque programme identiques', function () {
      const result = kinCompute();
      const groups = G().groupByProgramme(result.units);
      const flat = G().groupByProgramme(result.units.map(unit => Object.assign({}, unit, { motherUnitId: '' }))); // la même liste, sans rangement
      assertEqual(groups.length, flat.length);
      groups.forEach((group, index) => {
        assertEqual(group.name, flat[index].name);
        assertDeepEqual(group.units.map(unit => unit.id).sort(), flat[index].units.map(unit => unit.id).sort(), 'les mêmes unités dans le programme ' + group.name);
        assertDeepEqual(group.totals, flat[index].totals, 'les mêmes totaux dans le programme ' + group.name);
        assertEqual(group.flagged, flat[index].flagged, 'le même nombre « à vérifier » dans le programme ' + group.name);
      });
      assertEqual(groups.reduce((n, group) => n + group.units.length, 0), result.units.length, 'aucune unité perdue ni doublée');
      ['attP', 'attO', 'inst', 'ae', 'cp', 'units'].forEach(key => assertEqual(groups.reduce((total, group) => total + group.totals[key], 0), result.totals[key], 'total ' + key));
      assertTrue(unitOfProject(result, 'FILS1').cases.includes('sans-ope'), 'la règle « projet sans OPE » n\'a pas bougé : la question du fils sans OPE est posée à l\'expert, pas tranchée ici');
    });

    it('dans un programme : le parent, puis ses fils en retrait (niveau 1), puis les fils de ses fils (niveau 2) ; un fils d\'un autre programme, ou dont le parent n\'est pas dans la liste, garde sa place sans retrait ; une chaîne qui boucle n\'est jamais rangée', function () {
      const result = kinCompute();
      const p1 = G().groupByProgramme(result.units).find(group => group.name === 'P1');
      const acr = unit => unit.projects[0].acronyme, at = name => p1.units.findIndex(unit => acr(unit) === name);
      assertEqual(p1.depth.get(unitOfProject(result, 'MERE').id), 0);
      assertEqual(p1.depth.get(unitOfProject(result, 'FILS1').id), 1); assertEqual(p1.depth.get(unitOfProject(result, 'FILS2').id), 1);
      assertEqual(p1.depth.get(unitOfProject(result, 'PETIT').id), 2);
      assertEqual(at('FILS1'), at('MERE') + 1, 'le premier fils suit immédiatement son parent');
      assertEqual(at('PETIT'), at('FILS1') + 1, 'le petit-fils suit immédiatement son parent');
      assertTrue(at('FILS2') > at('PETIT') && at('FILS2') < at('MERE') + 4, 'tous les descendants sont groupés sous le parent : ' + p1.units.map(acr).join(' > '));
      const p2 = G().groupByProgramme(result.units).find(group => group.name === 'P2');
      assertEqual(p2.depth.get(unitOfProject(result, 'AUTRE').id), 0, 'un fils d\'un autre programme n\'est pas déplacé : il garde son programme, ses totaux et sa place');
      assertEqual(p1.depth.get(unitOfProject(result, 'BOUCLE1').id), 0); assertEqual(p1.depth.get(unitOfProject(result, 'BOUCLE2').id), 0);
      // Parent filtré (seuls les fils restent dans la liste) : chacun garde sa place, sans retrait.
      const kidsOnly = G().groupByProgramme(result.units.filter(unit => unit.mother && unit.projects[0].acronyme !== 'AUTRE')).find(group => group.name === 'P1');
      assertTrue(kidsOnly.units.some(unit => acr(unit) === 'FILS1'), 'garde-fou : les fils sont dans la liste filtrée');
      assertTrue(Array.from(kidsOnly.depth.values()).filter(depth => depth > 0).length === 1 && kidsOnly.depth.get(unitOfProject(result, 'PETIT').id) === 1, 'sans leur parent, FILS1 et FILS2 ne sont pas en retrait ; PETIT reste sous FILS1 qui est dans la liste');
    });
  });

  describe('Page Contrôle de gestion — Montants : la même hiérarchie que Structure (parent, puis ses fils en retrait avec « rattaché à … »)', function () {
    const kidsOf = () => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main'));
    const nameOf = row => { const ref = row.querySelector('.cg-pn .cg-ref'); return ref ? norm(ref.textContent) : ''; };
    const motherTag = row => row.querySelector('.cg-att');

    it('sous le parent : ses fils en retrait, chacun avec « rattaché à <parent> » cliquable ; aucune ligne « rattaché à » sans lien ; les lignes sans parent n\'en portent pas', async function () {
      await loadPage({ Projets: KIN_PROJETS(), Programmes: PROGRAMMES_2, Lignes_OPE: KIN_LIGNES() });
      const rows = kidsOf(), names = rows.map(nameOf);
      const at = name => names.indexOf(name);
      assertTrue(at('MERE') >= 0 && at('FILS1') >= 0, 'garde-fou : les lignes du jeu sont affichées : ' + names.join(' | '));
      assertEqual(at('FILS1'), at('MERE') + 1, 'FILS1 est la ligne juste sous MERE');
      assertEqual(at('PETIT'), at('FILS1') + 1, 'PETIT juste sous FILS1');
      assertTrue(at('FILS2') === at('MERE') + 3, 'FILS2 (qui a sa propre OPE) est aussi rangé sous MERE : ' + names.join(' | '));
      const kid = name => rows[at(name)];
      assertTrue(kid('FILS1').classList.contains('cg-kid-1') && kid('FILS2').classList.contains('cg-kid-1'), 'les fils sont en retrait');
      assertTrue(kid('PETIT').classList.contains('cg-kid-2'), 'le petit-fils est en retrait de deux crans');
      assertEqual(kid('MERE').classList.contains('cg-kid'), false, 'le parent n\'est pas en retrait');
      assertEqual(motherTag(kid('MERE')), null, 'le parent ne dit rien (même avec une réattribution sur son OPE)');
      [['FILS1', 'MERE', 20], ['FILS2', 'MERE', 20], ['PETIT', 'FILS1', 21]].forEach(([name, parent, id]) => {
        const tag = motherTag(kid(name));
        assertTrue(!!tag, name + ' dit de qui il dépend');
        assertEqual(norm(tag.textContent), 'rattaché à ' + parent);
        const ref = tag.querySelector('button.cg-ref');
        assertTrue(!!ref && ref.getAttribute('data-cg-project') === String(id), name + ' : le parent est cliquable (ouvre sa fiche)');
      });
      // Les mêmes chiffres qu'avant : le fils garde son « sans OPE » et son montant, la ligne Total ne bouge pas.
      assertEqual(signed(cellsOf(kid('FILS1'))[1]), 45000);
      assertIncludes(norm(kid('FILS1').textContent), 'sans OPE');
      const total = byId('cg-tbl').querySelector('tr.cg-tot');
      assertEqual(signed(cellsOf(total)[1]), rows.reduce((sum, row) => sum + (signed(cellsOf(row)[1]) || 0), 0), 'la ligne Total additionne les mêmes lignes qu\'avant');
      unloadPage();
    });

    it('un fils d\'un autre programme garde son programme sans retrait mais dit de qui il dépend ; filtré sans son parent, un fils reste à sa place avec son « rattaché à »', async function () {
      await loadPage({ Projets: KIN_PROJETS(), Programmes: PROGRAMMES_2, Lignes_OPE: KIN_LIGNES() });
      const autre = rowOfProject('AUTRE');
      assertTrue(!!autre, 'garde-fou : AUTRE est affichée');
      assertEqual(autre.classList.contains('cg-kid'), false, 'pas rangé dans le programme de son parent');
      assertEqual(norm(motherTag(autre).textContent), 'rattaché à MERE');
      openPanel();
      click(option('sans-ope')); // seules les lignes « Projet sans OPE » : le parent n'y est plus
      const rows = kidsOf();
      assertEqual(rowOfProject('MERE'), undefined, 'garde-fou : le parent est filtré');
      assertTrue(!!rowOfProject('FILS1') && !rowOfProject('FILS1').classList.contains('cg-kid'), 'sans son parent, FILS1 n\'est pas en retrait : ' + rows.map(row => nameOf(row) + (row.classList.contains('cg-kid') ? ' (retrait)' : '')).join(' | '));
      assertEqual(norm(motherTag(rowOfProject('FILS1')).textContent), 'rattaché à MERE', 'il dit toujours de qui il dépend');
      assertTrue(rowOfProject('PETIT').classList.contains('cg-kid-1'), 'mais PETIT reste sous FILS1, qui est dans la liste');
      unloadPage();
    });
  });

  // ===========================================================================================================
  // Les deux vues lisent les mêmes tables, au même moment (Antoine, 10/12/2026, « 24h de l'innovation mars 2027 » : Structure montrait OPE-2026-0673, Montants disait « Projet sans OPE »).
  // Cause : la vue Structure se recalcule à chaque relecture de Grist (signature de ses tables), le modèle des montants gardait celui de l'ouverture de la page : une écriture faite depuis Structure ou l'import
  // (rattacher, créer, écrire) ne changeait rien dans Montants. Le modèle compare maintenant ses sources à chaque affichage.
  // La lecture « quelles OPE porte ce projet » de la vue Structure est `slotsByProject` (ImportHistoriqueLogic.buildContext, lue par StructureCompareLogic.codesOf) : tous les rangs de la fiche (Ligne_OPE à Ligne_OPE_4).
  describe('Page Contrôle de gestion — Structure et Montants disent la même chose de chaque projet (les OPE qu\'il porte)', function () {
    const IHL = () => window.ImportHistoriqueLogic;
    // Ce que lit la vue Structure : pour chaque projet de Grist, les N° OPE de ses lignes (tous les rangs).
    function structureCodes() {
      const ctx = IHL().buildContext({ projets: window.CoreState.getTable('Projets'), lignes: window.CoreState.getTable('Lignes_OPE'), programmes: window.CoreState.getTable('Programmes') });
      const out = new Map();
      ctx.projects.forEach(project => {
        const codes = (ctx.slotsByProject.get(project.id) || []).flatMap(slot => slot.ids).map(id => ctx.ligneById.get(id)).filter(Boolean).map(ligne => L().opeKey(ligne.N_OPE)).filter(Boolean);
        out.set(project.id, Array.from(new Set(codes)).sort());
      });
      return out;
    }
    // Ce que dit la vue Montants du même projet : les N° OPE des lignes où il figure, et s'il a une ligne « Projet sans OPE ».
    function montantsCodes() {
      const model = CG().state.model, out = new Map();
      model.units.forEach(unit => unit.projects.forEach(project => {
        const item = out.get(project.id) || { codes: new Set(), noLine: false };
        unit.keys.forEach(key => item.codes.add(key)); if (unit.noLine) item.noLine = true;
        out.set(project.id, item);
      }));
      return out;
    }
    // La règle : un projet qui porte une OPE n'est JAMAIS « sans OPE » dans Montants et y retrouve exactement ses OPE ; un projet sans OPE y est « sans OPE » (s'il a un budget) et n'a aucun N° OPE.
    function disagreements() {
      const wrong = [], structure = structureCodes(), montants = montantsCodes();
      structure.forEach((codes, id) => {
        const seen = montants.get(id);
        if (!seen) { if (codes.length) wrong.push(`#${id} : Structure lui voit ${codes.join(' + ')}, Montants ne le montre pas`); return; } // un projet sans budget ni ligne n'a pas de ligne dans Montants (rien à contrôler)
        const label = (CG().state.model.units.find(unit => unit.projects.some(project => project.id === id)) || { projects: [{ label: '#' + id }] }).projects.find(project => project.id === id).label;
        if (codes.length && seen.noLine) wrong.push(`${label} : Structure lui voit ${codes.join(' + ')}, Montants dit « sans OPE »`);
        if (codes.length && codes.join('+') !== Array.from(seen.codes).sort().join('+')) wrong.push(`${label} : Structure ${codes.join(' + ') || '—'} / Montants ${Array.from(seen.codes).sort().join(' + ') || '—'}`);
        if (!codes.length && seen.codes.size) wrong.push(`${label} : Structure ne lui voit aucune OPE, Montants ${Array.from(seen.codes).join(' + ')}`);
      });
      return wrong;
    }
    // Toutes les formes de rattachement que le widget sait écrire (rang 1 à 3, deux lignes, partagée, fils sans ligne, sans ligne), chacune avec son budget SUR LE MÊME RANG que sa ligne.
    const SHAPES_PROJETS = () => [
      proj(1, 'RANG1', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000 }),
      proj(2, 'RANG2SEUL', { Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement_2: 200000 }),
      proj(3, 'DEUXLIGNES', { Ligne_OPE: ['L', 3], Ligne_OPE_3: ['L', 4], c2026_M10_Fonctionnement: 30000, c2026_M10_Fonctionnement_3: 40000 }),
      proj(4, 'PARTAGE-A', { Ligne_OPE: ['L', 5], c2026_M10_Fonctionnement: 25000 }),
      proj(5, 'PARTAGE-B', { Ligne_OPE: ['L', 5], c2026_M10_Fonctionnement: 25000 }),
      proj(6, 'FILS-SANS-LIGNE', { Projet_Parent_le_cas_echeant_: 1, c2026_M10_Fonctionnement: 15000 }),
      proj(7, 'SANS-LIGNE', { c2026_M10_Fonctionnement: 60000 })
    ];
    const SHAPES_LIGNES = () => [1, 2, 3, 4, 5].map(id => ope(id, 'OPE-S' + id, { Montant_attribue: id === 5 ? 50000 : id * 10000 + 90000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 1000, Disponible_CP: 1000 }));

    it('pour chaque projet, quel que soit le rang où la fiche porte sa ligne OPE, Montants retrouve les mêmes OPE que Structure ; « sans OPE » seulement pour un projet qui n\'en a aucune', async function () {
      await loadPage({ Projets: SHAPES_PROJETS(), Lignes_OPE: SHAPES_LIGNES() });
      const structure = structureCodes();
      assertTrue(structure.get(2).length === 1 && structure.get(3).length === 2 && structure.get(7).length === 0, 'garde-fou : Structure voit bien les OPE des rangs 2 et 3 : ' + JSON.stringify(Array.from(structure.entries())));
      assertDeepEqual(disagreements(), [], 'les deux vues disent la même chose de chaque projet');
      const sans = Array.from(CG().state.model.units).filter(unit => unit.noLine).map(unit => unit.projects[0].acronyme).sort();
      assertDeepEqual(sans, ['FILS-SANS-LIGNE', 'SANS-LIGNE'], 'seuls les projets sans aucune ligne OPE sont « sans OPE »');
      unloadPage();
    });

    it('Antoine : un projet « sans OPE » dans Montants reçoit son OPE par une écriture faite depuis la vue Structure : de retour dans Montants, il l\'a, sans rouvrir la page ni toucher au financeur', async function () {
      await loadPage({ Projets: SHAPES_PROJETS(), Lignes_OPE: SHAPES_LIGNES() });
      assertDeepEqual(CG().state.model.units.filter(unit => unit.noLine).map(unit => unit.projects[0].acronyme).sort(), ['FILS-SANS-LIGNE', 'SANS-LIGNE'], 'garde-fou : avant l\'écriture, SANS-LIGNE est « sans OPE »');
      click(byId('cg-root').querySelector('[data-cg-view="structure"]'));
      assertEqual(CG().state.view, 'structure');
      // L'écriture (rattacher l'OPE d'UB Invest au projet) : Grist relu, puis l'application le dit (`tables-refreshed`), la vue Structure étant à l'écran.
      const projets = SHAPES_PROJETS(); projets[6].Ligne_OPE = ['L', 6];
      const lignes = SHAPES_LIGNES().concat([ope(6, 'OPE-2026-0673', { Montant_attribue: 60000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 1000, Disponible_CP: 1000 })]);
      window.__mockSetTable('Projets', columnar(projets)); window.__mockSetTable('Lignes_OPE', columnar(lignes));
      const loaded = await window.CoreGrist.loadAllTables();
      Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
      window.dispatchEvent(new CustomEvent('tables-refreshed', { detail: { source: 'import' } }));
      click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
      await waitFor(() => !!byId('cg-tbl'), 'la vue Montants est revenue');
      expandAll();
      const row = rowOfProject('SANS-LIGNE');
      assertTrue(!!row, 'garde-fou : la ligne du projet est affichée');
      assertIncludes(norm(row.textContent), 'OPE-2026-0673', 'Montants montre l\'OPE que Structure voit');
      assertTrue(!/sans OPE/.test(norm(row.textContent)), 'plus de « sans OPE » sur ce projet : ' + norm(row.textContent));
      assertDeepEqual(disagreements(), [], 'les deux vues disent la même chose de chaque projet après l\'écriture');
      unloadPage();
    });

    // Le seul écart qui reste entre les deux vues (budget saisi sur l'OPE n° 1 de la fiche, ligne OPE reliée sur l'OPE n° 2) : Montants ne dit plus « aucune ligne OPE », il dit où elle est. Aucun montant n'est déplacé
    // (rattacher ce budget à la ligne d'un autre rang serait une règle de répartition : à valider par le fil expert puis Antoine).
    it('budget saisi sur un rang de la fiche sans ligne, ligne OPE sur un autre rang : « sans OPE » dit alors où est la ligne (jamais « aucune ligne OPE » pour un projet qui en porte une), rien n\'est déplacé', async function () {
      const projets = SHAPES_PROJETS().concat([proj(8, 'BUDGET-RANG1', { Ligne_OPE_2: ['L', 6], c2026_M10_Fonctionnement: 15000 })]);
      const lignes = SHAPES_LIGNES().concat([ope(6, 'OPE-2026-0673', { Montant_attribue: 15000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 1000, Disponible_CP: 1000 })]);
      await loadPage({ Projets: projets, Lignes_OPE: lignes });
      const units = CG().state.model.units.filter(unit => unit.projects.some(project => project.acronyme === 'BUDGET-RANG1'));
      const noLine = units.find(unit => unit.noLine), withLine = units.find(unit => !unit.noLine);
      assertTrue(!!noLine && !!withLine, 'garde-fou : le budget et la ligne sont sur deux rangs, donc deux lignes dans Montants');
      assertEqual(noLine.attP, 15000, 'le budget reste où la fiche le saisit, rien n\'est déplacé');
      assertEqual(withLine.attP, 0);
      assertDeepEqual(noLine.elsewhere.map(item => `${item.code}@${item.rank}`), ['OPE-2026-0673@2'], 'la ligne que le projet porte sur un autre rang');
      assertDeepEqual(CG().state.model.units.filter(unit => unit.noLine && unit.projects[0].acronyme !== 'BUDGET-RANG1').map(unit => unit.elsewhere.length), [0, 0], 'un projet sans aucune ligne n\'a rien à dire de plus');
      const row = rowOfProject('BUDGET-RANG1') && Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(item => item.getAttribute('data-cg-row') === noLine.id);
      click(row);
      const why = norm(row.nextElementSibling.textContent);
      assertTrue(/OPE-2026-0673/.test(why) && /OPE n° 2/.test(why) && /OPE n° 1/.test(why), 'le constat dit où est la ligne : ' + why);
      assertTrue(!/aucune ligne OPE reliée\./.test(why) , 'plus de « aucune ligne OPE » pour un projet qui en porte une : ' + why);
      assertTrue(!!row.nextElementSibling.querySelector('.cg-ref[data-cg-ope-open]'), 'l\'OPE citée est cliquable');
      unloadPage();
    });

    // « Plus globalement, si un projet a une OPE 2 ou plus sans OPE 1, c'est un bug qui aurait déjà dû être identifié » (Antoine, 10/12/2026) : le contrôle de l'import (ImportRangs) ne voyait pas un OPE 1 qui porte
    // seulement le budget saisi (il ne cherchait que les rangs ENTIÈREMENT vides) : le projet « 24h de l'innovation » passait au travers. Il est maintenant dit dans le contrôle de gestion, avec son bouton.
    const holeOf = project => { // indépendant du widget : une ligne rangée à un rang dont le rang d'avant n'a aucune ligne
      const has = rank => { const value = project[rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE']; return Array.isArray(value) && value.length > 1; };
      return [2, 3, 4].some(rank => has(rank) && !has(rank - 1)) || (![1, 2, 3, 4].some(has) ? false : !has(1));
    };
    const reported = () => { // ce que l'écran dit : les projets du bandeau (à remettre en ordre) et ceux « à ranger à la main »
      const bar = byId('cg-rgbar'), ids = new Set(), stuck = new Set();
      Array.from(bar.querySelectorAll('[data-cg-rangs]')).forEach(button => button.getAttribute('data-cg-rangs').split(',').forEach(id => ids.add(Number(id))));
      Array.from(bar.querySelectorAll('.cg-act[data-cg-project]')).forEach(button => stuck.add(Number(button.getAttribute('data-cg-project'))));
      return { fix: ids, stuck };
    };
    const HOLES = () => SHAPES_PROJETS().concat([
      proj(8, 'BUDGET-RANG1', { Ligne_OPE_2: ['L', 6], c2026_M10_Fonctionnement: 15000 }),
      proj(9, 'DEUX-BUDGETS', { Ligne_OPE_2: ['L', 7], c2026_M10_Fonctionnement: 5000, c2026_M10_Fonctionnement_2: 9000 })
    ]);
    const HOLES_LIGNES = () => SHAPES_LIGNES().concat([
      ope(6, 'OPE-2026-0673', { Montant_attribue: 15000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 1000, Disponible_CP: 1000 }),
      ope(7, 'OPE-2026-0674', { Montant_attribue: 9000, Consomme_AE: 1000, totalCPConsomme: 1000, Disponible_AE: 1000, Disponible_CP: 1000 })
    ]);

    it('tout projet qui range une OPE en OPE 2 ou plus sans OPE 1 est dit dans Montants (budget saisi en OPE 1 compris), avec son bouton ; un projet en ordre n\'y est jamais', async function () {
      const projets = HOLES();
      await loadPage({ Projets: projets, Lignes_OPE: HOLES_LIGNES() });
      const expected = projets.filter(holeOf).map(project => project.id).sort((a, b) => a - b);
      assertDeepEqual(expected, [2, 3, 8, 9], 'garde-fou : les projets mal rangés du jeu (rang 2 seul, OPE 1 et 3 sans la 2, budget en OPE 1 + ligne en OPE 2, deux budgets)');
      const said = reported(), all = Array.from(new Set([...said.fix, ...said.stuck])).sort((a, b) => a - b);
      assertDeepEqual(all, expected, 'le bandeau dit exactement les projets mal rangés, ni plus ni moins');
      assertDeepEqual(Array.from(said.fix).sort((a, b) => a - b), [2, 3, 8], 'trois se remettent en ordre d\'un clic');
      assertDeepEqual(Array.from(said.stuck), [9], 'celui dont l\'OPE 1 et l\'OPE 2 ont chacune saisi un budget est dit à part, avec sa raison');
      const barText = norm(byId('cg-rgbar').textContent);
      assertTrue(/3 projets/.test(barText) && /Remettre en ordre \(3\)/.test(barText), 'le bandeau compte et nomme le geste : ' + barText);
      assertTrue(/DEUX-BUDGETS/.test(barText) && /chacune saisi une valeur différente/.test(barText) && /c2026 M10 Fonctionnement/.test(barText), 'le projet bloqué dit pourquoi : ' + barText);
      // Zéro impasse : chaque projet dit a un bouton ; le bloqué ouvre sa fiche (le widget ne peut pas choisir quel budget garder).
      assertTrue(!!byId('cg-rgbar').querySelector('.cg-act[data-cg-project="9"]'), 'le projet à ranger à la main a son bouton');
      unloadPage();
    });

    it('un projet dont les rangs sont en ordre n\'allume aucun bandeau', async function () {
      await loadPage({ Projets: SHAPES_PROJETS().filter(project => !holeOf(project)), Lignes_OPE: SHAPES_LIGNES() });
      assertTrue(byId('cg-rgbar').hidden && !byId('cg-rgbar').children.length, 'aucun bandeau : ' + byId('cg-rgbar').outerHTML.slice(0, 200));
      unloadPage();
    });

    it('sur la ligne « sans OPE » du projet comme sur sa ligne OPE « Budget ≠ UB Invest », le détail propose « Remettre en ordre » (la cause et son geste au même endroit)', async function () {
      await loadPage({ Projets: HOLES(), Lignes_OPE: HOLES_LIGNES() });
      const units = CG().state.model.units.filter(unit => unit.projects.some(project => project.acronyme === 'BUDGET-RANG1'));
      assertEqual(units.length, 2, 'garde-fou : deux lignes (budget d\'un côté, ligne OPE de l\'autre)');
      units.forEach(unit => {
        const row = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(item => item.getAttribute('data-cg-row') === unit.id);
        click(row);
        const button = row.nextElementSibling.querySelector('[data-cg-rangs="8"]');
        assertTrue(!!button, `${unit.noLine ? 'ligne « sans OPE »' : 'ligne OPE'} : bouton « Remettre en ordre » : ` + norm(row.nextElementSibling.textContent).slice(0, 300));
        assertEqual(norm(button.textContent), 'Remettre en ordre');
      });
      // Un projet en ordre n'a pas ce bouton dans son détail.
      const other = CG().state.model.units.find(unit => unit.projects.some(project => project.acronyme === 'PARTAGE-A'));
      if (other) { const row = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(item => item.getAttribute('data-cg-row') === other.id); click(row); assertFalse(!!row.nextElementSibling.querySelector('[data-cg-rangs]'), 'un projet en ordre n\'a pas le bouton'); }
      unloadPage();
    });
  });
  const withIdexLines = () => { const lignes = LIGNES(); lignes[6].Bailleur = ['L', 'Idex']; return lignes; };

  // ===========================================================================================================
  // R3 (Antoine, 14/12/2026 : « les financements acceptés sans N° OPE : oui, ils ont bien été attribués » ; « on va éviter les calculs dans le widget autre que des sommes de lignes ») : validée par Antoine, recette du fil
  // expert. Le « Déclaré UB Invest » du total est la SOMME DE TOUTES LES LIGNES du dernier envoi, avec ou sans N° OPE : un financement sans N° OPE n'a aucune ligne OPE, il est donc listé à part (groupe « Sans N° OPE »,
  // pastille grise « sans OPE » = « attribué sans OPE » de R8), jamais écarté, et n'a ni installé, ni engagé, ni payé, ni budget de fiche : aucune anomalie, aucun « installé pas reçu ». Données fictives.
  const BARE = () => [
    { id: 101, Projet: 'ALPHA', Programme: 'Programme UB', Financeur: 'InnovationS', Montant_attribue: 40000, Attribue_2025: 40000 },  // même nom que le projet ALPHA de Grist
    { id: 102, Projet: 'Nouveau projet X', Programme: 'Programme UB', Financeur: '', Montant_attribue: 25000 },                              // aucun projet de Grist ; financeur non dit = InnovationS
    { id: 103, Projet: 'Projet Idex', Programme: 'Programme UB', Financeur: 'IdEx', Montant_attribue: 10000 },
    { id: 104, Projet: '', Programme: '', Financeur: 'InnovationS', Montant_attribue: 5000 },                                              // ni N° OPE ni nom de projet : son montant reste dans le total
    { id: 105, Projet: 'Montant nul', Programme: 'Programme UB', Financeur: 'InnovationS', Montant_attribue: 0 }                           // rien à compter ni à lister
  ];
  const BARE_INN = 40000 + 25000 + 5000; // ce que le filtre InnovationS (par défaut) garde
  const without = (totals, keys) => Object.keys(totals).filter(key => !keys.includes(key)).reduce((out, key) => Object.assign(out, { [key]: totals[key] }), {});

  describe('Contrôle de gestion — R3 : les financements d\'UB Invest sans N° OPE comptent dans le déclaré, listés, jamais écartés (règles pures)', function () {
    it('le déclaré du total = la somme des lignes des OPE + la somme des financements sans N° OPE, rien d\'autre ; chaque financement est une ligne du groupe « Sans N° OPE »', function () {
      const base = run(), withBare = run({ noOpe: BARE() });
      const bare = withBare.units.filter(unit => unit.bare);
      assertDeepEqual(bare.map(unit => unit.exportId), [101, 102, 104], 'une ligne par financement du périmètre InnovationS, dans l\'ordre de l\'envoi ; le montant nul n\'a rien à lister');
      assertEqual(withBare.totals.attBare, BARE_INN); assertEqual(withBare.totals.bareN, 3);
      assertEqual(withBare.totals.attO, base.totals.attO + BARE_INN, 'déclaré = déclaré des OPE + financements sans N° OPE');
      assertEqual(withBare.totals.attO, withBare.totals.attLines + withBare.totals.attBare);
      assertEqual(withBare.totals.attLines, base.totals.attO, 'les OPE gardent leur total d\'avant');
      assertEqual(bare[0].attO, 40000); assertEqual(bare[1].attO, 25000); assertEqual(bare[2].attO, 5000);
      assertEqual(withBare.bar.shown, withBare.totals.attO, 'le total affiché est celui du tableau');
    });

    it('rien d\'autre ne bouge : installé, engagé, payé, budget des fiches, OPE à vérifier, anomalies sont exactement ceux d\'avant (aucune ligne sans OPE n\'est un « installé pas reçu »)', function () {
      const base = run(), withBare = run({ noOpe: BARE() });
      const moved = ['attO', 'bareN', 'attBare', 'years']; // `years` : l'attribué par année gagne les années des financements (testé plus bas)
      assertDeepEqual(without(withBare.totals, moved), without(base.totals, moved), 'tous les autres totaux sont identiques : ' + JSON.stringify(without(withBare.totals, moved)));
      assertDeepEqual(withBare.counts, base.counts, 'aucune anomalie de plus');
      assertEqual(withBare.units.filter(unit => !unit.bare).length, base.units.length, 'les OPE listées sont les mêmes');
      withBare.units.filter(unit => unit.bare).forEach(unit => {
        assertDeepEqual(unit.cases, [], unit.name + ' : une ligne sans OPE n\'a aucune anomalie');
        assertEqual(unit.inst, null); assertEqual(unit.instState, 'noline'); assertEqual(unit.consoUnread, false, 'jamais « pas reçu » : il n\'y a pas d\'OPE');
        assertEqual(unit.attP, null, 'pas de budget de fiche'); assertEqual(unit.ae, 0); assertEqual(unit.cp, 0);
        assertDeepEqual(unit.projects, [], 'aucun montant n\'est déplacé vers un projet');
      });
    });

    it('règle générale : avec chaque OPE reçue de l\'envoi ET les lignes sans N° OPE, le déclaré du total d\'« Les deux » = le total de toutes les lignes de l\'envoi', function () {
      const lignes = withIdexLines(), noOpe = BARE();
      const exportTotal = lignes.reduce((total, ligne) => total + ligne.Montant_attribue, 0) + noOpe.reduce((total, line) => total + line.Montant_attribue, 0);
      assertEqual(run({ lignes, noOpe, bailleur: { innovations: true, idex: true } }).totals.attO, exportTotal, 'le total du widget = le total d\'UB Invest (sommes de lignes)');
      assertEqual(run({ lignes, noOpe: [], bailleur: { innovations: true, idex: true } }).totals.attO, exportTotal - 80000, 'sans R3, il manquait exactement les financements sans N° OPE');
    });

    it('filtre Financeur : appliqué à la ligne (son financeur, InnovationS à défaut) ; un financement d\'un financeur décoché n\'est ni listé ni compté, et le dit en « masquées »', function () {
      const inn = run({ noOpe: BARE() });
      assertEqual(inn.units.filter(unit => unit.bare).length, 3);
      assertEqual(inn.outOfScope.bare, 1); assertEqual(inn.outOfScope.bareAmount, 10000);
      const idex = run({ noOpe: BARE(), bailleur: { innovations: false, idex: true } });
      assertDeepEqual(idex.units.filter(unit => unit.bare).map(unit => unit.exportId), [103]);
      assertEqual(idex.totals.attBare, 10000);
      const both = run({ noOpe: BARE(), bailleur: { innovations: true, idex: true } });
      assertDeepEqual(both.units.filter(unit => unit.bare).map(unit => unit.exportId), [101, 102, 103, 104]);
      assertEqual(both.totals.attBare, 80000); assertEqual(both.outOfScope.bare, 0);
    });

    it('négatifs : les lignes arrivent déjà lues selon le réglage (un négatif masqué se lit 0) : une ligne à 0 n\'est ni listée ni comptée ; affichés, un négatif est une ligne du tableau et se soustrait du total (somme de lignes)', function () {
      const hidden = run({ noOpe: BARE().concat([{ id: 106, Projet: 'Recette autre programme', Programme: 'X', Financeur: 'InnovationS', Montant_attribue: 0 }]) });
      assertEqual(hidden.units.filter(unit => unit.bare).length, 3, 'le négatif masqué n\'apparaît pas');
      const shown = run({ noOpe: BARE().concat([{ id: 106, Projet: 'Recette autre programme', Programme: 'X', Financeur: 'InnovationS', Montant_attribue: -8000 }]) });
      const negative = shown.units.find(unit => unit.exportId === 106);
      assertEqual(negative.attO, -8000, 'la ligne est là, avec son montant négatif');
      assertEqual(shown.totals.attBare, BARE_INN - 8000, 'une somme de lignes, négatif compris');
    });

    it('les montants par année des financements sans N° OPE entrent dans le total attribué de leur année (la comparaison au site d\'UB Invest les voit)', function () {
      const base = run(), withBare = run({ noOpe: BARE() });
      assertEqual(withBare.totals.years[2025].o, base.totals.years[2025].o + 40000, '2025 : + le financement de 40 000 € daté de 2025');
      assertEqual(withBare.totals.years[2024].o, base.totals.years[2024].o, 'les autres années ne bougent pas');
      assertEqual(withBare.totals.years[2025].p, base.totals.years[2025].p, 'le total des fiches projets ne change pas');
    });

    it('le projet de Grist qui porte le nom n\'est qu\'une référence : nom exact de l\'acronyme, nom retenu (Noms_UB_Invest), dossier relié (Dossiers_UB_Invest) ; jamais une ressemblance, jamais deux projets au même nom', function () {
      const projets = PROJETS().concat([
        proj(20, 'THETA', { Noms_UB_Invest: 'Théta long ; THETA bis', Dossiers_UB_Invest: 'Dossier Théta relié' }), proj(21, 'TWIN'), proj(22, 'TWIN')
      ]);
      const noOpe = [
        { id: 1, Projet: 'alpha', Financeur: 'InnovationS', Montant_attribue: 1000 }, { id: 2, Projet: 'THETA bis', Financeur: 'InnovationS', Montant_attribue: 2000 },
        { id: 3, Projet: 'Dossier Théta relié', Financeur: 'InnovationS', Montant_attribue: 3000 }, { id: 4, Projet: 'ALPHAX', Financeur: 'InnovationS', Montant_attribue: 4000 },
        { id: 5, Projet: 'TWIN', Financeur: 'InnovationS', Montant_attribue: 5000 }, { id: 6, Projet: 'Théta plus', Financeur: 'InnovationS', Montant_attribue: 6000 }, { id: 7, Projet: 'Théta', Financeur: 'InnovationS', Montant_attribue: 7000 }
      ];
      const holders = run({ projets, noOpe }).units.filter(unit => unit.bare).map(unit => [unit.exportId, unit.holder ? unit.holder.id : null]);
      assertDeepEqual(holders, [[1, 1], [2, 20], [3, 20], [4, null], [5, null], [6, null], [7, 20]], 'exact seulement (casse et accents sans importance, comme partout) : « ALPHAX », « Théta plus » ne ressemblent à rien ; TWIN existe deux fois : aucun n\'est désigné');
      assertEqual(run({ projets, noOpe }).totals.attBare, 28000, 'la référence ne change aucun montant');
    });

    it('le tableau range les financements sans N° OPE dans leur propre groupe, le dernier ; ils ne comptent pas comme des OPE ; la recherche les trouve, un filtre d\'anomalie ne les garde pas', function () {
      const result = run({ noOpe: BARE() });
      const groups = G().groupByProgramme(result.units);
      assertEqual(groups[groups.length - 1].name, G().NO_OPE, 'le groupe « Sans N° OPE » est le dernier');
      const last = groups[groups.length - 1];
      assertEqual(last.units.length, 3); assertEqual(last.totals.attO, BARE_INN); assertEqual(last.totals.units, 0, 'aucune OPE dans ce groupe');
      assertEqual(groups.filter(group => group.name !== G().NO_OPE).reduce((total, group) => total + group.totals.attO, 0) + last.totals.attO, result.totals.attO, 'les groupes recoupent le total');
      assertDeepEqual(G().filterUnits(result.units, new Set(), 'nouveau projet x').map(unit => unit.exportId), [102], 'recherche par le nom d\'UB Invest');
      assertEqual(G().filterUnits(result.units, new Set(['budget', 'sans-ope', 'sans-projet', 'install', 'ae', 'cp', 'ae0']), '').filter(unit => unit.bare).length, 0, 'aucune anomalie : un filtre d\'anomalie ne les garde pas');
      assertEqual(result.totals.ok, run().totals.ok, 'les OPE « sans écart » ne comptent pas les financements sans N° OPE');
    });
  });

  describe('Page Contrôle de gestion — R3 : le déclaré UB Invest du total compte les financements sans N° OPE, listés dans « Sans N° OPE » avec leur cause et leur geste', function () {
    // L'envoi d'UB Invest : les lignes de chaque OPE du jeu + les financements sans N° OPE (N_OPE vide), du même lot.
    const bareRows = () => BARE().map(line => Object.assign({ Lot: 'LOT-2026-12-09T10-00-00', N_OPE: '', Ligne_budgetaire: 'CRB / SO' }, line));
    const load = (extra, bare) => loadPage(Object.assign({ Import_Financements: exportRowsOf(withIdex()).concat(bare || bareRows()) }, extra || {}));
    const totalRow = () => byId('cg-tbl').querySelector('tr.cg-tot');
    const bareGroup = () => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-prog')).find(row => row.getAttribute('data-cg-pg') === 'Sans N° OPE');
    const bareRowsShown = () => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-bare'));
    const declared = row => amount(cellsOf(row)[3]);
    const nameOf = row => norm(row.querySelector('.cg-pn').textContent);

    it('le total dit « dont 70 000 sans N° OPE » sous le déclaré, compte les OPE et les financements chacun avec son unité, et le groupe « Sans N° OPE » liste chaque financement avec son montant', async function () {
      await load();
      const model = CG().state.model, total = totalRow();
      assertEqual(declared(total), model.totals.attLines + BARE_INN, 'le déclaré du total = les OPE + les financements sans N° OPE');
      const note = cellsOf(total)[3].querySelector('.cg-unr');
      assertTrue(!!note && /^dont 70 000 sans N° OPE$/.test(norm(note.textContent)), 'sous le déclaré : « dont 70 000 sans N° OPE » : ' + (note && norm(note.textContent)));
      assertIncludes(note.getAttribute('title'), '3 financements', 'le survol dit combien de financements');
      assertIncludes(note.getAttribute('title'), 'sans installé, engagé ni payé', 'le survol dit pourquoi ils n\'ont rien d\'autre');
      assertEqual(norm(total.querySelector('small').textContent), '7 OPE · 3 financements sans N° OPE', 'une OPE a un N° OPE : les financements sans N° OPE ne sont jamais comptés comme des OPE');
      assertIncludes(norm(byId('cg-sum').textContent), '7 sur 7 OPE + 3 sans N° OPE');
      const group = bareGroup();
      assertTrue(!!group, 'un groupe « Sans N° OPE » existe : ' + Array.from(byId('cg-tbl').querySelectorAll('tr.cg-prog')).map(row => row.getAttribute('data-cg-pg')).join(' | '));
      assertEqual(norm(group.querySelector('small').textContent), '3 financements · attribués sans OPE');
      assertEqual(declared(group), BARE_INN, 'le groupe additionne ses lignes');
      const programmes = Array.from(byId('cg-tbl').querySelectorAll('tr.cg-prog')).filter(row => row !== group);
      assertEqual(programmes.reduce((sum, row) => sum + declared(row), 0) + declared(group), declared(total), 'les groupes recoupent le total : programmes + « Sans N° OPE » = Total');
      const texts = cellsOf(group).map(cell => norm(cell.textContent));
      [1, 2, 4, 5, 6, 7, 8, 9].forEach(i => assertTrue(texts[i] === '' || texts[i] === '—', 'colonne ' + i + ' du groupe : ni budget, ni installé, ni engagé, ni payé, ni taux, jamais un faux ✓ ni un « 0 » : « ' + texts[i] + ' »'));
      assertTrue(!group.querySelector('.cg-gl'), 'jamais de ✓ sur le groupe');
      const lines = bareRowsShown();
      assertDeepEqual(lines.map(row => [nameOf(row).replace(/ sans N° OPE.*$/, ''), declared(row)]).map(([name, value]) => value), [40000, 25000, 5000], 'une ligne par financement, avec son montant');
      unloadPage();
    });

    it('chaque financement sans N° OPE : « sans N° OPE » à la place du N° OPE, programme et financeur d\'UB Invest, pastille grise « sans OPE » qui dit la cause, jamais « pas reçu » ni anomalie, le projet de Grist cliquable', async function () {
      await load();
      const lines = bareRowsShown();
      assertEqual(lines.length, 3);
      lines.forEach(row => {
        const label = norm(row.querySelector('.cg-wm').textContent);
        assertEqual(norm(row.querySelector('.cg-code').textContent), 'sans N° OPE', label);
        const pill = row.querySelectorAll('td.cg-lk')[1].querySelector('.cg-df');
        assertTrue(!!pill && pill.classList.contains('is-mute') && norm(pill.textContent) === 'sans OPE', label + ' : pastille GRISE « sans OPE » (R8 : à surveiller, pas un écart)');
        assertTrue(!/pas reçu|divergent|non lu/i.test(row.textContent), label + ' : pas d\'OPE, donc jamais un « pas reçu »');
        assertIncludes(pill.getAttribute('title'), 'Cause : UB Invest ne lui a pas encore donné de N° OPE', label + ' : le survol dit la cause');
        assertIncludes(pill.getAttribute('title'), 'pas encore créée par le gestionnaire, ou pas encore rattachée par la DR', label + ' : et les deux cas du process (fil expert, recette R3)');
        assertIncludes(pill.getAttribute('title'), 'compté dans le total attribué', label + ' : et qu\'il est compté');
        assertTrue(!row.querySelector('.cg-df:not(.is-mute), .cg-pill.is-w'), label + ' : rien d\'orange');
        cellsOf(row).filter((cell, i) => [1, 5, 6, 8].includes(i)).forEach(cell => assertEqual(norm(cell.textContent), '—', label + ' : fiche, installé, engagé, payé : « — »'));
      });
      assertIncludes(norm(lines[0].querySelector('.cg-att').textContent), 'Programme UB · InnovationS', 'le programme et le financeur d\'UB Invest');
      const alpha = lines[0].querySelector('.cg-pn .cg-ref');
      assertTrue(!!alpha && alpha.getAttribute('data-cg-project') === '1' && norm(alpha.textContent) === 'ALPHA', 'le projet de Grist de même nom est cliquable (référence, aucun montant déplacé)');
      assertTrue(!lines[1].querySelector('.cg-ref'), 'un nom sans projet de Grist reste du texte : « ' + nameOf(lines[1]) + ' »');
      assertEqual(nameOf(lines[2]).startsWith('Projet non précisé'), true, 'une ligne sans nom de projet le dit, son montant reste dans le total');
      unloadPage();
    });

    it('le détail d\'un financement dit le constat, la cause et le geste (une ligne, une action), les montants par année, et ne propose jamais « Ouvrir » ni un bouton qui n\'écrit rien', async function () {
      await load();
      const row = bareRowsShown()[0];
      click(row);
      const detail = row.nextElementSibling;
      assertEqual(detail.hidden, false);
      const text = norm(detail.textContent);
      assertIncludes(text, 'Attribué sans OPE', 'le constat'); assertIncludes(text, 'Cause : UB Invest ne lui a pas encore donné de N° OPE'); assertIncludes(text, 'Donner son N° OPE à ce financement dans UB Invest', 'le geste, et où le faire');
      assertIncludes(text, 'rejoint son projet et sort de cette liste', 'ce qui se passe ensuite');
      assertIncludes(text, 'Attribué par année : 2025 40 000', 'les montants de l\'envoi, par année');
      assertEqual(detail.querySelectorAll('button').length, 0, 'aucun bouton qui ouvrirait une fiche ou ne ferait rien : le geste se fait dans UB Invest');
      assertEqual(norm(row.nextElementSibling.querySelector('.cg-cb').textContent), 'i', 'puce d\'information (grise), pas une alerte');
      click(row);
      assertEqual(detail.hidden, true, 'le même clic replie');
      unloadPage();
    });

    it('le total : la pastille de budget ne compte pas les financements sans N° OPE (ils n\'ont pas de budget de fiche), l\'arithmétique de l\'installé les compte, le taux se lit sur tout le déclaré', async function () {
      const lignes = withIdex().concat([ope(8, 'OPE-N', { Montant_attribue: 50000, Disponible_AE: null, Disponible_CP: null })]);
      const projets = PROJETS().concat([proj(9, 'NOUVEAU', { Ligne_OPE: ['L', 8], c2026_M10_Fonctionnement: 50000 })]);
      await load({ Projets: projets, Lignes_OPE: lignes, Import_Financements: exportRowsOf(lignes).concat(bareRows()) });
      const model = CG().state.model, t = model.totals, total = totalRow();
      const budget = cellsOf(total)[2].querySelector('.cg-df');
      assertEqual(budget ? signed(budget) : 0, t.attLines - t.attP, 'écart au budget des fiches = déclaré des OPE − fiches projets : le sans N° OPE n\'y est pas');
      assertIncludes(budget.getAttribute('title'), 'sans les financements sans N° OPE');
      const unread = cellsOf(total)[5].querySelector('.cg-unr');
      assertTrue(!!unread, 'OPE-N : installé pas reçu, dit à part');
      const arithmetic = norm(unread.getAttribute('title')).match(/Attribué ([\d ]+) € = ([\d ]+) € sur (\d+) OPE \(installé reçu\) \+ ([\d ]+) € sur (\d+) OPE \(installé pas reçu\) \+ ([\d ]+) € sur (\d+) financements sans N° OPE/);
      assertTrue(!!arithmetic, 'l\'arithmétique donne les trois termes : ' + unread.getAttribute('title'));
      const n = value => Number(value.replace(/[^\d]/g, ''));
      assertEqual(n(arithmetic[2]) + n(arithmetic[4]) + n(arithmetic[6]), n(arithmetic[1]), 'déclaré = installé reçu + installé pas reçu + sans N° OPE, pour qui soustrait à la main');
      assertEqual(n(arithmetic[1]), declared(total)); assertEqual(n(arithmetic[6]), BARE_INN); assertEqual(arithmetic[7], '3');
      assertTrue(!/1 pas reçu.*sans N° OPE/.test(norm(cellsOf(total)[5].textContent)) && norm(unread.textContent) === '1 pas reçu', 'seule OPE-N est « pas reçu » : les financements sans N° OPE n\'en sont pas');
      const rate = cellsOf(total)[9].querySelector('.cg-rt');
      assertIncludes(rate.getAttribute('title'), 'sur ' + eurText(declared(total)) + ' € attribués par UB Invest'.replace(' € €', ' €'), 'le taux se lit sur tout le déclaré, financements sans N° OPE compris');
      unloadPage();
    });

    it('filtre Financeur : sous InnovationS un financement IdEx n\'est ni listé ni compté (dit en « masquées ») ; « Idex » ne garde que lui ; « Les deux » les remet tous, le total suit chaque fois', async function () {
      await load();
      assertEqual(bareRowsShown().length, 3);
      const base = declared(totalRow());
      assertIncludes(norm(byId('cg-sum').textContent), '2 masquées', 'OPE-G (Idex) et le financement IdEx sont masqués, et le dit');
      assertIncludes(byId('cg-sum').getAttribute('title'), '1 OPE, 1 financement sans N° OPE');
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertEqual(bareRowsShown().length, 4, '« Les deux » : tous les financements');
      assertEqual(declared(totalRow()), base + 90000 + 10000, 'le total ajoute OPE-G et le financement IdEx');
      click(byId('cg-root').querySelector('[data-subnav-fin="idex"]'));
      assertDeepEqual(bareRowsShown().map(row => declared(row)), [10000], 'Idex : seulement le financement IdEx');
      assertEqual(declared(totalRow()), 90000 + 10000);
      assertEqual(declared(bareGroup()), 10000);
      click(byId('cg-root').querySelector('[data-subnav-fin="inn"]'));
      assertEqual(declared(totalRow()), base, 'revenir à InnovationS redonne le même total');
      unloadPage();
    });

    it('montants négatifs : masqués, une ligne négative n\'est ni listée ni comptée ; affichés, elle est listée avec son montant négatif et se soustrait du total ; on revient au même total', async function () {
      const negative = { id: 106, Projet: 'Recette autre programme', Programme: 'X', Financeur: 'InnovationS', Montant_attribue: -8000, Lot: 'LOT-2026-12-09T10-00-00', N_OPE: '', Ligne_budgetaire: 'CRB / SO' };
      const mode = window.NegativeAmounts.mode();
      await load({}, bareRows().concat([negative]));
      try {
        window.NegativeAmounts.setMode('ecartes'); CG().onNegativesChanged();
        const hidden = declared(totalRow());
        assertEqual(bareRowsShown().length, 3, 'le négatif masqué n\'apparaît pas');
        assertEqual(declared(bareGroup()), BARE_INN);
        P().setNegatifs('inclus'); CG().onNegativesChanged();
        assertEqual(bareRowsShown().length, 4, 'affiché, il est listé');
        assertEqual(declared(totalRow()), hidden - 8000, 'et le total le compte (somme de lignes)');
        assertEqual(declared(bareRowsShown()[3]), -8000);
        P().setNegatifs('ecartes'); CG().onNegativesChanged();
        assertEqual(declared(totalRow()), hidden, 'masqué de nouveau : le même total qu\'avant');
      } finally { window.NegativeAmounts.setMode(mode); unloadPage(); }
    });

    it('aucun financement sans N° OPE : rien ne change à l\'écran (pas de groupe, pas de « dont », « N OPE » seul)', async function () {
      await loadPage();
      assertTrue(!bareGroup(), 'pas de groupe « Sans N° OPE »');
      assertTrue(!cellsOf(totalRow())[3].querySelector('.cg-unr'), 'pas de « dont … sans N° OPE »');
      assertEqual(norm(totalRow().querySelector('small').textContent), '7 OPE');
      assertEqual(norm(byId('cg-sum').textContent).replace(/ · .*$/, ''), '7 sur 7 OPE');
      assertEqual(declared(totalRow()), CG().state.model.totals.attLines, 'le déclaré est celui des OPE');
      unloadPage();
    });
  });
})();
