/**
 * Finance V2 — règles d'affichage (pures : ni DOM, ni Grist ; testées dans tests/suite-finance-v2.js).
 *
 * Antoine (23/12/2026, maquette validée) : « un onglet en haut financeV2 sans toucher à l'autre […] les données sont connectées des deux côtés proprement ». Un seul tableau, une ligne = une OPE
 * sous son programme ; l'en-tête EST la chaîne d'un euro : budget de la fiche (Grist) → attribué → installé → engagé → payé (UB Invest).
 *
 * AUCUN calcul de montant ici. Les chiffres viennent des fonctions du Contrôle de gestion, sur les mêmes tables :
 *  - une unité par OPE, ses montants et ses anomalies : `ControlGestionLogic.compute` (dernier envoi valide, installé lu tel quel, OPE absente de l'envoi, financements sans N° OPE) ;
 *  - les totaux : `ControlGestionLogic.totalsOf` (des sommes de lignes).
 * D'où la règle vérifiée par les tests : mêmes filtres = mêmes totaux que le Contrôle, à l'euro ; un montant qui change dans le dernier envoi bouge des deux côtés.
 * Ce fichier ne fait que choisir (filtres), ranger (programme ou axe) et dire, pour chaque ligne, LA chose qui coince le plus en amont de la chaîne.
 *
 * Exercices (règle du fil expert, 23/12/2026) : tous = le cumul de l'OPE chez UB Invest. Des exercices choisis = l'attribué de ces années et, pour l'engagé et le payé, l'Import BO (`Depenses_OPE`),
 * seule source par exercice : jamais les deux dans un même total, et l'en-tête dit laquelle. Installé, taux et anomalies portent toujours sur tous les exercices.
 * « Détail BO » (menu des exercices, éteint par défaut, Antoine 23/12/2026) : éteint, ni ces deux colonnes sur une vue par exercice, ni l'engagé et le payé par exercice dans la ligne ouverte.
 *
 * Les retards (R8, en gris : à surveiller, jamais une anomalie) se lisent sur l'exercice EN COURS dans l'Import BO ; muets s'il ne couvre pas cet exercice.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic, C = global.ControlGestionLogic;
  const TYPES = ['RH', 'Projet', 'Reversement'], NO_TYPE = 'Sans type', NO_STATUS = 'Sans statut', NO_AXE = 'Sans axe';
  const text = value => (value === null || value === undefined ? '' : String(value)).trim();
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const sum = (list, fn) => list.reduce((total, item) => total + (fn(item) || 0), 0);
  const eur = value => L.eur(value);
  const uniq = list => Array.from(new Set(list.filter(Boolean)));

  const defaults = () => ({ fin: 'inn', neg: false, years: [], q: '', prog: [], statut: [], type: [], group: 'prog', bo: false, planYear: 0 });
  // Une valeur relue de Grist (texte JSON) ou d'ailleurs → des réglages complets ; tout ce qui n'est pas compris reprend sa valeur de départ.
  function clean(raw) {
    let source = raw;
    if (typeof source === 'string') { try { source = JSON.parse(source || '{}'); } catch (err) { source = {}; } }
    const out = defaults();
    if (!source || typeof source !== 'object') return out;
    if (['inn', 'idex', 'both'].includes(source.fin)) out.fin = source.fin;
    out.neg = source.neg === true;
    if (source.group === 'axe') out.group = 'axe';
    out.bo = source.bo === true;   // « Détail BO » (Antoine, 23/12/2026 : « par défaut on ne l'a pas »)
    out.q = typeof source.q === 'string' ? source.q : '';
    const known = global.CoreYears.list();
    if (Number(source.planYear) > 2000) out.planYear = Number(source.planYear);   // l'exercice du plan d'engagement (onglet Notes)
    if (Array.isArray(source.years)) out.years = uniq(source.years.map(Number)).filter(year => known.includes(year)).sort((a, b) => a - b);
    if (out.years.length === known.length) out.years = [];   // toutes les années = tous les exercices, le reste non réparti compris
    ['prog', 'statut', 'type'].forEach(key => { if (Array.isArray(source[key])) out[key] = uniq(source[key].map(text)); });
    return out;
  }

  // --- Les données : les mêmes lectures que le Contrôle de gestion, avec le réglage « négatifs » de CETTE page -------------------------------------------------
  // raw : { projets, programmes, lignes, depenses, grands, refNames, exportRaw, noOpeRaw } (bruts, tels que la page Finance les a lus). Rend le modèle du Contrôle + de quoi détailler une ligne.
  // Une seule lecture gardée : tant que les tables et ces deux réglages n'ont pas changé, une lettre de plus dans la recherche ne refait pas les calculs du Contrôle.
  let last = null;
  function read(raw, settings) {
    const key = [settings.fin, settings.neg].concat(['projets', 'programmes', 'lignes', 'depenses', 'grands', 'refNames', 'exportRaw', 'noOpeRaw'].map(name => raw[name]));
    if (!last || last.key.some((value, i) => value !== key[i])) last = { key, value: compute(raw, settings) };
    return Object.assign({}, last.value);
  }
  function compute(raw, settings) {
    const at = settings.neg ? 'inclus' : 'ecartes', kept = (source, rows) => (global.NegativeAmounts ? global.NegativeAmounts.apply(source, rows || [], at) : rows || []);
    const lignes = kept('lignes', raw.lignes), depenses = kept('depenses', raw.depenses), lines = kept('export', raw.exportRaw), noOpe = kept('export', raw.noOpeRaw);
    const financeurs = L.financeurSplit(lines), decisions = L.decisionSplit(lines), opeDates = L.opeDatesSplit(lines);
    const dataset = L.buildDataset({ projets: raw.projets || [], programmes: raw.programmes || [], lignes, depenses, grandsProgrammes: raw.grands || [], refNames: raw.refNames || {}, financeurs, decisions, opeDates });
    const model = C.compute({ dataset, lignes, grands: raw.grands || [], depenses, financeurs, installes: L.installeSplit(raw.exportRaw || []), consommes: L.consommeSplit(raw.exportRaw || []), noOpe, horsGrist: true, negatives: at, bailleur: { innovations: settings.fin !== 'idex', idex: settings.fin !== 'inn' } }); // `negatives` : le réglage de CET écran (R4 : la valeur d'envoi comparée à la copie de Grist se lit comme elle)
    return { model, dataset, lignes, depenses, lines, decisions, opeDates, bo: boByYear(depenses), boDate: boDate(raw.depenses), projects: new Map(dataset.projects.map(project => [project.id, project])), ligneById: new Map(lignes.map(row => [Number(row.id), row])) };
  }
  // L'Import BO par OPE et par exercice : des sommes de lignes, rien d'autre. Map(N° OPE → { année: { ae, cp } }).
  function boByYear(depenses) {
    const out = new Map();
    (depenses || []).forEach(row => {
      const key = L.opeKey(row.Code_operation), year = num(row.Exercice);
      if (!key || !year) return;
      if (!out.has(key)) out.set(key, {});
      const item = out.get(key)[year] || (out.get(key)[year] = { ae: 0, cp: 0 });
      item.ae += num(row.AE_consomme); item.cp += num(row.CP_consomme);
    });
    return out;
  }
  // La date des données de l'Import BO (la plus récente de ses lignes), AAAA-MM-JJ ; '' = inconnue.
  function boDate(depenses) {
    const last = (depenses || []).reduce((max, row) => Math.max(max, num(row.Donnees_au)), 0);
    return last ? new Date(last * 1000).toISOString().slice(0, 10) : '';
  }
  const frDate = iso => text(iso).split('-').reverse().join('/');

  // --- Une ligne du tableau ------------------------------------------------------------------------------------------------------------------------------
  const addYears = units => units.reduce((out, unit) => { Object.entries(unit.yearsO || {}).forEach(([year, value]) => { out[year] = (out[year] || 0) + num(value); }); return out; }, {});
  const isClosed = statut => /clotur|cloture/.test(L.fold(statut));
  // ctx : ce que `read` rend, plus { now: année en cours, today: AAAA-MM-JJ, waiting: Map(id de projet → [N° OPE]) }.
  // `bares` : les financements d'UB Invest sans N° OPE au nom de ce projet sans OPE. Le Contrôle en fait deux lignes (le budget d'un côté, l'attribué de l'autre) ; ici le projet n'est dit qu'une fois,
  // avec ses deux montants. Les totaux restent la somme des mêmes unités (`row.units`).
  // `waiting` : de même, ses OPE du dernier envoi pas encore dans Grist (Antoine, 23/12/2026 : le total doit être celui d'UB Invest) ; une OPE de cette sorte sans projet reconnu fait sa propre ligne.
  function rowOf(unit, ctx, joined, waiting) {
    const bares = unit.bare ? [unit] : joined || [], offs = unit.offGrist ? [unit] : waiting || [];
    const keys = offs.length ? offs.flatMap(item => item.keys) : unit.keys;
    const projects = unit.projects.map(item => ctx.projects.get(item.id)).filter(Boolean), first = projects[0] || (unit.holder ? ctx.projects.get(unit.holder.id) : null) || null;
    const lignes = unit.lineIds.map(id => ctx.ligneById.get(Number(id))).filter(Boolean);
    const types = global.OpeType ? uniq(lignes.map(row => global.OpeType.typeOf(row))) : [];
    const known = unit.bare || unit.offGrist ? ctx.programmeOf(unit.programme) : '';
    const dates = L.datesOfOpe(ctx.opeDates, keys), byYear = {};
    keys.forEach(key => Object.entries(ctx.bo.get(key) || {}).forEach(([year, item]) => { const to = byYear[year] || (byYear[year] = { ae: 0, cp: 0 }); to.ae += item.ae; to.cp += item.cp; }));
    const row = {
      id: unit.id, unit, bares, offs, keys, units: unit.bare ? bares : [unit].concat(bares, unit.offGrist ? [] : offs), yearsO: bares.length || offs.length ? addYears(bares.concat(offs)) : unit.yearsO, projects, byYear, start: dates.start, end: dates.end || uniq(lignes.map(item => L.isoDate(item.Date_fin_OPE))).sort().pop() || '',
      name: projects.length ? projects[0].label : (unit.bare || unit.offGrist ? (unit.holder ? unit.holder.label : unit.name || 'Projet non précisé') : unit.libelle || ctx.nameInUb(unit) || 'Sans projet'), more: Math.max(0, projects.length - 1),
      titles: uniq(projects.map(project => project.titre || project.acronyme)).join(' ; '),
      codes: (offs.length ? offs.flatMap(item => item.codes) : unit.codes).filter(Boolean), financeur: unit.bailleur || '', type: types[0] || (unit.bare || unit.noLine || unit.offGrist ? '' : NO_TYPE), types,
      programme: unit.bare || unit.offGrist ? (first ? first.programme : known) || (unit.bare ? C.NO_OPE : C.NOT_IN_GRIST) : (projects.length ? unit.programme || C.NO_PROGRAMME : C.NO_PROJECT),
      statuts: uniq(projects.map(project => project.statut)), closed: projects.length > 0 && projects.every(project => isClosed(project.statut))
    };
    row.axe = first && !(unit.bare && !unit.holder) ? first.axe || NO_AXE : (ctx.axeOf(row.programme) || NO_AXE);
    // Une OPE de Grist que le dernier envoi ne porte pas (R2) : rien n'est affiché côté UB Invest, ni 0, ni copie de Grist.
    row.gone = !unit.bare && !unit.noLine && unit.ubFrom === 'envoi' && !unit.inEnvoi;
    // l'engagé et le payé sont-ils reçus ?
    row.known = offs.length ? offs.every(item => !item.consoUnread) : !unit.bare && !unit.noLine && !row.gone && !unit.consoUnread;
    const got = field => (row.known ? (offs.length ? sum(offs, item => item[field]) : unit[field]) : null);
    row.values = {
      g: unit.attP, att: bares.length || offs.length ? sum(bares.concat(offs), item => item.attO) : (unit.noLine || row.gone ? null : unit.attO),
      inst: offs.length ? (!bares.length && offs.every(item => item.inst !== null) ? sum(offs, item => item.inst) : null) : unit.inst, ae: got('ae'), cp: got('cp')
    };
    row.search = L.fold([row.name, row.titles, projects.map(project => `${project.label} ${project.typeText || ''}`).join(' '), row.codes.join(' '), unit.libelle, unit.search, bares.concat(offs).map(item => item.search || item.name).join(' '), row.programme].join(' '));
    row.missing = missingOf(row);
    const issues = issuesOf(row, ctx);
    row.issue = issues[0] || null; row.also = issues.slice(1);
    row.off = uniq(issues.filter(issue => !issue.grey && issue.step).map(issue => issue.step));   // les colonnes dont le montant est en cause : TOUTES, pas seulement celle de la première chose à faire
    row.quiet = row.issue ? '' : quietOf(row, ctx);
    return row;
  }

  // --- Ce qui coince, du plus en amont au plus en aval de la chaîne. UNE chose à faire par ligne (la première), mais TOUS les montants en cause sont orange dans leur colonne ----------------------------
  // Antoine, 23/12/2026 : « là il dit ok deuxième colonne alors que pas les mêmes montants ? » : la coche d'« Installé » ne regardait que la première chose à faire de chaque ligne.
  // who : 'moi' = le widget l'écrit d'un clic ; 'autre' = à faire remonter (message à copier, aucune écriture) ; 'suivi' = un retard (gris). grey : jamais orange.
  // step : la colonne dont le montant est en cause, '' si aucun ne l'est. Sa cellule est orange, et son compteur compte exactement ces cellules (recette du fil expert, 23/12/2026) ; les retards ont le leur, gris.
  function issuesOf(row, ctx) {
    const unit = row.unit, out = [], has = key => unit.cases.includes(key), code = row.codes.join(' et ');
    // Une attribution négative (recette d'un autre programme) est hors reporting : masquée, elle ne se dit nulle part ; affichée, c'est un projet comme les autres (la fiche se compare), sauf pour ce
    // qui n'a pas de sens sur un montant négatif : « Engagé > attribué » et le taux.
    if (!ctx.neg && unit.attW < 0) return [];
    // OPE du dernier envoi pas encore dans Grist : le geste est l'import ; une colonne dont le montant diffère reste orange (une coche = les mêmes montants).
    if (row.offs.length) {
      const { att, inst, ae, cp } = row.values;
      const waits = [{ key: 'attend', step: 'att', who: 'moi', label: 'OPE à importer', codes: row.codes, why: `${code} : ${eur(att)} dans UB Invest (dernier envoi), et aucune ligne OPE à ce numéro dans Grist.` }];
      if (inst !== null && Math.abs(inst - att) > C.TOLERANCE) waits.push({ key: 'install', step: 'inst', who: 'autre', label: 'Installé ≠ attribué', to: 'la gestion', ask: 'Peux-tu vérifier le montant de l\'OPE ?', why: `${eur(att)} attribués, ${eur(inst)} installés sur l'OPE.` });
      if (ae !== null && !(att < 0) && ae > att + C.TOLERANCE) waits.push({ key: 'ae', step: 'ae', who: 'autre', label: 'Engagé > attribué', to: 'la gestion', ask: 'Peux-tu vérifier les engagements de cette OPE ?', why: `${eur(ae)} engagés pour ${eur(att)} attribués.` });
      if (cp !== null && cp > ae + C.TOLERANCE) waits.push({ key: 'cp', step: 'cp', who: 'autre', label: 'Payé > engagé', to: 'la gestion', ask: 'Peux-tu vérifier les paiements de cette OPE ?', why: `${eur(cp)} payés pour ${eur(ae)} engagés.` });
      return waits;
    }
    if (row.bares.length) return [{ key: 'bare', step: 'ae', who: 'suivi', grey: true, label: 'Attribué sans N° OPE', to: 'la DR', ask: 'Peux-tu créer l\'OPE, ou la rattacher au projet, dans UB Invest ?', why: `${eur(row.values.att)} attribués dans UB Invest, sans N° d'OPE : l'OPE n'est pas encore créée, ou pas encore rattachée au projet.${unit.bare ? '' : ' Rapproché du projet par son nom exact.'}` }];
    // Antoine, 23/12/2026 : une OPE de Grist que le dernier envoi ne porte pas, « ce n'est pas du tout censé arriver, sauf erreur de saisie sur UB Invest » : orange, à vérifier. Rien d'affiché côté UB Invest, donc aucun écart chiffré.
    if (row.gone) return [{ key: 'gone', step: 'att', who: 'autre', label: 'Pas dans l\'envoi', to: 'la DR', ask: 'Peux-tu rattacher cette OPE à son projet dans UB Invest ?', why: `${code || 'Cette OPE'} n'est pas dans le dernier envoi d'UB Invest : numéro mal saisi, ou OPE pas encore rattachée au projet.`, asks: [
      { to: 'la DR', short: 'OPE à rattacher', why: `${code || 'cette OPE'} est sur ce projet dans Grist, et pas encore rattachée dans UB Invest.`, ask: 'Peux-tu rattacher cette OPE à son projet dans UB Invest ?' },
      { to: 'la gestion', short: 'Numéro à vérifier', why: `le N° ${code || 'de cette OPE'} n'existe pas dans le dernier envoi d'UB Invest.`, ask: 'Peux-tu vérifier le numéro de cette OPE ?' },
      { to: 'la personne qui suit le projet', short: 'Fiche à relire', why: `la fiche du projet porte ${code || 'une OPE'}, qui n'est pas dans le dernier envoi d'UB Invest.`, ask: 'Peux-tu vérifier le N° OPE de la fiche projet ?' }] }];
    if (has('sans-ope')) {
      const waiting = (ctx.waiting && row.projects.flatMap(project => ctx.waiting.get(project.id) || [])) || [];
      if (unit.elsewhere && unit.elsewhere.length) return [{ key: 'rang', step: 'att', who: 'moi', label: 'OPE mal rangée', why: `${eur(unit.attP)} de budget sur l'OPE n° ${unit.rank} de la fiche, sans ligne OPE ; le projet porte ${unit.elsewhere.map(item => `${item.code} en OPE n° ${item.rank}`).join(', ')}.` }];
      if (waiting.length) return [{ key: 'attend', step: 'att', who: 'moi', label: 'OPE à importer', codes: waiting, why: `${waiting.join(', ')} est dans le dernier envoi d'UB Invest, au nom de ce projet, et pas encore dans Grist.` }];
      return [{ key: 'sans-ope', step: 'att', who: 'autre', label: 'Sans OPE', to: 'la DR', ask: 'Peux-tu rattacher son OPE dans UB Invest ?', why: `La fiche porte ${eur(unit.attP)}, et aucune OPE d'UB Invest n'est reliée à ce projet.` }];
    }
    if (has('sans-projet')) out.push({ key: 'sans-projet', step: 'att', who: 'moi', label: 'OPE sans projet', why: `${code} (${eur(unit.attO)}) n'est reliée à aucun projet de Grist.` });
    if (has('ligne')) {
      // Le premier maillon qui diffère : sa valeur dans Grist, sa valeur dans le dernier envoi (la même que le bouton du Contrôle).
      const field = unit.staleFields[0], word = { att: 'attribué', ae: 'engagé', cp: 'payé', dispoAE: 'disponible AE', dispoCP: 'disponible CP' }[field];
      const grist = { att: unit.attG, ae: unit.aeG, cp: unit.cpG, dispoAE: unit.dispoAEG, dispoCP: unit.dispoCPG }[field], ub = { att: unit.attW, ae: unit.ae, cp: unit.cp, dispoAE: unit.dispoAE, dispoCP: unit.dispoCP }[field];
      out.push({ key: 'ligne', step: 'att', who: 'moi', label: 'Ligne OPE pas à jour', value: ub, field, why: `Ligne OPE dans Grist : ${word} ${eur(grist)}. Dernier envoi d'UB Invest : ${eur(ub)}.` });
    }
    if (has('sans-parent')) out.push({ key: 'sans-parent', step: '', who: 'moi', label: 'Sans projet parent', why: 'Ce projet est la suite d\'un autre, qui n\'est pas renseigné.' });
    if (has('budget')) out.push({ key: 'budget', step: 'att', who: 'autre', label: 'Fiche ≠ attribué', to: 'la personne qui suit le projet', ask: `Peux-tu porter le budget de la fiche à ${eur(unit.attO)} ?`, why: `La fiche porte ${eur(unit.attP)}, UB Invest attribue ${eur(unit.attO)}.` });
    if (has('install')) out.push({ key: 'install', step: 'inst', who: 'autre', label: 'Installé ≠ attribué', to: 'la gestion', ask: 'Peux-tu vérifier le montant de l\'OPE ?', why: `${eur(unit.attO)} attribués, ${eur(unit.inst)} installés sur l'OPE.` });
    if (has('ae') && !(unit.attO < 0)) out.push({ key: 'ae', step: 'ae', who: 'autre', label: 'Engagé > attribué', to: 'la gestion', ask: 'Peux-tu vérifier les engagements de cette OPE ?', why: `${eur(unit.ae)} engagés pour ${eur(unit.attO)} attribués.` });
    if (has('cp')) out.push({ key: 'cp', step: 'cp', who: 'autre', label: 'Payé > engagé', to: 'la gestion', ask: 'Peux-tu vérifier les paiements de cette OPE ?', why: `${eur(unit.cp)} payés pour ${eur(unit.ae)} engagés.` });
    return out.length ? out : [lateOf(row, ctx)].filter(Boolean);
  }
  // Les retards de l'exercice en cours. Muets si l'Import BO ne porte pas cet exercice, si le projet est clôturé, si l'OPE n'est pas ouverte cette année, ou s'il ne reste rien à engager (ou à payer).
  function lateOf(row, ctx) {
    const unit = row.unit, now = ctx.now;
    if (!row.known || row.closed || !(unit.attO > C.TOLERANCE) || !ctx.boCovers) return null;
    if ((row.start && row.start > ctx.today) || (row.end && row.end < `${now}-01-01`)) return null;
    const year = row.byYear[now] || { ae: 0, cp: 0 }, source = `D'après l'Import BO${ctx.boDate ? `, données au ${frDate(ctx.boDate)}` : ''}.`;
    if (!(year.ae > C.TOLERANCE) && unit.ae < unit.attO - C.TOLERANCE) return { key: 'late-ae', step: 'ae', who: 'suivi', grey: true, label: `Rien d'engagé en ${now}`, why: `Aucun engagement sur cette OPE en ${now}. ${source}` };
    if (year.ae > C.TOLERANCE && !(year.cp > C.TOLERANCE) && unit.cp < unit.ae - C.TOLERANCE) return { key: 'late-cp', step: 'cp', who: 'suivi', grey: true, label: `Rien de payé en ${now}`, why: `${eur(year.ae)} engagés en ${now}, rien de payé. ${source}` };
    return null;
  }
  // Les compteurs de l'en-tête : 'att', 'inst', 'ae', 'cp' = les cellules orange de la colonne ; 'late-ae', 'late-cp' = les retards, en gris ; 'all' = tout ce qui coince.
  const STEPS = ['att', 'inst', 'ae', 'cp', 'late-ae', 'late-cp', 'all'];
  const inStep = (row, step) => (step === 'all' ? !!row.issue : (step.includes(':') ? whyOf(row, step.split(':')[0]) === step.split(':')[1] : row.off.includes(step) || (!!row.issue && row.issue.who === 'suivi' && `late-${row.issue.step}` === step)));
  // D'un maillon au suivant (fiche → attribué → installé), d'où vient la différence des deux totaux : des sommes de lignes, rangées par cause. La somme des causes EST la différence, au centime (tests).
  const BRIDGE = {
    att: { from: 'g', causes: [['fiche', 'Fiche ≠ attribué'], ['grist', 'Dans la fiche seulement'], ['ub', 'Dans UB Invest seulement']] },
    inst: { from: 'att', causes: [['bare', 'Attribué sans N° OPE'], ['unread', 'Installé pas reçu'], ['off', 'Installé ≠ attribué']] }
  };
  const cents = value => Math.round(value * 100) / 100, num0 = value => (value === null || value === undefined ? 0 : value);
  function whyOf(row, step) {
    const link = BRIDGE[step], a = row.values[link.from], b = row.values[step];
    if (Math.abs(num0(b) - num0(a)) <= C.TOLERANCE) return '';
    if (step === 'inst') return row.bares.length ? 'bare' : (b === null ? 'unread' : 'off');
    return a === null ? 'ub' : (b === null ? 'grist' : 'fiche');
  }
  function bridge(rows, step) {
    const link = BRIDGE[step], sumOf = (list, key) => sum(list, row => num0(row.values[key]));
    const causes = link.causes.map(([key, label]) => { const own = rows.filter(row => whyOf(row, step) === key); return { key, label, n: own.length, delta: cents(sumOf(own, step) - sumOf(own, link.from)) }; }).filter(cause => cause.n);
    const from = sumOf(rows, link.from), to = sumOf(rows, step), rest = cents(to - from - sum(causes, cause => cause.delta));
    return { from, to, delta: cents(to - from), causes: rest ? causes.concat([{ key: '', label: 'Arrondis (0,50 € au plus par ligne)', n: 0, delta: rest }]) : causes };
  }
  // Ce qu'UB Invest n'a pas envoyé pour cette ligne : une OPE du dernier envoi, sans son installé, son engagé ou son payé. Une ligne sans OPE n'attend rien.
  const missingOf = row => (!row.offs.length && (row.unit.bare || row.unit.noLine || row.gone) ? [] : ['inst', 'ae', 'cp'].filter(key => row.values[key] === null));
  // Pourquoi une ligne sans rien à faire n'a rien : un silence se dit aussi (infobulle de la coche).
  function quietOf(row, ctx) {
    const unit = row.unit;
    if (row.missing.length) return `Rien à comparer : ${row.missing.map(key => ({ inst: 'installé', ae: 'engagé', cp: 'payé' }[key])).join(', ')} pas reçu d'UB Invest.`;
    if (row.closed) return 'Aucun écart. Projet clôturé : ses retards ne sont plus suivis.';
    if (!ctx.boCovers) return `Aucun écart. L'Import BO n'a rien pour ${ctx.now} : les retards ne sont pas suivis.`;
    if (row.start && row.start > ctx.today) return 'Aucun écart. L\'OPE n\'est pas encore ouverte.';
    if (row.end && row.end < `${ctx.now}-01-01`) return `Aucun écart. L'OPE s'est terminée avant ${ctx.now}.`;
    if (row.known && unit.attO > C.TOLERANCE && unit.ae >= unit.attO - C.TOLERANCE) return 'Aucun écart. Tout l\'attribué est engagé.';
    return 'Aucun écart, aucun retard.';
  }

  // Les OPE du dernier envoi qui portent le nom exact d'un projet de Grist et n'ont pas de ligne OPE dans Grist : le projet « sans OPE » n'a pas à être signalé, son OPE attend l'import.
  function waitingOpes(ctx) {
    const IH = global.ImportHistoriqueLogic, norm = value => (IH && IH.normalize ? IH.normalize(value) : L.fold(value));
    const inGrist = new Set(ctx.lignes.map(row => L.opeKey(row.N_OPE)).filter(Boolean)), byName = new Map(), out = new Map();
    ctx.lines.forEach(line => { const key = L.opeKey(line.N_OPE), name = norm(line.Projet); if (!key || !name || inGrist.has(key)) return; if (!byName.has(name)) byName.set(name, new Set()); byName.get(name).add(text(line.N_OPE)); });
    if (byName.size) ctx.dataset.projects.forEach(project => { const found = byName.get(norm(project.acronyme)); if (found) out.set(project.id, Array.from(found)); });
    return out;
  }

  // --- Le tableau ---------------------------------------------------------------------------------------------------------------------------------------------
  const match = (row, q) => L.fold(q).split(/\s+/).filter(Boolean).every(word => row.search.includes(word));
  // Les montants des exercices choisis : l'attribué de ces années (UB Invest), l'engagé et le payé de l'Import BO. Le reste (installé, taux, anomalies) reste sur tous les exercices.
  function yearValues(row, years, ctx) {
    const pick = (map, field) => years.reduce((total, year) => total + num(field ? (map[year] || {})[field] : map[year]), 0), unit = row.unit;
    const spent = ctx.boYears && !unit.bare && (!unit.noLine || row.offs.length > 0) && (row.known || Object.keys(row.byYear).length > 0); // sans aucune ligne de l'Import BO ni consommé reçu : inconnu, pas 0
    return { g: unit.attP === null ? null : pick(unit.yearsP), att: row.values.att === null ? null : pick(row.yearsO), inst: row.values.inst, ae: spent ? pick(row.byYear, 'ae') : null, cp: spent ? pick(row.byYear, 'cp') : null };
  }
  const totalOf = (rows, key) => { const got = rows.filter(row => row.shown[key] !== null); return got.length ? sum(got, row => row.shown[key]) : null; };
  // Un ensemble de lignes : les totaux du Contrôle, et ce que la page en montre (null = « — », rien n'est reçu : jamais un 0 qui n'a pas été lu).
  function totals(rows, years) {
    const all = C.totalsOf(rows.flatMap(row => row.units)), shown = {};
    ['g', 'att', 'inst', 'ae', 'cp'].forEach(key => { shown[key] = totalOf(rows, key); });
    const count = who => rows.filter(row => row.issue && row.issue.who === who).length;
    return { all, shown, part: years.length > 0, rate: all.attO > 0 && rows.some(row => row.known) ? { ae: all.ae, cp: all.cp, att: all.attO } : null, moi: count('moi'), autre: count('autre'), suivi: count('suivi'), missing: rows.filter(row => !row.issue && row.missing.length).length, orange: rows.some(row => row.issue && row.issue.who === 'autre' && !row.issue.grey) };
  }
  // `scoped` : les lignes du filtre (tout ce qui se compte) ; `rows` : celles qu'un compteur cliqué garde. Les totaux suivent ce qui est affiché.
  function build(raw, settings, options) {
    const opts = options || {}, S = Object.assign(defaults(), settings), ctx = read(raw, S);
    if (!ctx.model.available) return { available: false, rows: [], scoped: [], groups: [], choices: { prog: [], statut: [], type: [] }, ctx };
    ctx.now = opts.now || global.CoreYears.current(); ctx.today = opts.today || new Date().toISOString().slice(0, 10);
    ctx.boCovers = Array.from(ctx.bo.values()).some(years => years[ctx.now]);
    const programmes = uniq(ctx.dataset.projects.map(project => project.programme)), byFold = new Map(programmes.map(name => [L.fold(name), name])), axes = new Map(ctx.dataset.projects.map(project => [project.programme, project.axe]));
    ctx.programmeOf = name => byFold.get(L.fold(name)) || ''; ctx.axeOf = name => axes.get(name) || '';
    ctx.waiting = waitingOpes(ctx);
    // Une OPE sans projet dans Grist se reconnaît au nom qu'UB Invest lui donne.
    ctx.nameInUb = unit => { const line = ctx.lines.find(item => unit.keys.includes(L.opeKey(item.N_OPE)) && text(item.Projet)); return line ? text(line.Projet) : ''; };
    // `bareOf` : ce qu'UB Invest attribue au nom d'un projet sans OPE dans Grist (financements sans N° OPE, OPE pas encore importées) se dit sur sa ligne.
    const bareOf = new Map(), holds = unit => !unit.bare && !unit.offGrist && unit.cases.includes('sans-ope') && !(unit.elsewhere && unit.elsewhere.length) && unit.projects.length === 1;
    ctx.model.units.filter(holds).forEach(unit => { const id = unit.projects[0].id; if (!bareOf.has(id)) bareOf.set(id, { unit, list: ctx.model.units.filter(item => (item.bare || item.offGrist) && item.holder && item.holder.id === id) }); });
    const placed = new Set(Array.from(bareOf.values()).flatMap(item => item.list));
    ctx.neg = S.neg; ctx.boYears = S.years.some(year => Array.from(ctx.bo.values()).some(item => item[year]));   // l'Import BO a-t-il quelque chose pour les exercices choisis ?
    const every = ctx.model.units.filter(unit => !placed.has(unit)).map(unit => { const own = holds(unit) && bareOf.get(unit.projects[0].id), list = own && own.unit === unit ? own.list : []; return rowOf(unit, ctx, list.filter(item => item.bare), list.filter(item => item.offGrist)); });
    const years = S.years, wants = (list, values) => !list.length || values.some(value => list.includes(value));
    every.forEach(row => { row.shown = years.length ? yearValues(row, years, ctx) : row.values; });
    const scoped = every.filter(row => wants(S.prog, [row.programme]) && wants(S.statut, row.statuts.length ? row.statuts : [NO_STATUS]) && wants(S.type, row.types.length ? row.types : [row.type || NO_TYPE]) && match(row, S.q));
    const rows = opts.step ? scoped.filter(row => inStep(row, opts.step)) : scoped;
    const present = (list, order) => order.filter(value => list.includes(value)).concat(uniq(list).filter(value => !order.includes(value)).sort((a, b) => a.localeCompare(b, 'fr')));
    return {
      available: true, ctx, every, scoped, rows, years, totals: totals(rows, years), groups: groupsOf(rows, S.group, years),
      // Les compteurs comptent les lignes AFFICHÉES, comme les totaux : un compteur cliqué ne laisse pas à côté de lui un nombre qui parle d'autres lignes. `todo` : tout ce qui coince dans le filtre, compteur cliqué ou non.
      counts: STEPS.reduce((out, step) => { out[step] = rows.filter(row => inStep(row, step)).length; return out; }, {}), todo: scoped.filter(row => row.issue).length,
      choices: { prog: present(every.map(row => row.programme), []).sort(rankOf), statut: present(every.flatMap(row => row.statuts), []), type: present(every.map(row => row.type).filter(Boolean), TYPES) }
    };
  }
  const LAST = [NO_AXE, C.NO_PROGRAMME, C.NO_PROJECT, C.NOT_IN_GRIST, C.NO_OPE];
  const rankOf = (a, b) => LAST.indexOf(a) - LAST.indexOf(b) || a.localeCompare(b, 'fr');
  // Un groupe par programme (ou par axe) ; dedans, l'ordre alphabétique : les lignes d'un même projet (prolongation, réattribution) se suivent.
  function groupsOf(rows, by, years) {
    const groups = new Map();
    rows.forEach(row => { const name = by === 'axe' ? row.axe : row.programme; if (!groups.has(name)) groups.set(name, []); groups.get(name).push(row); });
    const order = (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }) || (a.codes[0] || '~').localeCompare(b.codes[0] || '~', 'fr', { numeric: true });
    return Array.from(groups, ([name, list]) => ({ name, rows: list.sort(order), totals: totals(list, years) })).sort((a, b) => rankOf(a.name, b.name));
  }

  // --- Le détail d'une ligne ------------------------------------------------------------------------------------------------------------------------------------
  // Par exercice : l'attribué d'UB Invest, l'engagé et le payé de l'Import BO ; puis le total de l'OPE tel qu'UB Invest le donne (sur une ligne à part : deux sources, jamais une soustraction).
  function yearsOf(row) {
    const attributed = row.yearsO, list = uniq(Object.keys(attributed).filter(year => attributed[year]).concat(Object.keys(row.byYear)).map(Number)).sort((a, b) => a - b), split = sum(Object.values(attributed), value => value);
    return {
      years: list.map(year => ({ year, att: attributed[year] || 0, ae: (row.byYear[year] || {}).ae || 0, cp: (row.byYear[year] || {}).cp || 0 })),
      rest: row.values.att !== null && Math.abs(row.values.att - split) > C.TOLERANCE ? row.values.att - split : 0,   // ce qu'UB Invest ne répartit pas par exercice
      bo: { ae: sum(Object.values(row.byYear), item => item.ae), cp: sum(Object.values(row.byYear), item => item.cp) }
    };
  }
  // Les financements d'UB Invest de cette ligne, tels que le dernier envoi les porte : ses décisions, sinon ses lignes.
  function fundsOf(row, ctx) {
    const keys = row.keys, decisions = keys.flatMap(key => ctx.decisions.get(key) || []);
    if (decisions.length) return decisions.map(item => ({ label: item.number ? `Décision ${item.number}` : 'Décision sans numéro', date: item.date, who: item.financeurs.join(', '), amount: item.att }));
    if (row.bares.length) return row.bares.map(item => ({ label: item.name || 'Financement', date: '', who: item.financeur, amount: item.attO }));
    return ctx.lines.filter(line => keys.includes(L.opeKey(line.N_OPE))).map(line => ({ label: text(line.Projet) || 'Financement', date: '', who: text(line.Financeur), amount: num(line.Montant_attribue) }));
  }
  // Le message à copier : ce qui est constaté, puis ce qu'on demande. Rien n'est envoyé.
  // `ask` : la demande choisie quand plusieurs personnes peuvent répondre (`issue.asks`), sinon celle du constat.
  // `said` : l'une des demandes de `issue.asks` (son constat et sa question) ; à défaut la première, ou la seule.
  function messageOf(row, said) {
    const issue = row.issue, one = said || (issue && issue.asks ? issue.asks[0] : issue);
    if (!one || !one.ask) return '';
    const why = /^[A-ZÀ-Ý][a-zà-ÿ' ]/.test(one.why) ? one.why.charAt(0).toLowerCase() + one.why.slice(1) : one.why, code = row.codes.join(', ');
    return `Bonjour,\n\n${row.name}${code && !one.why.includes(code) ? ` (${code})` : ''} : ${why}\n\n${one.ask}\n\nMerci`;
  }

  // Les maillons à l'écran : sur une vue par exercice, l'engagé et le payé viennent de l'Import BO ; « Détail BO » éteint, ils n'y sont pas.
  const stepsOf = settings => (settings.years.length && !settings.bo ? ['g', 'att', 'inst'] : ['g', 'att', 'inst', 'ae', 'cp']);

  global.FinanceV2Logic = { stepsOf, TYPES, NO_TYPE, NO_STATUS, NO_AXE, defaults, clean, read, build, inStep, yearsOf, fundsOf, messageOf, boByYear, boDate, frDate, isClosed, bridge, BRIDGE };
})(window);
