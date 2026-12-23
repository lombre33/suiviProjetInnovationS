/**
 * Contrôle de gestion — règles de calcul (pures : aucun accès au DOM ni à Grist, testées dans tests/suite-controle-gestion.js).
 *
 * Demande d'Antoine (04/12/2026) : « une page dédiée, un vrai dashboard dédié au contrôle de gestion », puis (07-08/12/2026) « repartir des anomalies que l'on veut soulever,
 * on en fait une structure, et après on avance sur l'UI ». Une ligne par N° OPE (un N° OPE = une ligne de `Lignes_OPE`) ; la CHAÎNE DES CHIFFRES, de gauche à droite, avec ses mots à lui :
 *   budget attribué dans la fiche projet (`attP`) → attribué par UB Invest (`attO` : le DERNIER envoi valide, audit C1 ; la copie de Grist `Lignes_OPE.Montant_attribue` est `attG`) → installé sur l'OPE (`inst`, le « Montant total » d'UB Invest, lu tel quel) → engagé (AE) → payé (CP).
 * Une anomalie est un MAILLON CASSÉ de cette chaîne (sept, rangées en deux familles) :
 *   Budget : budget ≠ UB Invest · attribué non installé · projet sans OPE · OPE sans projet
 *   Consommation : AE > attribué · CP > AE · OPE sans engagement (AE = 0)
 * Mises de côté par Antoine (08/12/2026, calculées mais plus affichées) : les années qui ne font pas le total, le consommé qui diffère du détail des dépenses (`unit.aside`).
 * Le total de la table `Lignes_OPE` (`bar`) n'est plus affiché non plus ; « Comparer à UB Invest » (totaux saisis à la main) reste.
 *
 * Sources : `Projets` (saisi, `typed` des OPE du jeu de données), `Lignes_OPE` (import UB Invest : `Montant_attribue`, `Attribue_2022…2026`, `Consomme_AE`,
 * `totalCPConsomme`, `Disponible_AE/CP`), `Depenses_OPE` (détail des dépenses), et la colonne facultative `Installe` d'`Import_Financements` (dernier envoi valide).
 * L'INSTALLÉ (R5, validée par Antoine le 10/12/2026) est le « Montant total » de la synthèse d'OPE d'UB Invest (`montantHtOpe`), que le script d'export écrit tel quel dans `Installe` : le widget le LIT, il ne le
 * calcule jamais (ni engagé + disponible, ni somme de positionnés : l'ancien « installé = positionné AE », retrouvé par calcul, est abandonné). Colonne absente, vide, ou OPE absente du dernier envoi :
 * « non lu » (`unit.instState`), jamais une valeur retrouvée ; des valeurs différentes d'une ligne à l'autre d'une même OPE : « divergent », aucune n'est choisie. Le « disponible » reste lu, jamais corrigé.
 * L'attribué (`attO`) est le « Montant » de la ligne de financement ; l'AE et le CP sont deux champs distincts : seul l'AE se compare à l'attribué.
 *
 * Financeur (puces du Dashboard, 04/12/2026 : « par défaut que InnovationS, possible que Idex, ou les deux ») : le bailleur de l'OPE (`Lignes_OPE.Bailleur`, comme au Dashboard).
 * Lecture seule : rien n'est écrit.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const TOLERANCE = 0.5; // euro : « égaux à 0,50 € près » (Antoine, 08/12/2026), comme le Dashboard (GAP_TOLERANCE) et la vue Structure
  const PROJECT_YEARS = global.CoreYears.compared(); // années présentes des deux côtés : budget de la fiche projet et attribué d'UB Invest (Attribue_2022 n'a pas d'équivalent dans Projets)
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const sum = list => list.reduce((total, value) => total + value, 0);
  const near = (a, b) => Math.abs(a - b) <= TOLERANCE;

  // Les sept anomalies (la septième, « OPE sans engagement », ajoutée le 10/12/2026 sur demande d'Antoine). `key` : identifiant stable (filtre, tests) ; `tone` : bad = un maillon manque, warn = un écart de montant ; `glyph` : le signe de la pastille ; `family` : le groupe du panneau « Anomalies ».
  // Les mots sont ceux d'Antoine (08/12/2026) : « Projets ≠ OPE », « Hors suivi », « Positionné », « dépasse l'attribué » ne lui parlaient pas.
  const FAMILIES = [{ key: 'budget', label: 'Budget, de la fiche projet à l\'OPE' }, { key: 'conso', label: 'Consommation' }, { key: 'structure', label: 'Structure des projets' }];
  const CASES = [
    { key: 'budget', family: 'budget', label: 'Budget du projet ≠ UB Invest', glyph: '≠', tone: 'warn', help: 'Le budget saisi dans la fiche du projet n\'est pas le montant attribué par UB Invest pour l\'OPE (somme des lignes d\'UB Invest).' },
    // Ajoutée le 17/12/2026 (audit C1) : l'attribué lu dans le dernier envoi n'est pas celui que la ligne OPE de Grist porte (l'import n'a pas encore été écrit). Un seul geste : « Prendre UB Invest : X € ».
    { key: 'ligne', family: 'budget', label: 'Ligne OPE pas à jour', glyph: '≠', tone: 'warn', help: 'Le montant de la ligne OPE de Grist n\'est plus celui que le dernier envoi d\'UB Invest donne pour cette OPE : « Prendre UB Invest » met la ligne à jour.' },
    // Ajoutée le 23/12/2026 (Antoine : « une OPE de Grist qui n'est plus dans le dernier envoi d'UB Invest, ça ne devrait pas arriver sauf erreur de saisie ») : plus grise, ORANGE « à vérifier ». Aucun montant ni écart chiffré
    // (UB Invest ne la porte pas : rien à prendre) ; le bouton « Signaler » copie un message pour le gestionnaire (numéro mal saisi) ou la DR (OPE pas rattachée).
    { key: 'absente', family: 'budget', label: 'OPE absente du dernier envoi', glyph: '✕', tone: 'bad', help: 'Une OPE de Grist n\'est plus dans le dernier envoi d\'UB Invest : cela ne devrait pas arriver, sauf numéro mal saisi (gestionnaire) ou OPE pas encore rattachée (DR). Elle n\'est comptée dans aucun total UB Invest.' },
    { key: 'install', family: 'budget', label: 'Attribué non installé', glyph: '≠', tone: 'warn', help: 'Le montant installé sur l\'OPE (le « Montant total » d\'UB Invest, lu tel quel) n\'est pas celui qui a été attribué.' },
    { key: 'sans-ope', family: 'budget', label: 'Projet sans OPE', glyph: '✕', tone: 'bad', help: 'Un projet a un budget saisi mais aucune ligne OPE n\'y est reliée : le montant n\'est comparable à rien.' },
    { key: 'sans-projet', family: 'budget', label: 'OPE sans projet', glyph: '✕', tone: 'bad', help: 'Une ligne OPE (UB Invest) n\'est reliée à aucun projet de Grist.' },
    { key: 'ae', family: 'conso', label: 'AE > attribué', glyph: '>', tone: 'warn', help: 'L\'engagé (AE) dépasse le montant attribué par UB Invest, y compris quand celui-ci est à 0.' },
    { key: 'cp', family: 'conso', label: 'CP > AE', glyph: '>', tone: 'warn', help: 'Le payé (CP) dépasse l\'engagé (AE) : normalement impossible.' },
    { key: 'ae0', family: 'conso', label: 'OPE sans engagement (AE = 0)', glyph: '0', tone: 'warn', help: 'Un montant est attribué à cette OPE, mais rien n\'est engagé (AE = 0), alors que le dernier import UB Invest a bien écrit ses montants (positionné, payé).' },
    // Ajoutée le 14/12/2026 (Antoine : « un projet qui n\'a que deux prolongations, et pas de projet parent renseigné ni même créé : ça devrait être une anomalie »). Pas un écart de montant : il manque le lien « rattaché à ».
    { key: 'sans-parent', family: 'structure', label: 'Sans projet parent', glyph: '✕', tone: 'warn', help: 'Une ligne de Type « Prolongation », « Réattribution » ou « Arrêt » n\'a aucun projet parent : le projet dont elle est la suite ou le fils (un arrêt est toujours un projet fils) n\'est pas renseigné, ou n\'existe pas dans Grist. « Rattacher à… » ou « Créer le projet initial » l\'écrit tout de suite.' }
  ];
  const CASE_BY_KEY = new Map(CASES.map(item => [item.key, item]));
  // Écarts mis de côté : toujours calculés (`unit.aside`), jamais affichés.
  const ASIDE = [{ key: 'annees', label: 'Années ≠ total' }, { key: 'detail', label: 'Consommé ≠ détail' }];

  // Détail des dépenses par N° OPE, tous exercices (même règle que l'écart du Dashboard).
  function detailByKey(depenses) {
    const out = new Map();
    (depenses || []).forEach(row => {
      const key = L.opeKey(row.Code_operation);
      if (!key) return;
      const item = out.get(key) || { ae: 0, cp: 0 };
      item.ae += num(row.AE_consomme); item.cp += num(row.CP_consomme);
      out.set(key, item);
    });
    return out;
  }

  // Les anomalies d'une unité (clés de CASES). `ctx` : { withAE }.
  function casesOf(unit, ctx) {
    const found = [];
    const hasProject = unit.attP !== null, hasLine = unit.attO !== null;
    if (unit.stale && !unit.negHeld) found.push('ligne'); // une OPE toute négative masquée, tenue par une fiche : côté UB Invest silencieux, jamais un bouton qui écrirait un négatif que l'écran ne montre pas
    if (unit.absent) found.push('absente'); // 23/12/2026 : à vérifier (orange), jamais une disparition silencieuse ; son attribué reste 0 et hors de tout total UB Invest (R2)
    // Une OPE de Grist absente du dernier envoi (`absent`, R2) : son attribué lit 0 et n'entre dans aucun total UB Invest ; « budget ≠ UB Invest » redirait en chiffres ce que son anomalie `absente` dit déjà (recette du fil expert, 17/12 ; orange depuis le 23/12).
    const held = !!unit.negHeld; // OPE toute négative masquée, tenue par une fiche : rien à comparer chez UB Invest, donc aucune anomalie de montant (budget, engagé, payé)
    if (hasProject && hasLine && !unit.absent && !held && !near(unit.attO, unit.attP)) found.push('budget');
    if (hasLine && unit.inst !== null && !near(unit.inst, unit.attO)) found.push('install');
    if (hasProject && !hasLine) found.push('sans-ope');
    if (hasLine && !hasProject) found.push('sans-projet');
    // « Engagé > attribué » n'a pas de sens sur un attribué NÉGATIF (recette d'un autre programme, affichée seulement quand les négatifs le sont ; recette du fil expert 23/12/2026) : ce contrôle se tait, la fiche se compare toujours.
    if (hasLine && !held && unit.attO >= 0 && unit.ae > unit.attO + TOLERANCE) found.push('ae');
    if (hasLine && !held && ctx.withAE && unit.cp > unit.ae + TOLERANCE) found.push('cp');
    // Rien d'engagé alors qu'un montant est attribué (Antoine, 10/12/2026) : seulement quand l'export a écrit des montants pour cette OPE (`hasConso` : un consommé, un payé ou un disponible > 0), jamais sur une ligne
    // jamais importée dont l'engagé vaut 0 faute de donnée ; et seulement avec la colonne de l'engagé (`withAE`), sinon tout serait à 0.
    if (hasLine && !held && ctx.withAE && unit.hasConso && unit.attO > TOLERANCE && unit.ae <= TOLERANCE) found.push('ae0');
    // Une prolongation ou une réattribution de l'unité sans projet parent (lecture de la règle commune, js/pages/parent-check-logic.js).
    if (ctx.orphanIds && ctx.orphanIds.size && unit.projects.some(project => ctx.orphanIds.has(project.id))) found.push('sans-parent');
    return found;
  }
  // Ce qu'Antoine a mis de côté : les années qui ne font pas le total, le consommé qui diffère du détail des dépenses. `ctx` : { withAE, hasDetailTable }.
  function asideOf(unit, ctx) {
    const found = [], hasLine = unit.attO !== null;
    if (hasLine && unit.hasYears && !near(unit.attO, sum(Object.values(unit.yearsO)))) found.push('annees');
    if (hasLine && ctx.hasDetailTable && (unit.ae > TOLERANCE || unit.cp > TOLERANCE)) {
      const d = unit.detail;
      if (!d.any || Math.abs(unit.cp - d.cp) > TOLERANCE || (ctx.withAE && Math.abs(unit.ae - d.ae) > TOLERANCE)) found.push('detail');
    }
    return found;
  }
  // Totaux d'un ensemble d'unités. L'installé ne se compare qu'à l'attribué des unités où il est connu (`instBase`) : une OPE dont l'installé n'est pas lu ne fait pas un faux écart (recette métier R5, 14/12/2026 :
  // un regroupement se compare « comme pour comme »). `instUnread` / `attUnread` : les OPE attribuées dont l'installé n'est ni lu ni sans divergence, et leur attribué : elles se disent à part, jamais en écart.
  function totalsOf(units) {
    // R3 (Antoine, 14/12/2026 : « les financements acceptés sans N° OPE, oui ils ont bien été attribués ») : les lignes d'UB Invest SANS N° OPE (`unit.bare`) comptent dans l'attribué, listées, jamais écartées ; elles n'ont
    // pas d'OPE, donc ni installé, ni engagé, ni payé, ni budget de fiche : tout ce qui compare ou additionne ces maillons ne lit que les unités AVEC OPE (`units` ci-dessous), jamais un « installé pas reçu » pour une ligne qui n'en a pas.
    const bareUnits = units.filter(unit => unit.bare);
    units = units.filter(unit => !unit.bare);
    const withInst = units.filter(unit => unit.inst !== null), withLine = units.filter(unit => unit.attO !== null);
    const unread = units.filter(unit => (unit.attO > 0 || unit.absent) && unit.inst === null);
    const off = units.filter(unit => unit.offGrist);
    // Les OPE dont l'installé n'est pas affiché (pas reçu, ou attribué à 0) : leur engagé est dans le total « Engagé » mais pas dans l'installé : sans cette précision, « engagé > installé » se lirait comme une anomalie (recette R5, 14/12).
    const noInst = units.filter(unit => unit.attO !== null && unit.inst === null);
    const unreadWhy = {}; unread.forEach(unit => { unreadWhy[unit.instWhy || 'empty'] = (unreadWhy[unit.instWhy || 'empty'] || 0) + 1; });
    // `attOff` (`offN` OPE) : les OPE du dernier envoi pas encore dans Grist ; elles sont dans `attO` et, comme les financements sans N° OPE, hors de la comparaison au budget des fiches (`attLines`, `attOBase`).
    const attLines = sum(units.filter(unit => !unit.offGrist).map(unit => unit.attO || 0)), attOff = sum(off.map(unit => unit.attO || 0)), attBare = sum(bareUnits.map(unit => unit.attO || 0));
    const held = units.filter(unit => unit.negHeld); // OPE toute négative masquée tenue par une fiche : sa fiche reste, rien chez UB Invest à comparer (comme pour une OPE absente, mais sans en dire la raison)
    const absent = units.filter(unit => unit.absent); // les OPE de Grist que le dernier envoi ne porte plus : leur attribué lit 0, le total le dit (le passage d'un total à l'autre se comprend sans chercher)
    return {
      // `attO` = l'attribué d'UB Invest, TOUT : les OPE (`attLines`) + les financements sans N° OPE (`attBare`, `bareN` lignes) ; `units` ne compte que les OPE. Seules des sommes de lignes.
      units: units.length, declN: units.filter(unit => unit.attO !== null && !unit.absent && !unit.negHeld).length, heldN: held.length, heldP: sum(held.map(unit => unit.attP || 0)), absentN: absent.length, absentP: sum(absent.map(unit => unit.attP || 0)), attPBase: sum(units.filter(unit => !unit.absent && !unit.negHeld).map(unit => unit.attP || 0)), attOBase: sum(units.filter(unit => !unit.absent && !unit.negHeld && !unit.offGrist).map(unit => unit.attO || 0)), bareN: bareUnits.length, attBare, attLines, offN: off.length, attOff, attP: sum(units.map(unit => unit.attP || 0)), attO: attLines + attOff + attBare,
      inst: sum(withInst.map(unit => unit.inst)), instBase: sum(withInst.map(unit => unit.attO)), instN: withInst.length, instUnread: unread.length, attUnread: sum(unread.map(unit => unit.attO)), instUnreadWhy: unreadWhy, aeNoInst: sum(noInst.map(unit => unit.ae)), aeNoInstN: noInst.length,
      // `aeRate` / `cpRate` : le taux se juge « comme pour comme » : sans l'engagé et le payé d'une OPE dont l'attribué n'est pas affiché (négatif masqué).
      ae: sum(withLine.map(unit => unit.ae)), cp: sum(withLine.map(unit => unit.cp)), aeRate: sum(withLine.filter(unit => !unit.negHeld).map(unit => unit.ae)), cpRate: sum(withLine.filter(unit => !unit.negHeld).map(unit => unit.cp)), withConso: units.some(unit => unit.attO !== null && unit.hasConso),
      // Engagé et payé « pas reçus » : aucune OPE du regroupement n'a reçu quoi que ce soit (`unit.consoUnread`) ; la somme (0) ne se lit pas comme une valeur, le regroupement dit « — » comme chaque ligne dit « pas reçu » (23/12/2026).
      lineN: withLine.length, consoUnreadN: withLine.filter(unit => unit.consoUnread).length
    };
  }
  // Le tableau, programme par programme : un groupe par programme du premier projet de l'OPE (alphabétique), puis « Sans programme » (projet sans programme), puis « Sans projet » (OPE sans projet), puis « Sans N° OPE » (R3 : les financements acceptés par UB Invest sans N° OPE).
  const NO_PROGRAMME = 'Sans programme', NO_PROJECT = 'Sans projet', NOT_IN_GRIST = 'Pas encore dans Grist', NO_OPE = 'Sans N° OPE';
  function groupByProgramme(units) {
    const groups = new Map();
    units.forEach(unit => {
      const name = unit.bare ? NO_OPE : (unit.offGrist ? NOT_IN_GRIST : (unit.projects.length ? (unit.programme || NO_PROGRAMME) : NO_PROJECT));
      if (!groups.has(name)) groups.set(name, { name, units: [] });
      groups.get(name).units.push(unit);
    });
    const rank = name => (name === NO_OPE ? 4 : (name === NOT_IN_GRIST ? 3 : (name === NO_PROJECT ? 2 : (name === NO_PROGRAMME ? 1 : 0))));
    return Array.from(groups.values()).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, 'fr'))
      .map(group => { const nested = nestKids(group.units); return Object.assign(group, { units: nested.units, depth: nested.depth, totals: totalsOf(group.units), flagged: group.units.filter(unit => unit.cases.length).length }); });
  }
  // La hiérarchie de Structure (Antoine, 10/12/2026 : « parent, puis ses fils en retrait avec « rattaché à … » ») : un fils se range SOUS son parent, dans la même liste seulement (même programme, filtres compris :
  // un fils d'un autre programme ou dont le parent est filtré garde sa place, avec son « rattaché à … » sans retrait). AFFICHAGE SEULEMENT : l'ordre change, jamais les montants, les totaux ni les anomalies (comment compter
  // le fils sous l'OPE du parent est une règle à valider par le fil expert puis Antoine). Une chaîne qui boucle (A fils de B, B fils de A) n'est jamais rangée. Retourne { units: dans l'ordre, depth: Map id → niveau }.
  function nestKids(list) {
    const byId = new Map(list.map(unit => [unit.id, unit]));
    const hasMother = unit => !!(unit.motherUnitId && unit.motherUnitId !== unit.id && byId.has(unit.motherUnitId));
    const looping = unit => { const seen = new Set([unit.id]); let cur = unit; while (hasMother(cur)) { cur = byId.get(cur.motherUnitId); if (seen.has(cur.id)) return true; seen.add(cur.id); } return false; };
    const nestable = new Set(list.filter(unit => hasMother(unit) && !looping(unit)).map(unit => unit.id));
    const kids = new Map();
    list.forEach(unit => { if (nestable.has(unit.id)) { if (!kids.has(unit.motherUnitId)) kids.set(unit.motherUnitId, []); kids.get(unit.motherUnitId).push(unit); } });
    const ordered = [], depth = new Map();
    const walk = (unit, level) => { ordered.push(unit); depth.set(unit.id, level); (kids.get(unit.id) || []).forEach(kid => walk(kid, level + 1)); };
    list.filter(unit => !nestable.has(unit.id)).forEach(unit => walk(unit, 0));
    return { units: ordered, depth };
  }
  // Date (AAAA-MM-JJ) des dernières données UB Invest : le plus récent envoi VALIDÉ (`Import_Lots`) ; sa « Donnees_au » (date de l'export) à défaut sa date de réception. '' = inconnue.
  function lastImportDate(lots) {
    const iso = (seconds, zone) => { const d = new Date(seconds * 1000); return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) : ''; };
    const days = (lots || []).filter(row => String(row.Statut || '').trim() === 'Valide').map(row => (num(row.Donnees_au) > 0 ? iso(num(row.Donnees_au), 'UTC') : (num(row.Recu_le) > 0 ? iso(num(row.Recu_le), 'Europe/Paris') : ''))).filter(Boolean);
    return days.length ? days.sort().pop() : '';
  }

  // --- R3 : les financements d'UB Invest SANS N° OPE (Antoine, 14/12/2026 : « oui ils ont bien été attribués » ; « on va éviter les calculs dans le widget autre que des sommes de lignes ») ----------------------------
  // Chaque ligne du DERNIER envoi valide qui n'a pas de N° OPE (`DashboardLogic.noOpeLines`, lue selon le réglage des négatifs : une ligne qui s'y lit 0 n'a aucun montant à compter ni à lister) devient UNE ligne du
  // tableau, rangée dans le groupe « Sans N° OPE » : son montant est dans l'attribué UB Invest du total, jamais écarté. Elle n'a ni OPE, ni installé, ni engagé, ni payé (aucun `inst` : pas un « installé pas reçu ») ni budget
  // de fiche, donc aucune anomalie ; la pastille grise « sans OPE » (R8, « attribué sans OPE ») la dit. Rien n'est calculé : le montant et les montants par année sont ceux de la ligne de l'envoi. Le filtre Financeur
  // s'applique à la ligne (son `Financeur`, InnovationS à défaut : comme le Dashboard). Le projet de Grist qui porte ce nom (`holder`) n'est qu'une référence à cliquer : le nom de la ligne est le même que l'acronyme du projet,
  // ou un nom d'UB Invest que Grist a retenu (`Noms_UB_Invest`, `Dossiers_UB_Invest`) ; deux projets au même nom (prolongation, réattribution) = aucun n'est désigné. Jamais de ressemblance « proche » : seule la correspondance exacte.
  // Le projet de Grist désigné par des noms d'UB Invest (acronyme, `Noms_UB_Invest`, `Dossiers_UB_Invest`, correspondance exacte) : un seul projet, sinon aucun.
  function holderFinder(dataset) {
    const IH = global.ImportHistoriqueLogic, norm = value => (IH && IH.normalize ? IH.normalize(value) : L.fold(value));
    const split = value => String(value === null || value === undefined ? '' : value).split(/[;\n]+/).map(item => item.trim()).filter(Boolean);
    const holders = new Map();
    ((dataset && dataset.projects) || []).forEach(project => {
      const names = [project.acronyme].concat(split(project.row && project.row[IH ? IH.ALIAS_COLUMN : 'Noms_UB_Invest']), split(project.row && project.row[IH ? IH.LINK_COLUMN : 'Dossiers_UB_Invest']));
      new Set(names.map(norm).filter(Boolean)).forEach(name => { if (!holders.has(name)) holders.set(name, new Map()); holders.get(name).set(project.id, project); });
    });
    return (...wanted) => {
      const mine = new Map();
      wanted.filter(Boolean).forEach(name => (holders.get(norm(name)) || new Map()).forEach((project, id) => mine.set(id, project)));
      const only = mine.size === 1 ? Array.from(mine.values())[0] : null;
      return only ? { id: only.id, label: only.acronyme } : null;
    };
  }
  function bareUnitsOf(lines, dataset, finScope) {
    const findHolder = holderFinder(dataset);
    const text = value => String(value === null || value === undefined ? '' : value).trim();
    return (Array.isArray(lines) ? lines : []).map(line => {
      const amount = num(line.Montant_attribue);
      if (Math.abs(amount) < 0.005) return null; // rien à compter (un négatif masqué se lit 0 : jamais mentionné)
      const name = text(line.Projet), financeur = text(line.Financeur), programme = text(line.Programme);
      const holder = findHolder(name);
      const yearsO = {};
      L.OPE_YEARS.forEach(year => { yearsO[year] = num(line[`Attribue_${year}`]); });
      return {
        id: `sans-ope|${line.id}`, exportId: line.id, bare: true, name, programme, financeur, holder, keys: [], codes: [], lineIds: [], libelle: '', multi: false, projects: [], shares: new Map(), noLine: false, elsewhere: null,
        attP: null, attO: amount, attG: null, attW: null, ubFrom: 'envoi', inEnvoi: true, stale: false, staleFields: [], absent: false, ecart: null, yearsP: {}, yearsO, hasYears: L.OPE_YEARS.some(year => yearsO[year] !== 0), ae: 0, cp: 0, dispoAE: 0, dispoCP: 0, hasConso: false, hasDispo: false,
        instState: 'noline', instRead: null, instWhy: null, instValues: null, inst: null, consoUnread: false, detail: { any: false, ae: 0, cp: 0 },
        bailleur: financeur || 'InnovationS', bailleurFrom: 'export', financeurs: [], exportAtt: amount, cases: [], aside: [], mother: null, motherUnitId: '',
        inScope: finScope.counted({ bailleur: financeur }), search: [name, financeur, programme].join(' ')
      };
    }).filter(Boolean).sort((a, b) => Number(a.exportId) - Number(b.exportId));
  }

  // --- Les OPE du dernier envoi qu'AUCUNE ligne OPE de Grist ne porte encore (Antoine, 23/12/2026 : « c'est vraiment en lecture seule […] donc les totaux devraient être les bons ») ----------------------------------
  // Elles n'étaient ni comptées ni listées (le tableau ne partait que des lignes OPE et des fiches) : le total « Attribué UB Invest » restait sous celui d'UB Invest jusqu'à leur import. Elles sont dans l'attribué,
  // listées dans « Pas encore dans Grist », sans aucune écriture : des sommes de lignes de l'envoi, installé, engagé et payé lus par N° OPE comme pour les autres. Comme une ligne OPE importée, l'OPE compte entière
  // (tous ses financeurs), sous le financeur que dit l'export : l'importer ne change pas le total. Aucune anomalie : le geste est l'import.
  // `input.horsGrist` : l'écran qui sait les afficher les demande (Montants et Finance V2).
  function offGristUnitsOf({ financeurs, known, installes, consommes, findHolder, finScope, seenNeg }) {
    if (!(financeurs instanceof Map)) return [];
    const names = financeurs.names instanceof Map ? financeurs.names : new Map();
    const units = [];
    financeurs.forEach((items, key) => {
      if (known.has(key)) return;
      // Comme une ligne OPE importée : l'OPE entière (tous ses financeurs), rangée sous le financeur de l'export. L'importer ne change donc pas le total.
      const amount = sum(items.map(item => item.att));
      if (Math.abs(amount) < 0.005) return; // rien à compter (un négatif masqué se lit 0)
      const info = names.get(key) || { projets: [], programmes: [] };
      const code = items[0].code, name = info.projets.length > 1 ? `${info.projets.length} projets` : info.projets[0] || '', programme = info.programmes[0] || '';
      const funder = L.bailleurFromExport(financeurs, [key]);
      const yearsO = {};
      L.OPE_YEARS.forEach(year => { yearsO[year] = sum(items.map(item => (item.years && item.years[year]) || 0)); });
      const read = installes instanceof Map ? installes.get(key) : null, got = consommes instanceof Map ? consommes.get(key) : null;
      const value = field => (got && got[field] !== null && got[field] !== undefined ? got[field] : 0);
      const ae = seenNeg(value('AE')), cp = seenNeg(value('CP')), dispoAE = value('dispoAE'), dispoCP = value('dispoCP');
      const instState = read ? read.state : 'unread';
      const instRead = instState === 'read' ? read.value : null, hasConso = ae > 0 || cp > 0 || dispoAE > 0 || dispoCP > 0;
      const inScope = finScope.counted({ bailleur: funder || 'InnovationS' });
      units.push({
        id: `hors-grist|${key}`, offGrist: true, bare: false, name, programme, financeur: funder, holder: findHolder(...info.projets), keys: [key], codes: [code], lineIds: [], libelle: '', multi: false, projects: [], shares: new Map(), noLine: false, elsewhere: null,
        attP: null, attO: amount, attG: null, attW: null, ubFrom: 'envoi', inEnvoi: true, stale: false, staleFields: [], absent: false, ecart: null, yearsP: {}, yearsO, hasYears: L.OPE_YEARS.some(year => yearsO[year] !== 0),
        ae, cp, dispoAE, dispoCP, hasConso, hasDispo: !!(got && got.dispoAE !== null && got.dispoAE !== undefined),
        instState, instRead, instWhy: instState === 'read' ? null : ((read && read.why) || 'empty'), instValues: read && read.values ? read.values : null, inst: instRead !== null && amount > 0 ? instRead : null,
        consoUnread: instState === 'unread' && !hasConso, detail: { any: false, ae: 0, cp: 0 },
        bailleur: funder || 'InnovationS', bailleurFrom: 'export', financeurs: L.financeursOfOpe(financeurs, [key]), exportAtt: amount, cases: [], aside: [], mother: null, motherUnitId: '',
        inScope, search: [code, ...info.projets, programme, funder].join(' ')
      });
    });
    return units.sort((a, b) => a.codes[0].localeCompare(b.codes[0], 'fr'));
  }

  // input : { dataset (DashboardLogic.buildDataset), lignes (Lignes_OPE), grands (Grands_Programmes), depenses (Depenses_OPE), financeurs (DashboardLogic.financeurSplit), installes (DashboardLogic.installeSplit), noOpe (DashboardLogic.noOpeLines : les financements sans N° OPE, R3), bailleur: { innovations, idex } }
  function compute(input) {
    const { dataset, lignes = [], grands = [], depenses = [], financeurs = null, installes = null, consommes = null, noOpe = [], bailleur = {} } = input || {};
    // R4 (Antoine 10/12 ; rappel du fil expert 23/12 : « un négatif n'est ni compté ni affiché d'AUCUN côté tant que le bouton est éteint ») : la valeur d'envoi qui se COMPARE à la copie de Grist se lit comme elle, un négatif vaut 0
    // tant que les négatifs ne sont pas affichés (`NegativeAmounts.read`, la même règle que celle qui a mis la copie de Grist à 0). `negatives` : 'ecartes' | 'inclus' ; à défaut, le réglage courant.
    const seenNeg = value => (global.NegativeAmounts ? global.NegativeAmounts.read(value, (input && input.negatives) || undefined) : value);
    const blank = { available: false, units: [], counts: {}, totals: null, bar: null, outOfScope: { count: 0, amount: 0 }, hasDetail: false, scope: { innovations: true, idex: false } };
    if (!dataset || !dataset.hasOpeAmounts || !L) return blank;
    const finScope = L.financeurScope(bailleur), { includeIdx, includeInn } = finScope; // la même lecture du filtre Financeur que la liste du Dashboard
    const withAE = !!dataset.withAE;
    const rows = L.withBailleurNames(lignes, grands);

    // 1. Une ligne par N° OPE : la première ; le reste (sans N° OPE, ou en double) n'est pas listé mais compte dans la lecture du total (cas 8).
    const infoByKey = new Map(), rowByKey = new Map();
    let tableTotal = 0, unlinked = 0;
    rows.forEach(row => {
      const info = L.lineInfo(row);
      tableTotal += info.attAE;
      if (!info.key || infoByKey.has(info.key)) { unlinked += info.attAE; return; }
      infoByKey.set(info.key, info); rowByKey.set(info.key, row);
    });

    // 2. Unités : un N° OPE = une unité ; les lignes OPE d'un même rang de projet sont comparées ensemble (« multi »), comme dans l'onglet Écarts.
    const entries = [];
    dataset.projects.forEach(project => project.opes.forEach(entry => {
      const keys = Array.from(new Set(entry.lines.map(line => line.key).filter(key => key && infoByKey.has(key))));
      entries.push({ project, entry, keys });
    }));
    const units = [], unitOfKey = new Map();
    const newUnit = (keys, id) => ({ id, keys, shares: new Map(), yearsP: {}, noLine: false, entryBailleur: '' });
    const claim = keys => {
      const held = keys.map(key => unitOfKey.get(key)).find(Boolean);
      if (held) return held;
      const unit = newUnit(keys, keys.join('+'));
      keys.forEach(key => unitOfKey.set(key, unit));
      units.push(unit);
      return unit;
    };
    entries.filter(item => item.keys.length > 1).forEach(item => claim(item.keys.slice().sort()));
    entries.forEach(({ project, entry, keys }) => {
      let unit;
      if (keys.length) unit = claim(keys.length > 1 ? keys.slice().sort() : keys);
      else if (!entry.lines.length && num(entry.typed.budget) > 0) { // projet avec un montant saisi mais sans ligne OPE reliée
        unit = newUnit([], `projet-${project.id}-${entry.rank}`); unit.noLine = true; unit.rank = entry.rank; units.push(unit);
        // Le budget est saisi sur un rang de la fiche (OPE n° 1…) qui n'a aucune ligne reliée ; le même projet peut porter ses lignes sur d'AUTRES rangs. Alors « aucune ligne OPE » serait faux : on dit lesquelles
        // (Antoine, 10/12/2026 : la vue Structure, qui lit tous les rangs, lui montrait l'OPE). Rien n'est ajouté ni déplacé : seul le constat devient exact.
        unit.elsewhere = entries.filter(other => other.project === project && other.entry !== entry && other.keys.length)
          .flatMap(other => other.keys.map(key => ({ code: infoByKey.get(key).code, ligneId: infoByKey.get(key).id, rank: other.entry.rank })));
      } else return;
      if (!unit.entryBailleur) unit.entryBailleur = entry.bailleur || '';
      const share = unit.shares.get(project.id) || { project, amount: 0, ranks: [] };
      share.amount += num(entry.typed.budget); share.ranks.push(entry.rank);
      unit.shares.set(project.id, share);
      PROJECT_YEARS.forEach(year => { unit.yearsP[year] = (unit.yearsP[year] || 0) + num(entry.typed.att[year]); });
    });
    // Lignes OPE que aucun projet ne porte.
    infoByKey.forEach((info, key) => { if (!unitOfKey.has(key)) claim([key]); });

    // 3. Chiffres de chaque unité.
    const detail = detailByKey(depenses), hasDetailTable = (depenses || []).length > 0;
    const ctx = { withAE, hasDetailTable, orphanIds: global.ParentCheck ? global.ParentCheck.orphanIds(dataset.projects.map(project => project.row).filter(Boolean)) : new Set() };
    units.forEach(unit => {
      const lines = unit.keys.map(key => infoByKey.get(key));
      const hasLine = lines.length > 0;
      unit.lineIds = lines.map(line => line.id); unit.codes = lines.map(line => line.code);
      unit.libelle = lines.map(line => line.libelle).filter(Boolean)[0] || '';
      unit.multi = lines.length > 1;
      unit.projects = Array.from(unit.shares.values()).sort((a, b) => b.amount - a.amount || a.project.acronyme.localeCompare(b.project.acronyme, 'fr') || a.project.typeRank - b.project.typeRank)
        .map(share => ({ id: share.project.id, label: share.project.label, acronyme: share.project.acronyme, programme: share.project.programme, amount: share.amount, ranks: share.ranks }));
      unit.attP = unit.shares.size ? sum(Array.from(unit.shares.values()).map(share => share.amount)) : null;
      // C1 (audit du 15/12/2026, avis du fil expert 17/12 : « c'est R1 et R2 appliquées ») : le « attribué UB Invest » est ce que le DERNIER envoi valide dit de l'OPE (somme de ses lignes de financement, négatifs lus selon le
      // réglage), jamais la copie que Grist garde depuis le dernier « Écrire » (`Lignes_OPE.Montant_attribue`, `unit.attG`, le côté Grist). Quand les deux diffèrent, `unit.stale` : « Ligne OPE pas à jour ». Une OPE absente du
      // dernier envoi n'a plus de montant chez UB Invest (R2 : une ligne disparue n'est plus comptée) ; elle n'est jamais « à mettre à jour ». Sans aucun envoi lu (`financeurs` vide), la ligne OPE reste la seule source.
      const exportKeys = Array.from(new Set(unit.keys)), exportItems = key => (financeurs instanceof Map ? financeurs.get(key) || [] : []);
      const fromEnvoi = hasLine && financeurs instanceof Map && financeurs.size > 0;
      unit.exportAtt = sum(exportKeys.map(key => sum(exportItems(key).map(item => item.att)))); // tous financeurs : ce que l'envoi dit de cette OPE
      unit.inEnvoi = fromEnvoi && exportKeys.some(key => financeurs.has(key));
      unit.attG = hasLine ? sum(lines.map(line => line.attAE)) : null;
      unit.ubFrom = fromEnvoi ? 'envoi' : 'ligne';
      unit.attO = !hasLine ? null : (fromEnvoi ? unit.exportAtt : unit.attG);
      unit.ecart = unit.attP !== null && unit.attO !== null ? unit.attO - unit.attP : null;
      unit.yearsO = {};
      L.OPE_YEARS.forEach(year => { unit.yearsO[year] = fromEnvoi ? sum(exportKeys.map(key => sum(exportItems(key).map(item => (item.years && item.years[year]) || 0)))) : sum(lines.map(line => line.attYears[year] || 0)); });
      // `absent` : la ligne OPE de Grist porte un montant mais l'OPE n'est PAS dans le dernier envoi (R2 : plus comptée côté UB Invest). Pas une anomalie de plus : l'attribué lit 0, et « pas reçu » en dit la cause (« pas dans le dernier envoi »).
      unit.absent = fromEnvoi && !unit.inEnvoi && unit.attG > TOLERANCE;
      unit.hasYears = lines.some(line => L.OPE_YEARS.some(year => line.attYears[year] > 0));
      // Engagé, payé et disponible (audit C1 « bis », recette du fil expert 17/12 : « le même défaut, et dans la chaîne d'Antoine ils viennent d'UB Invest ») : ce que le DERNIER envoi dit de l'OPE (`consommes`, la lecture
      // même de l'import, `DashboardLogic.consommeSplit`), la copie de Grist (`*G`) n'étant que le côté Grist. Un champ que l'envoi ne donne pas garde la valeur de Grist (rien n'est inventé) ; une OPE absente du dernier
      // envoi n'a plus rien de tout cela chez UB Invest (R2), comme son attribué. Sans envoi lu, la ligne OPE reste la seule source.
      const readConso = id => {
        if (!(consommes instanceof Map) || !unit.inEnvoi) return null;
        const got = exportKeys.map(key => { const item = consommes.get(key); return item ? item[id] : null; });
        return got.length && got.every(value => value !== null && value !== undefined) ? sum(got) : null;
      };
      const conso = { ae: readConso('AE'), cp: readConso('CP'), dispoAE: readConso('dispoAE'), dispoCP: readConso('dispoCP') };
      unit.aeG = sum(lines.map(line => line.AE)); unit.cpG = sum(lines.map(line => line.CP));
      unit.dispoAEG = sum(lines.map(line => line.dispoAE)); unit.dispoCPG = sum(lines.map(line => line.dispoCP));
      const noConso = unit.absent && consommes instanceof Map;
      unit.ae = noConso ? 0 : (conso.ae !== null ? conso.ae : unit.aeG); unit.cp = noConso ? 0 : (conso.cp !== null ? conso.cp : unit.cpG);
      unit.dispoAE = noConso ? 0 : (conso.dispoAE !== null ? conso.dispoAE : unit.dispoAEG); unit.dispoCP = noConso ? 0 : (conso.dispoCP !== null ? conso.dispoCP : unit.dispoCPG);
      const fromEnvoiConso = Object.keys(conso).some(id => conso[id] !== null);
      unit.hasConso = noConso ? false : (fromEnvoiConso ? unit.ae > 0 || unit.cp > 0 || unit.dispoAE > 0 || unit.dispoCP > 0 : lines.some(line => line.hasConso));
      unit.hasDispo = noConso ? false : (conso.dispoAE !== null || lines.some(line => line.hasDispo));
      // « Ligne OPE pas à jour » : l'OPE est dans le dernier envoi ET la ligne OPE de Grist ne dit pas la même chose (attribué, engagé, payé ou disponible que l'envoi donne). `staleFields` dit lesquels, dans l'ordre
      // de la chaîne ; le bouton écrit la ligne OPE avec la lecture de l'envoi (celle de l'import), annulable.
      // Clé par clé (deux lignes OPE d'un même rang ne se compensent jamais) et sur la base de ce que le bouton ÉCRIT : la somme de toutes les lignes de l'OPE dans l'envoi, négatifs compris (`consommes.att`), jamais le
      // montant lu selon le réglage des négatifs (audit, contre-essai du 17/12 : une ligne OPE à 39 650 = 45 750 − 6 100 ne devient « pas à jour » pour toujours quand les négatifs sont masqués).
      // `attW` : ce que le bouton écrit sur l'attribué.
      const rawAtt = key => { const item = consommes instanceof Map ? consommes.get(key) : null; return item && item.att !== null && item.att !== undefined ? item.att : sum(exportItems(key).map(entry => entry.att)); };
      unit.attW = !hasLine ? null : (fromEnvoi ? sum(exportKeys.map(key => (financeurs.has(key) ? rawAtt(key) : 0))) : unit.attG);
      // R4 (recette du fil expert, 23/12/2026) : une OPE dont CHAQUE ligne de l'envoi est négative (recette d'un autre programme) n'est ni affichée ni comptée tant que les négatifs sont écartés : pas de ligne, pas de ✓, pas dans
      // « N OPE ». Seulement quand rien d'autre ne la tient (aucun budget de fiche projet à comparer) ; quand les négatifs sont affichés, elle se compare comme n'importe quelle OPE.
      const sentKeys = exportKeys.filter(key => financeurs instanceof Map && financeurs.has(key));
      unit.negOnly = fromEnvoi && unit.inEnvoi && sentKeys.length > 0 && sentKeys.every(key => rawAtt(key) < 0);
      // Tenue par un budget de fiche projet (> 0) : la ligne reste (le budget de Grist ne disparaît pas) mais son côté UB Invest est vide et silencieux (`negHeld`) : aucun écart, aucune anomalie de montant, aucun ✓,
      // aucun bouton qui écrit ; recette du fil expert 23/12/2026, règle à valider par Antoine.
      unit.hiddenNeg = unit.negOnly && seenNeg(-1) === 0 && !(unit.attP > TOLERANCE);
      unit.negHeld = unit.negOnly && seenNeg(-1) === 0 && unit.attP > TOLERANCE;
      const stale = new Set();
      if (fromEnvoi) {
        exportKeys.forEach(key => {
          const info = infoByKey.get(key), item = consommes instanceof Map ? consommes.get(key) : null;
          if (!info || !financeurs.has(key)) return;
          if (!near(info.attAE, seenNeg(rawAtt(key)))) stale.add('att');
          // Le disponible négatif n'est pas un « montant négatif » (un dépassement, il se lit tel quel) : seuls l'attribué, l'engagé et le payé se lisent selon le réglage.
          if (item) [['ae', 'AE', info.AE, true], ['cp', 'CP', info.CP, true], ['dispoAE', 'dispoAE', info.dispoAE, false], ['dispoCP', 'dispoCP', info.dispoCP, false]].forEach(([id, field, was, amount]) => { if (item[field] !== null && item[field] !== undefined && !near(amount ? seenNeg(item[field]) : item[field], was)) stale.add(id); });
        });
      }
      unit.staleFields = ['att', 'ae', 'cp', 'dispoAE', 'dispoCP'].filter(id => stale.has(id));
      unit.stale = unit.staleFields.length > 0;
      // Installé sur l'OPE = le « Montant total » d'UB Invest, LU dans le dernier envoi valide (R5) : jamais recalculé. `instRead` : ce que l'envoi dit (somme des « Montants totaux » des OPE de l'unité, seulement quand
      // chacune est lue) ; `instState` : 'read' | 'unread' (« non lu » : colonne absente ou vide, OPE absente du dernier envoi) | 'divergent' | 'noline'. `inst` : ce qui se compare à l'attribué : un attribué > 0 (pas de faux
      // écart sur une ligne jamais importée) ; sinon null.
      const reads = hasLine && installes instanceof Map ? Array.from(new Set(unit.keys)).map(key => installes.get(key)) : [];
      unit.instState = !hasLine ? 'noline' : (reads.length && reads.every(item => item && item.state === 'read') ? 'read' : (reads.some(item => item && item.state === 'divergent') ? 'divergent' : 'unread'));
      unit.instRead = unit.instState === 'read' ? sum(reads.map(item => item.value)) : null;
      // La CAUSE d'un installé « pas reçu » (Antoine, 14/12 : « remonter à la source ») : 'no-column' | 'not-sent' | 'empty' | 'divergent' (dites par `installeSplit`), ou 'absent' (OPE absente du dernier envoi) ou
      // 'no-shipment' (aucun envoi dans Grist). `instValues` : les totaux qui divergent, pour les dire.
      const badAt = reads.findIndex(item => !(item && item.state === 'read')), firstBad = unit.instState === 'divergent' ? reads.find(item => item && item.state === 'divergent') : (badAt >= 0 ? reads[badAt] : undefined);
      const noItem = installes instanceof Map && installes.size ? 'absent' : 'no-shipment';
      unit.instWhy = unit.instState === 'read' || unit.instState === 'noline' ? null : (firstBad ? (firstBad.why || 'empty') : noItem);
      unit.instValues = unit.instWhy === 'divergent' && firstBad ? firstBad.values : null;
      unit.inst = unit.instRead !== null && unit.attO > 0 ? unit.instRead : null;
      // Engagé et payé d'une OPE dont RIEN n'a été reçu (recette R5, 14/12/2026) : « pas reçu », jamais un 0 qui se lirait comme une valeur. Rien reçu = l'installé n'est pas lu ET aucun consommé, payé ni disponible n'est là
      // (`hasConso` faux). Un montant reçu n'est JAMAIS caché : « Installe » est aussi vide quand les exercices divergent, alors que le consommé est bien arrivé ; un installé lu (même 0) a ses lignes reçues : son 0 est une valeur.
      unit.consoUnread = hasLine && unit.instState === 'unread' && !unit.hasConso;
      unit.programme = unit.projects.length ? unit.projects[0].programme || '' : '';
      unit.detail = { any: unit.keys.some(key => detail.has(key)), ae: sum(unit.keys.map(key => (detail.get(key) || { ae: 0 }).ae)), cp: sum(unit.keys.map(key => (detail.get(key) || { cp: 0 }).cp)) };
      // Le financeur réel (Antoine, 08/12/2026 : « avec le filtre InnovationS, ça ne devrait même pas apparaître » : OPE-2021-0730 est au MESRI) : celui noté sur la ligne OPE ; à défaut celui de l'export d'UB Invest
      // (un bailleur non noté ne vaut pas InnovationS quand l'export dit autre chose) ; à défaut celui du projet ; sinon InnovationS (on ne sait rien).
      const rawBailleur = hasLine ? L.bailleurFromLines(unit.keys.map(key => rowByKey.get(key))) : '';
      const exportBailleur = rawBailleur || !hasLine ? '' : L.bailleurFromExport(financeurs, unit.keys);
      unit.bailleur = rawBailleur || exportBailleur || unit.entryBailleur || 'InnovationS';
      unit.bailleurFrom = rawBailleur ? 'ligne' : (exportBailleur ? 'export' : (unit.entryBailleur ? 'projet' : 'defaut'));
      unit.inScope = finScope.counted({ bailleur: unit.bailleur });
      unit.financeurs = L.financeursOfOpe(financeurs, unit.keys);
      unit.cases = casesOf(unit, ctx); unit.aside = asideOf(unit, ctx);
    });

    for (let i = units.length - 1; i >= 0; i--) if (units[i].hiddenNeg) units.splice(i, 1); // R4 : une OPE toute négative, négatifs écartés, n'existe d'aucun côté (ni listée, ni comptée, ni « masquée »)
    // 4. Périmètre, totaux, compteurs, lecture du total.
    const bareAll = bareUnitsOf(noOpe, dataset, finScope), bareShown = bareAll.filter(unit => unit.inScope), bareOut = bareAll.filter(unit => !unit.inScope);
    const offAll = !input.horsGrist ? [] : offGristUnitsOf({ financeurs, known: new Set(infoByKey.keys()), installes, consommes, findHolder: holderFinder(dataset), finScope, seenNeg }), offShown = offAll.filter(unit => unit.inScope);
    const opeShown = units.filter(unit => unit.inScope);
    // Numéro peut-être mal saisi (recette du fil expert, 23/12) : une OPE du projet est absente de l'envoi, et une autre à son nom n'est pas dans Grist : les deux lignes le disent.
    units.forEach(unit => { unit.otherCodes = unit.absent ? offShown.filter(off => off.holder && unit.projects.some(project => project.id === off.holder.id)).flatMap(off => off.codes) : []; });
    const out = units.filter(unit => !unit.inScope).concat(offAll.filter(unit => !unit.inScope));
    const severity = unit => (unit.cases.some(key => CASE_BY_KEY.get(key).tone === 'bad') ? 0 : (unit.cases.length ? 1 : 2));
    const sortKey = unit => unit.codes[0] || `~${unit.projects[0] ? unit.projects[0].acronyme : ''}`;
    opeShown.sort((a, b) => severity(a) - severity(b) || sortKey(a).localeCompare(sortKey(b), 'fr'));
    const shown = opeShown.concat(offShown, bareShown); // les OPE pas encore dans Grist et les financements sans N° OPE : à la suite, leurs groupes sont les derniers du tableau
    // « rattaché à … » (Antoine, 10/12/2026) : le projet affiché d'une unité qui a un `Projet parent` hors de l'unité. `mother` = le parent (toujours dit, même sans unité à lui) ; `motherUnitId` = l'unité qui porte ce parent
    // (celle qui a une ligne OPE d'abord), dans le périmètre affiché : c'est sous elle que le tableau range le fils. Rien d'autre n'en dépend : aucun montant, aucune anomalie.
    const projectById = new Map(dataset.projects.map(project => [project.id, project]));
    const unitsOfProject = new Map();
    shown.forEach(unit => unit.projects.forEach(project => { if (!unitsOfProject.has(project.id)) unitsOfProject.set(project.id, []); unitsOfProject.get(project.id).push(unit); }));
    units.forEach(unit => {
      unit.mother = null; unit.motherUnitId = '';
      const raw = unit.projects[0] ? projectById.get(unit.projects[0].id) : null;
      const parent = raw && raw.parentId && raw.parentId !== raw.id ? projectById.get(raw.parentId) : null;
      if (!parent || unit.projects.some(project => project.id === parent.id)) return; // le parent et le fils d'une même OPE (réattribution) sont déjà dans la même ligne
      unit.mother = { id: parent.id, label: parent.acronyme };
      const held = (unitsOfProject.get(parent.id) || []).filter(other => other !== unit);
      const best = held.find(other => !other.noLine) || held[0];
      if (best) unit.motherUnitId = best.id;
    });
    const counts = {};
    CASES.forEach(item => { counts[item.key] = shown.filter(unit => unit.cases.includes(item.key)).length; });
    const totals = Object.assign(totalsOf(shown), { ok: opeShown.filter(unit => !unit.cases.length).length });
    totals.years = {}; // total attribué de chaque année : OPE (Attribue_<année>) et Projets (budget saisi par année, les années de budget de la fiche seulement)
    L.OPE_YEARS.forEach(year => { totals.years[year] = { o: sum(shown.map(unit => unit.yearsO[year] || 0)), p: PROJECT_YEARS.includes(year) ? sum(shown.map(unit => unit.yearsP[year] || 0)) : null }; });
    const otherAmount = sum(out.map(unit => unit.attO || 0));
    const bar = { tableTotal, shown: totals.attO, other: otherAmount, unlinked };
    return { available: true, scope: { innovations: includeInn, idex: includeIdx }, units: shown, counts, totals, bar, outOfScope: { count: out.length, amount: otherAmount, bare: bareOut.length, bareAmount: sum(bareOut.map(unit => unit.attO)) }, hasDetail: hasDetailTable, withAE };
  }

  // --- Totaux d'UB Invest saisis à la main (04/12/2026) ------------------------------------------------------------------------
  // Antoine lit sur le site d'UB Invest le total attribué de chaque année ; il le tape ici pour le comparer au total OPE (export) et au total Projets.
  // Gardé par financeur : { inn: { 2023: 732000 }, idex: { … } } ; « les deux » = somme des deux saisies.
  const FIN_KEYS = ['inn', 'idex'];

  // « 753 086 », « 753 086,18 », « 1.234.567 », « 753086 € » → nombre ; vide → null ; texte incompréhensible → NaN.
  // Un seul séparateur suivi de trois chiffres est un séparateur de milliers (« 1.234 » = 753) ; sinon c'est la virgule des centimes.
  function parseAmount(raw) {
    let text = String(raw === null || raw === undefined ? '' : raw).replace(/[\s  ]/g, '').replace(/€|euros?|eur/gi, '');
    if (!text) return null;
    const negative = /^[-−–]/.test(text);
    text = text.replace(/^[-−–+]/, '');
    if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return NaN;
    const cut = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','));
    let integer = text, decimals = '';
    if (cut >= 0) {
      const last = text[cut], other = last === '.' ? ',' : '.', tail = text.slice(cut + 1);
      if (text.includes(other) || (text.split(last).length === 2 && tail.length !== 3)) { integer = text.slice(0, cut); decimals = tail; }
    }
    if (integer && !/^\d+$/.test(integer) && !/^\d{1,3}([.,]\d{3})+$/.test(integer)) return NaN;
    if (decimals && !/^\d{1,2}$/.test(decimals)) return NaN;
    const value = Number(`${integer.replace(/[.,]/g, '') || '0'}${decimals ? `.${decimals}` : ''}`);
    return negative ? -value : value;
  }
  // Ce qui est lisible dans Grist : { inn, idex } de { année: nombre } ; tout le reste est écarté.
  function cleanUbTotals(raw) {
    let source = raw;
    if (typeof source === 'string') { try { source = JSON.parse(source || '{}'); } catch (err) { source = {}; } }
    const out = { inn: {}, idex: {} };
    if (!source || typeof source !== 'object') return out;
    FIN_KEYS.forEach(key => {
      const map = source[key];
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(year => { const n = Number(map[year]); if (Number.isFinite(n) && map[year] !== null && map[year] !== '' && /^\d{4}$/.test(year)) out[key][Number(year)] = n; });
    });
    return out;
  }
  const hasUbTotals = totals => FIN_KEYS.some(key => Object.keys((totals || {})[key] || {}).length > 0);
  // Total saisi pour une année selon le financeur choisi (inn | idex | both) ; null = rien de saisi.
  function ubOfYear(entered, mode, year) {
    const get = key => (entered && entered[key] && Object.prototype.hasOwnProperty.call(entered[key], year) ? entered[key][year] : null);
    if (mode === 'both') { const a = get('inn'), b = get('idex'); return a === null && b === null ? null : (a || 0) + (b || 0); }
    return get(mode === 'idex' ? 'idex' : 'inn');
  }
  // Une ligne par année + un total (des seules années saisies, pour ne pas comparer un total partiel à un total complet).
  // Écart = UB Invest − autre source ; null quand l'une des deux manque.
  function compareUb(model, entered, mode) {
    const years = model && model.totals && model.totals.years ? model.totals.years : {};
    const rows = Object.keys(years).map(Number).sort((a, b) => a - b).map(year => {
      const ub = ubOfYear(entered, mode, year), o = years[year].o, p = years[year].p;
      const eo = ub === null ? null : ub - o, ep = ub === null || p === null ? null : ub - p;
      const differs = (eo !== null && Math.abs(eo) > TOLERANCE) || (ep !== null && Math.abs(ep) > TOLERANCE);
      return { year, ub, o, p, eo, ep, differs };
    });
    const set = rows.filter(row => row.ub !== null);
    const sumOf = pick => set.reduce((total, row) => total + pick(row), 0);
    const withP = set.filter(row => row.p !== null);
    const total = set.length ? {
      ub: sumOf(row => row.ub), o: sumOf(row => row.o), eo: sumOf(row => row.ub - row.o),
      p: withP.length ? withP.reduce((t, row) => t + row.p, 0) : null, ep: withP.length ? withP.reduce((t, row) => t + (row.ub - row.p), 0) : null
    } : null;
    return { rows, total, entered: set.length, differing: rows.filter(row => row.differs).length };
  }

  // Les anomalies d'un filtre : une unité reste si elle porte l'une des anomalies choisies (clés de CASES) ; aucune choisie = tout.
  function filterUnits(units, picked, query) {
    const wanted = Array.from(picked || []);
    const q = L ? L.fold(query || '') : String(query || '').toLowerCase();
    return units.filter(unit => {
      if (wanted.length && !unit.cases.some(n => wanted.includes(n))) return false;
      if (!q) return true;
      const hay = L.fold([unit.codes.join(' '), unit.libelle, unit.projects.map(project => project.label).join(' '), unit.search || ''].join(' '));
      return hay.includes(q);
    });
  }

  global.ControlGestionLogic = { CASES, CASE_BY_KEY, FAMILIES, ASIDE, NO_PROGRAMME, NO_PROJECT, NOT_IN_GRIST, NO_OPE, TOLERANCE, PROJECT_YEARS, FIN_KEYS, compute, filterUnits, casesOf, asideOf, totalsOf, groupByProgramme, lastImportDate, detailByKey, parseAmount, cleanUbTotals, hasUbTotals, ubOfYear, compareUb };
})(window);
