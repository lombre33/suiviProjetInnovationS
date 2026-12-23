/**
 * Page Contrôle de gestion (04/12/2026, d'après la maquette et la liste des huit cas validées par Antoine).
 *
 * Page cachée, comme l'import : Alt+Maj+G, ou le lien « Ouvrir le contrôle de gestion » de l'onglet Écarts des alertes du Dashboard. Trois blocs : la chaîne des chiffres (attribué
 * Projets et OPE, comparables ; positionné retrouvé, engagé AE, payé CP, OPE seulement), les compteurs des huit cas (un clic filtre le tableau), un tableau par N° OPE avec un détail
 * dépliant. Le financeur (InnovationS par défaut, Idex, ou les deux) est la même bascule que les puces du Dashboard et se retient avec elles (Dash_bailleurs).
 * Règles de calcul : control-gestion-logic.js. Lit les données déjà chargées par la page Dashboard (jeu de données, dépenses, export UB Invest). N'écrit RIEN dans les données du projet.
 * Deuxième vue « Structure UB Invest » (04/12/2026, Antoine : « recréer la structure d'UB Invest (Programme > Projet > Financements) et la comparer à la version du Dashboard pour voir les projets manquants, puis
 * les financements manquants ou en trop ») : l'arbre de l'export relu par les fonctions de l'import (structure-compare-logic.js), comparé aux projets et aux lignes OPE de Grist. Lecture seule.
 * Seule exception : le bouton « Comparer à UB Invest » (bandeau de l'attribué) ouvre une bulle où l'on tape le total attribué de chaque année tel que le site d'UB Invest l'affiche ; ces
 * totaux sont comparés au total OPE et au total Projets de l'année et retenus par personne (Preferences_Widget, colonne Dash_ub_totaux, via le Dashboard).
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const C = global.ControlGestionLogic;
  const esc = value => CoreUtils.escapeHtml(value);
  const $ = id => document.getElementById(id);
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];
  const VIEW_ID = 'view-controle-gestion';
  const FIN_LABELS = { inn: 'InnovationS', idex: 'Idex', both: 'Les deux' };

  const freshState = () => ({ status: 'idle', error: '', filter: new Set(), search: '', open: new Set(), model: null, modelSig: null, ubOpen: false, aOpen: false, years: new Set(), pgOpen: new Set(), pgShut: new Set(), view: 'montants', sFilter: new Set(), sSearch: '', sOpen: new Set(), sNotice: '', sPgOpen: new Set(), sPgShut: new Set(), sEmbed: null, sAuto: true, sLast: null, structure: null, rangs: null });
  const state = freshState();

  const eur = value => L.eur(value);
  const plain = value => L.eur(value).replace(/\s€$/, '');
  const signed = value => `${value > 0 ? '+' : (value < 0 ? '−' : '')}${L.eur(Math.abs(value))}`;
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const cell = value => (value === null || value === undefined ? '<span class="cg-none">—</span>' : esc(plain(value)));

  // Montants négatifs (filtre macro des pages Finance, 08/12/2026) : lignes OPE et dépenses se lisent par NegativeAmounts, comme le Dashboard (le financeur et l'export viennent de P.state, déjà lus).
  const negatives = (source, rows) => (global.NegativeAmounts ? global.NegativeAmounts.apply(source, rows) : rows);
  // Ce que le modèle des montants lit : le jeu de données du Dashboard, les lignes OPE, les financeurs… Chacune de ces lectures est mémorisée (le MÊME objet tant que Grist n'a rien changé), donc deux objets
  // identiques = un modèle encore juste. C'est la même idée que `structureModel()` (sa signature `sig`).
  function modelSources() {
    const P = global.DashboardPage;
    if (!P || !C) return null;
    return [P.getDataset(), negatives('lignes', table('Lignes_OPE')), P.state.grands, negatives('depenses', P.state.expenses), P.state.financeurs, P.state.innovations !== false, !!P.state.idex, P.state.installes, P.state.noOpe, P.state.consommes];
  }
  function buildModel() {
    const sources = modelSources();
    if (!sources) return null;
    state.modelSig = sources;
    const [dataset, lignes, grands, depenses, financeurs, innovations, idex, installes, noOpe, consommes] = sources;
    return C.compute({ dataset, lignes, grands, depenses, financeurs, installes, consommes, noOpe: noOpe || [], horsGrist: true, negatives: global.NegativeAmounts ? global.NegativeAmounts.mode() : undefined, bailleur: { innovations, idex } });
  }
  // « Dans Structure le projet a bien son OPE, dans Montants il apparaît sans » (Antoine, 10/12/2026) : la vue Structure se recalcule à chaque relecture de Grist, le modèle des montants gardait celui du moment où la page
  // s'était ouverte. Une écriture faite depuis la vue Structure (ou l'import) ne changeait donc rien dans Montants, qui continuait à dire « Projet sans OPE ». Chaque affichage compare maintenant ses sources à celles du modèle
  // et le refait quand l'une d'elles a changé : les deux vues lisent toujours les mêmes tables, au même moment.
  function syncModel() {
    if (!state.model || state.status !== 'ready') return;
    const sources = modelSources();
    if (!sources || (state.modelSig && sources.length === state.modelSig.length && sources.every((item, index) => item === state.modelSig[index]))) return;
    state.model = buildModel();
  }
  function refresh() { state.model = buildModel(); render(); }

  // --- Doublons de Projets (point 14, 07/12/2026) : une anomalie comme les autres, posée sur la ligne du projet, avec « Fusionner… » sur place (js/pages/duplicates-ui.js) ---
  const DUP = () => global.DuplicatesUI || null;
  const dupFirst = ids => { const D = DUP(); return D ? (ids || []).find(id => D.groupOfProject(id)) || 0 : 0; };
  const dupIdsOfNode = node => [node.project && node.project.id].concat((node.family || []).map(member => member.id), (node.candidates || []).map(item => item.id)).map(Number).filter(Boolean);
  const dupRecent = () => (DUP() ? DUP().recentHtml() : '');
  // Prolongation ou réattribution sans projet parent (Antoine, 14/12/2026) : même principe, pastille « Sans parent » + une ligne de détail + boutons qui ÉCRIVENT (js/pages/parent-check-ui.js).
  const PCUI = () => global.ParentCheckUI || null;
  const pcFirst = ids => { const P = PCUI(); return P ? P.firstOf(ids) : 0; };
  const pcFlag = ids => { const P = PCUI(), id = pcFirst(ids); return P && id ? P.flagHtml(id, 'cg-pill is-w') : ''; };
  function dupWarm() {
    const D = DUP();
    if (D) D.warm('cg', () => { const view = $(VIEW_ID); if (view && !view.classList.contains('hidden')) render(); });
  }

  // --- Vue « Montants » : la chaîne des chiffres, une ligne par N° OPE (08/12/2026, maquette validée par Antoine) -------------------------------
  // De gauche à droite, avec ses mots : budget attribué dans la fiche projet · attribué par UB Invest · installé sur l'OPE (le « Montant total » d'UB Invest, lu tel quel) · engagé (AE) · payé (CP) · taux. Entre deux colonnes voisines, un ✓
  // (elles concordent) ou une pastille orange avec l'écart : une anomalie est un maillon cassé de la chaîne. Les OPE sont rangées par programme (repliés), les totaux sont dans la première ligne et sur chaque
  // programme ; le détail par année ne vient qu'en creusant une ligne.
  const same = (a, b) => Math.abs(a - b) <= C.TOLERANCE;
  const dpl = value => `${value > 0 ? '+' : '−'}${esc(plain(Math.abs(value)))}`;
  const DASH = '<span class="cg-dash" aria-hidden="true"></span>';
  // Une pastille d'écart : orange (à vérifier), ou grise quand l'écart est normal (`tone` = 'mute') ; jamais de ✓ entre deux montants qui diffèrent (Antoine, 08/12/2026).
  const diffPill = (text, title, tone) => `<span class="cg-df${tone === 'bad' ? ' is-bad' : ''}${tone === 'mute' ? ' is-mute' : ''}" title="${esc(title)}">${text}</span>`;
  // Une OPE de Grist que le dernier envoi ne porte plus (23/12/2026, Antoine : « ça ne devrait jamais arriver, sauf erreur de saisie ») : ORANGE, « à vérifier ». Le constat dit de quel côté elle est : « Grist : OPE-xxxx, absente du dernier envoi ».
  const otherWhy = unit => ((unit.otherCodes || []).length ? ` Un autre N° de ce projet est à importer : ${unit.otherCodes.join(', ')}.` : '');
  const absentWhy = unit => `Grist : ${unit.codes.join(', ')}, absente du dernier envoi d'UB Invest. Son montant n'est compté dans aucun total UB Invest. Numéro mal saisi (gestionnaire) ou OPE pas encore rattachée (DR) : à vérifier.${otherWhy(unit)}`;
  const T_BUDGET = 'Attribué UB Invest − montant projet Grist', T_INST = 'Installé sur l\'OPE − attribué UB Invest', T_PAID = 'Payé (CP) − engagé (AE)';
  function linkBudget(unit) {
    if (unit.attP === null) return diffPill('sans projet', 'Cette ligne OPE n\'est reliée à aucun projet', 'bad');
    if (unit.attO === null) return diffPill('sans OPE', 'Ce projet a un budget mais aucune ligne OPE n\'y est reliée', 'bad');
    if (unit.absent) return diffPill('absente', absentWhy(unit), 'bad'); // orange : à vérifier (aucun montant ni écart chiffré : UB Invest ne la porte pas)
    if (unit.negHeld) return DASH; // rien à comparer chez UB Invest : ni écart, ni orange, ni ✓
    // Une OPE partagée n'a pas de ✓ : deux projets qui se compensent (+X chez l'un, −X chez l'autre) font le même total (recette du fil expert, 17/12 : « un parent n'est jamais vert si un enfant a un écart ») ;
    // la part de chaque projet se compare dans la vue Structure.
    if (same(unit.attO, unit.attP) && unit.projects.length > 1) return diffPill('par projet', `Le total est le même, mais cette OPE est portée par ${unit.projects.length} projets : la part de chaque projet se compare dans la vue Structure (le total ne voit pas qu'un projet a de trop ce qu'un autre a de moins).`, 'mute');
    return same(unit.attO, unit.attP) ? glyph('ok', 'Identiques : le montant projet Grist est l\'attribué par UB Invest') : diffPill(dpl(unit.attO - unit.attP), T_BUDGET);
  }
  // L'installé d'UB Invest (« Montant total », lu tel quel) ; « pas reçu » quand le dernier envoi ne le porte pas : jamais une valeur retrouvée par calcul (R5, Antoine 10/12/2026). UB Invest donne toujours un total (qui peut
  // être 0, Antoine 14/12) : « pas reçu » veut dire qu'il n'est pas arrivé chez nous, jamais que l'OPE n'a pas de total.
  // CHAQUE « pas reçu » dit sa cause et le geste qui la règle (Antoine, 14/12 : « super clair sur les feedback pour identifier et remonter à la source des problèmes »). Les causes viennent de `installeSplit`
  // (colonne absente, envoi sans la colonne, case vide, totaux différents) et du contrôle (OPE absente du dernier envoi, aucun envoi). `short` : la cause en quelques mots ; `fix` : ce qu'il faut faire.
  const INST_REASON = {
    'no-shipment': { short: 'aucun envoi d\'UB Invest dans Grist', fix: 'lancer synchroniser.bat' },
    'no-column': { short: 'la colonne « Installe » n\'existe pas encore dans Grist', fix: 'ouvrir une fois la page Import UB Invest (elle crée la colonne), lancer synchroniser.bat, puis Ctrl+F5 ici' },
    'not-sent': { short: 'le dernier envoi ne contient pas encore le « Montant total »', fix: 'git pull du script, lancer synchroniser.bat, puis Ctrl+F5 ici' },
    'absent': { short: 'pas dans le dernier envoi d\'UB Invest', fix: 'vérifier son numéro dans UB Invest' },
    'empty': { short: 'case laissée vide par le script', fix: 'voir la console de synchroniser.bat, elle cite son numéro et la raison', more: 'Raisons possibles : pas de ligne comptable, pas de « Montant total » dans l\'API, ou totaux différents d\'un exercice à l\'autre.' },
    'divergent': { short: 'totaux différents d\'un exercice à l\'autre', fix: 'faire corriger le « Montant total » dans UB Invest : il doit être le même sur tous les exercices de l\'OPE (le widget n\'en choisit aucun)' }
  };
  const REASON_ORDER = ['no-shipment', 'no-column', 'not-sent', 'absent', 'empty', 'divergent'];
  const reasonOf = key => INST_REASON[key] || INST_REASON.empty;
  // Le survol d'une OPE dont l'installé n'est pas reçu : la cause, le geste, et la promesse de ne rien recalculer.
  const instWhyText = unit => (unit.instWhy === 'divergent'
    ? `UB Invest donne des « Montants totaux » différents d'un exercice à l'autre pour cette OPE${unit.instValues ? ` (${unit.instValues.map(eur).join(' · ')})` : ''} : le widget n'en choisit aucun. À faire : faire corriger le « Montant total » dans UB Invest, il doit être le même sur tous les exercices de l'OPE.`
    : `Le « Montant total » d'UB Invest de cette OPE n'est pas reçu. Cause : ${reasonOf(unit.instWhy).short}. À faire : ${reasonOf(unit.instWhy).fix}. ${reasonOf(unit.instWhy).more ? `${reasonOf(unit.instWhy).more} ` : ''}Le widget ne le recalcule jamais.`);
  // Les causes d'un ensemble d'OPE, avec leur nombre : « 18 OPE : … ; 3 OPE : … ».
  const reasonsList = (counts, withFix) => REASON_ORDER.filter(key => counts && counts[key]).map(key => `${counts[key]} OPE : ${reasonOf(key).short}${withFix ? `. À faire : ${reasonOf(key).fix}` : ''}`);
  // Engagé et payé d'une OPE dont rien n'a été reçu (installé pas reçu, ni consommé ni payé ni disponible) : « pas reçu », jamais un 0 (recette R5, 14/12/2026).
  const consoWhyText = unit => `${instWhyText(unit)} Ni engagé, ni payé, ni disponible n'est arrivé non plus : le 0 n'est pas une valeur reçue.`;
  function instCell(unit) {
    if (unit.inst !== null) return cell(unit.inst);
    // Rien n'est comparé à un attribué à 0 (ligne jamais importée) : pas de montant à côté d'un « — » (jamais deux montants qui diffèrent sans écart dit). « pas reçu » ne se dit que d'une OPE attribuée.
    return (unit.attO > 0 || unit.absent) && (unit.instState === 'unread' || unit.instState === 'divergent') ? `<span class="cg-none" title="${esc(instWhyText(unit))}">${unit.instState === 'divergent' ? 'divergent' : 'pas reçu'}</span>` : '<span class="cg-none">—</span>';
  }
  function linkInstall(unit) {
    if (unit.inst === null) return DASH;
    return same(unit.inst, unit.attO) ? glyph('ok', 'Tout l\'attribué est installé sur l\'OPE') : diffPill(dpl(unit.inst - unit.attO), unit.inst < unit.attO ? `Reste à installer sur l'OPE : ${T_INST}` : `Installé au-dessus de l\'attribué : ${T_INST}`);
  }
  // Engagé → payé : ✓ seulement si les deux montants sont identiques ; payé < engagé = écart normal (pas encore tout payé), en gris ; payé > engagé = anomalie, en orange.
  function paidLink(ae, cp, suffix) {
    if (same(cp, ae)) return glyph('ok', 'Identiques : le payé est égal à l\'engagé');
    if (cp > ae) return diffPill(dpl(cp - ae), `Payé au-dessus de l'engagé : ${T_PAID}${suffix}`);
    return diffPill(dpl(cp - ae), `Pas encore tout payé (écart normal) : ${T_PAID}${suffix}`, 'mute');
  }
  function linkPaid(unit) {
    if (unit.attO === null || !unit.hasConso) return DASH;
    return paidLink(unit.ae, unit.cp, '');
  }
  // Taux de consommation (Antoine, 08/12/2026) : engagé et payé en % du montant attribué par UB Invest, avec la règle d'arrondi du Dashboard (jamais 0 % ni 100 % arrondis) ; orange au-dessus de 100 %.
  function rateHtml(ae, cp, att, known, scope) {
    if (!known) return '<span class="cg-none">—</span>';
    const one = (value, word) => {
      // Un attribué NÉGATIF (recette d'un autre programme, affiché seulement quand les négatifs le sont) n'a pas de taux : ni « — » orange ni dépassement (recette du fil expert, 23/12/2026).
      if (att < -C.TOLERANCE) return `<span class="cg-rt" title="${esc(`${word} : ${eur(value)}. Attribué négatif (${eur(att)}) : pas de taux.`)}">—</span>`;
      if (!(att > 0)) return `<span class="cg-rt${value > C.TOLERANCE ? ' is-over' : ''}" title="${esc(`${word} : ${eur(value)}, aucun montant attribué sur la ligne OPE`)}">—</span>`;
      const cls = L.exceeds(value, att) ? ' is-over' : (L.isFull(value, att) ? ' is-full' : '');
      return `<span class="cg-rt${cls}" title="${esc(`${word} : ${eur(value)} sur ${eur(att)} attribués par UB Invest${scope || ''}`)}">${esc(L.pctText(value, att))}</span>`;
    };
    return `${one(ae, 'Engagé (AE)')}<span class="cg-rs" aria-hidden="true"> / </span>${one(cp, 'Payé (CP)')}`;
  }
  // Les cellules qui suivent le nom, pour un total (première ligne, programme) : mêmes colonnes qu'une OPE.
  // R3 (Antoine, 14/12/2026 : « oui ils ont bien été attribués ») : les financements d'UB Invest sans N° OPE sont dans l'attribué. Le total le dit sous le montant (« dont X sans N° OPE ») : l'écart au budget des fiches
  // et l'arithmétique de l'installé ne les comptent pas (sans OPE : ni budget de fiche, ni installé, ni engagé), et chacun se retrouve dans le groupe « Sans N° OPE » du tableau.
  const bareTerm = t => `${t.bareN ? ` + ${eur(t.attBare)} sur ${plural(t.bareN, 'financement', 'financements')} sans N° OPE (pas d'OPE : ni installé, ni engagé)` : ''}`;
  function totalCells(t) {
    const onlyBare = t.units === 0 && t.bareN > 0; // le groupe « Sans N° OPE » : des montants attribués, rien d'autre à comparer
    const onlyOff = t.offN > 0 && t.offN === t.units && !t.bareN; // le groupe « Pas encore dans Grist » : aucune fiche projet à comparer
    // « Comme pour comme » aussi pour le budget : les OPE de Grist que le dernier envoi ne porte plus (leur attribué lit 0) ne font pas un écart orange au total (R2 : une disparition ne s'alerte pas) ; elles se disent à part,
    // sous l'attribué, et le ✓ ne se pose que si aucune n'est absente.
    // L'arithmétique pour qui soustrait à la main (recette du fil expert, 17/12) : fiches = fiches des OPE comparées + fiches des absentes ; l'écart n'est que sur les comparées.
    const carved = t.absentN > 0 || t.heldN > 0; // OPE à ne pas comparer : absentes du dernier envoi, ou toutes négatives masquées et tenues par une fiche (leur fiche reste, rien chez UB Invest)
    const compared = t.units - t.absentN - t.heldN - t.offN;
    const absentWhy = carved ? `. Fiches projets ${eur(t.attP)} = ${eur(t.attPBase)} sur ${plural(compared, 'OPE comparée', 'OPE comparées')}${t.absentN > 0 ? ` + ${eur(t.absentP)} sur ${t.absentN} pas dans l'envoi (UB Invest ne ${t.absentN > 1 ? 'les porte' : 'la porte'} plus)` : ''}${t.heldN > 0 ? ` + ${eur(t.heldP)} sur ${plural(t.heldN, 'OPE', 'OPE')} à ne pas comparer dans cette vue` : ''} ; l'écart se lit sur les ${plural(compared, 'OPE comparée', 'OPE comparées')} : ${eur(t.attOBase)} attribués` : '';
    const budget = onlyBare || onlyOff ? DASH : (same(t.attLines, t.attP) && !(t.heldN > 0) ? glyph('ok', 'Identiques') : (carved ? (same(t.attOBase, t.attPBase) ? DASH : diffPill(dpl(t.attOBase - t.attPBase), `${T_BUDGET} (total), sans les financements sans N° OPE${absentWhy}`)) : diffPill(dpl(t.attLines - t.attP), `${T_BUDGET} (total), sans les financements sans N° OPE`)));
    // Installé (total), « comme pour comme » (recette métier R5, 14/12/2026) : la pastille compare l'installé des OPE où il est LU à l'attribué de ces mêmes OPE ; orange seulement s'il y a un vrai écart sur elles.
    // Les OPE dont l'installé n'est pas reçu ne sont jamais un écart : elles se disent en gris sous le montant installé (« N pas reçus », le survol donne leur attribué). Le ✓ ne se pose que si tout l'attribué est lu et identique.
    // L'arithmétique complète, pour qui soustrait à la main (recette R5 du 14/12) : attribué = attribué des OPE dont l'installé est reçu + attribué des OPE dont il n'est pas reçu (+ les financements sans N° OPE, R3).
    const split = `Attribué ${eur(t.attO)} = ${eur(t.instBase)} sur ${t.instN} OPE (installé reçu) + ${eur(t.attUnread)} sur ${t.instUnread} OPE (installé pas reçu)${bareTerm(t)}`;
    const unreadWhy = `${split}. Pourquoi : ${reasonsList(t.instUnreadWhy, false).join(' ; ')}. ${t.instUnread > 1 ? 'Ces OPE ne comptent' : 'Cette OPE ne compte'} ni dans l'installé affiché ni dans l'écart ; le widget ne recalcule jamais l'installé.`;
    const install = onlyBare || t.instN === 0 ? DASH : (!same(t.inst, t.instBase)
      ? diffPill(dpl(t.inst - t.instBase), `${T_INST} (total), écart sur les ${t.instN} OPE dont l'installé est reçu : ${eur(t.inst)} installés pour ${eur(t.instBase)} attribués${t.instUnread || t.bareN ? `. ${split}` : ''}`)
      : (t.instUnread ? DASH : glyph('ok', 'Identiques : tout l\'attribué est installé')));
    const unread = t.instUnread ? `<span class="cg-unr" title="${esc(unreadWhy)}">${t.instUnread} pas reçu${t.instUnread > 1 ? 's' : ''}</span>` : '';
    // L'attribué d'un total compte les financements sans N° OPE : la part qu'ils font, sous le montant (la ligne « Sans N° OPE » du tableau les liste un à un).
    const bareNote = t.bareN > 0 && !onlyBare ? `<span class="cg-unr" title="${esc(`Sur l'attribué total de ${eur(t.attO)}, ${eur(t.attBare)} viennent de ${plural(t.bareN, 'financement', 'financements')} qu'UB Invest a attribué${t.bareN > 1 ? 's' : ''} sans N° OPE : ${t.bareN > 1 ? 'ils sont comptés' : 'il est compté'} dans le total, sans installé, engagé ni payé (pas d'OPE), et ${t.bareN > 1 ? 'ne comptent' : 'ne compte'} pas dans l'écart au budget des fiches projets. Détail : groupe « Sans N° OPE » du tableau.`)}">dont <span class="cg-amt">${esc(plain(t.attBare))}</span> <br>sans N° OPE</span>` : '';
    // L'engagé d'un total compte TOUTES les OPE ; l'installé affiché seulement celles où il est reçu : sous l'engagé, la part des OPE sans installé affiché, pour qu'« engagé > installé » ne se lise pas comme une anomalie.
    const aeNoInst = t.aeNoInst > C.TOLERANCE ? `<span class="cg-unr" title="${esc(`Sur l'engagé total de ${eur(t.ae)}, ${eur(t.aeNoInst)} viennent de ${t.aeNoInstN} OPE dont l'installé n'est pas affiché (pas reçu, ou attribué à 0) : cet engagé ne se compare pas à l'installé affiché.`)}">dont <span class="cg-amt">${esc(plain(t.aeNoInst))}</span> <br>sans installé</span>` : '';
    const paid = onlyBare || !t.withConso ? DASH : paidLink(t.ae, t.cp, ' (total)');
    // Les OPE de Grist que le dernier envoi ne porte plus : leur attribué lit 0 et leur fiche reste ; le total le dit pour que le passage d'un total à l'autre se comprenne sans chercher (recette du fil expert, 17/12).
    const absentNote = t.absentN > 0 ? `<span class="cg-unr is-warn" title="${esc(`${plural(t.absentN, 'OPE de Grist absente', 'OPE de Grist absentes')} du dernier envoi, ${eur(t.absentP)} de fiches projet : UB Invest ne ${t.absentN > 1 ? 'les porte' : 'la porte'} plus, ${t.absentN > 1 ? 'elles ne sont' : 'elle n\'est'} pas comptée${t.absentN > 1 ? 's' : ''} dans l'attribué. À vérifier : numéro mal saisi (gestionnaire) ou OPE pas encore rattachée (DR).`)}">${t.absentN} pas dans l'envoi</span>` : '';
    // Les OPE du dernier envoi pas encore dans Grist sont dans l'attribué : le total le dit, comme pour les financements sans N° OPE.
    const offNote = t.offN > 0 && !onlyOff ? `<span class="cg-unr" title="${esc(`Sur l'attribué total de ${eur(t.attO)}, ${eur(t.attOff)} viennent de ${t.offN} OPE du dernier envoi pas encore dans Grist : comptées ici, sans fiche projet à comparer. Détail : groupe « Pas encore dans Grist » du tableau.`)}">dont <span class="cg-amt">${esc(plain(t.attOff))}</span> <br>pas dans Grist</span>` : '';
    const none = '<span class="cg-none">—</span>';
    // Rien reçu pour aucune OPE du regroupement : « — » (jamais un 0 qui se lirait comme une valeur), avec sa raison au survol ; une seule OPE qui a reçu son engagé suffit pour que la somme soit un chiffre.
    const noConsoAll = !onlyBare && t.lineN > 0 && t.consoUnreadN === t.lineN;
    const noneConso = `<span class="cg-none" title="${esc(`Pas reçu : le dernier envoi d'UB Invest ne porte ni engagé ni payé pour ${t.lineN > 1 ? `ces ${t.lineN} OPE` : 'cette OPE'}.`)}">—</span>`;
    // Même geste que « dont X sans installé » : le montant des fiches des OPE absentes se dit sous « Montant projet Grist », avec les mêmes mots que le nombre côté UB Invest (« pas dans l'envoi »), pour que la ligne se soustraie sans survol : fiches − X + écart = attribué (recette du fil expert, 17/12).
    const absentP = t.absentN > 0 && !onlyBare ? `<span class="cg-unr is-warn" title="${esc(`Sur les fiches projets de ${eur(t.attP)}, ${eur(t.absentP)} viennent de ${plural(t.absentN, 'OPE absente', 'OPE absentes')} du dernier envoi : UB Invest ne ${t.absentN > 1 ? 'les porte' : 'la porte'} plus, ${t.absentN > 1 ? 'elles ne sont' : 'elle n\'est'} pas comparée${t.absentN > 1 ? 's' : ''} au budget.`)}">dont <span class="cg-amt">${esc(plain(t.absentP))}</span> <br>pas dans l'envoi</span>` : '';
    // Rien d'attribué par UB Invest pour AUCUNE OPE du regroupement (elles sont toutes absentes du dernier envoi, et aucun financement sans N° OPE) : « — », jamais un 0 qui se lirait comme une valeur (R1 ; recette du fil expert, 23/12/2026).
    const noneDeclared = carved && t.declN === 0 && t.bareN === 0;
    const declared = noneDeclared ? `<span class="cg-none" title="${esc(t.absentN > 0 ? `Rien d'attribué : ${t.absentN > 1 ? `les ${t.absentN} OPE ne sont pas dans` : 'l\'OPE n\'est pas dans'} le dernier envoi d'UB Invest, qui n'en dit donc aucun montant.` : 'Rien à comparer dans cette vue.')}">—</span>` : cell(t.attO);
    // Les fiches qui n'ont rien à comparer chez UB Invest (OPE toute négative masquée) se disent à part, sans en dire la raison (un négatif masqué ne se mentionne jamais) : fiches − X + écart = attribué se soustrait toujours.
    const heldP = t.heldN > 0 && !onlyBare ? `<span class="cg-unr" title="${esc(`Sur les fiches projets de ${eur(t.attP)}, ${eur(t.heldP)} viennent de ${plural(t.heldN, 'OPE', 'OPE')} à ne pas comparer dans cette vue : ${t.heldN > 1 ? 'elles ne sont pas comparées' : 'elle n\'est pas comparée'} au budget.`)}">dont <span class="cg-amt">${esc(plain(t.heldP))}</span> <br>hors comparaison</span>` : '';
    // La part de l'engagé et du payé qui n'entre dans aucun taux (OPE à ne pas comparer) : « dont X hors taux », comme « dont X sans installé ».
    const outRate = (total, rated, word) => (total - rated > C.TOLERANCE && !onlyBare ? `<span class="cg-unr" title="${esc(`Sur ${word} total de ${eur(total)}, ${eur(total - rated)} viennent d'OPE à ne pas comparer dans cette vue : ils n'entrent dans aucun taux.`)}">dont <span class="cg-amt">${esc(plain(total - rated))}</span> <br>hors taux</span>` : '');
    return `<td class="is-r">${onlyBare || onlyOff ? none : cell(t.attP)}${absentP}${heldP}</td><td class="cg-lk">${budget}</td><td class="is-r">${declared}${offNote}${bareNote}${absentNote}</td><td class="cg-lk">${install}</td><td class="is-r">${!onlyBare && (t.instBase || t.inst) ? cell(t.inst) : none}${unread}</td>`
      + `<td class="is-r">${onlyBare ? none : (noConsoAll ? noneConso : cell(t.ae))}${aeNoInst}${outRate(t.ae, t.aeRate, 'l\'engagé')}</td><td class="cg-lk">${paid}</td><td class="is-r">${onlyBare ? none : (noConsoAll ? noneConso : cell(t.cp))}${outRate(t.cp, t.cpRate, 'le payé')}</td><td class="cg-rate">${onlyBare ? none : rateHtml(t.aeRate, t.cpRate, t.attO, t.withConso, t.heldN > 0 ? ' (sans les OPE à ne pas comparer dans cette vue)' : '')}</td>`;
  }

  // --- Détail d'une ligne : « Écart | Où corriger », le détail par année seulement en creusant ---
  const strong = value => `<b>${esc(eur(value))}</b>`;
  const orange = text => `<b class="cg-d">${text}</b>`;
  function whyHtml(unit, key) {
    if (key === 'budget') {
      return `Fiche projet ${strong(unit.attP)} · UB Invest ${strong(unit.attO)} · écart ${orange(esc(signed(unit.ecart)))}`
        + (unit.financeurs.length > 1 ? ' · OPE à plusieurs financeurs : l\'écart peut venir de la part d\'un autre financeur' : '')
        + (unit.multi ? ' · plusieurs lignes OPE sur un même rang : comparées ensemble' : '');
    }
    if (key === 'ligne') { // la ligne OPE de Grist n'est pas à jour : UB Invest dit autre chose dans son dernier envoi (audit C1) ; l'écart se dit en mots, jamais par un signe seul (audit E5)
      const gap = unit.attW - unit.attG; // `attW` : ce que le bouton écrit (toutes les lignes de l'OPE dans l'envoi), égal à l'attribué affiché quand aucun négatif n'est masqué
      if (unit.staleFields.length === 1 && unit.staleFields[0] === 'att') return `Ligne OPE de Grist ${strong(unit.attG)} · UB Invest ${strong(unit.attW)} · soit ${orange(esc(eur(Math.abs(gap))))} de ${gap > 0 ? 'plus' : 'moins'} dans UB Invest`;
      // Engagé, payé ou disponible qui diffèrent aussi (recette du fil expert, 17/12) : la ligne du Contrôle montre déjà les valeurs d'UB Invest, le détail dit ce que la ligne OPE de Grist garde, maillon par
      // maillon, dans l'ordre de la chaîne (deux lignes au plus, sans conclusion : le titre de l'anomalie la dit).
      const kept = { att: ['attribué', unit.attG], ae: ['engagé', unit.aeG], cp: ['payé', unit.cpG], dispoAE: ['disponible AE', unit.dispoAEG], dispoCP: ['disponible CP', unit.dispoCPG] };
      return `Ligne OPE de Grist : ${unit.staleFields.map(id => `${kept[id][0]} ${strong(kept[id][1])}`).join(' · ')}`;
    }
    if (key === 'install') {
      return unit.inst < unit.attO ? `Attribué ${strong(unit.attO)} · installé ${strong(unit.inst)} · ${orange(esc(eur(unit.attO - unit.inst)))} restent à installer`
        : `Attribué ${strong(unit.attO)} · installé ${strong(unit.inst)} · ${orange(esc(eur(unit.inst - unit.attO)))} de plus que l'attribué`;
    }
    if (key === 'sans-ope' && unit.elsewhere && unit.elsewhere.length) { // le budget est saisi sur un rang de la fiche sans ligne, mais le projet porte bien une OPE sur un autre rang
      const where = unit.elsewhere.map(item => `${opeRef(item.code, item.ligneId)} (OPE n° ${item.rank})`).join(', ');
      return `${strong(unit.attP)} de budget saisis sur l'OPE n° ${unit.rank} de la fiche, ${orange('sans ligne OPE reliée')} · le projet porte pourtant ${where}.`;
    }
    if (key === 'sans-ope') return `Le projet a ${strong(unit.attP)} de budget et ${orange('aucune ligne OPE')} reliée.`;
    if (key === 'sans-projet') return `La ligne OPE (${strong(unit.attO)}) ${orange('n\'est reliée à aucun projet')}.`;
    if (key === 'absente') return `${orange('Grist')} : ${unit.codes.map((code, index) => opeRef(code, unit.lineIds[index])).join(', ')}${unit.attP !== null ? ` · fiche projet ${strong(unit.attP)}` : ''} · numéro mal saisi, ou OPE pas encore rattachée${esc(otherWhy(unit))}`; // le libellé du cas dit « absente du dernier envoi » : « Grist » dit de quel côté elle est
    if (key === 'sans-parent') return PCUI() ? PCUI().noteHtml(pcFirst(unit.projects.map(project => project.id)), true) : ''; // le libellé du cas est déjà devant
    if (key === 'ae') {
      // Attribué à 0 : soit UB Invest n'attribue rien, soit il attribue un montant (l'export) que la ligne OPE de Grist n'a pas reçu : ce n'est pas la même chose à corriger.
      const why = unit.attO > 0 ? '' : (unit.exportAtt > 0 ? ` · ${strong(unit.exportAtt)} attribués par UB Invest, ${orange('non écrits sur la ligne OPE')}` : ' (rien n\'est attribué par UB Invest pour cette OPE)');
      return `Engagé ${strong(unit.ae)} · attribué ${strong(unit.attO)} · dépasse de ${orange(esc(eur(unit.ae - unit.attO)))}${why}`;
    }
    if (key === 'ae0') return `Attribué ${strong(unit.attO)} · engagé ${orange('0 €')} · ${orange('rien n\'est engagé')} sur cette OPE${unit.dispoAE > C.TOLERANCE ? ` (${strong(unit.dispoAE)} disponibles)` : ''}`;
    return `Payé ${strong(unit.cp)} · engagé ${strong(unit.ae)} · ${orange(esc(signed(unit.cp - unit.ae)))}`;
  }
  const actBtn = (label, attrs, title) => `<button type="button" class="cg-act" ${attrs} title="${esc(title)}">${esc(label)}</button>`;
  // Où corriger : la fiche du projet pour un budget, la ligne OPE (installation des fonds) pour un montant, l'import pour ce qui vient d'UB Invest. Chaque nom affiché reste cliquable dans la ligne.
  function actsHtml(unit, key) {
    const projects = unit.projects.slice(0, 3).map(project => actBtn(unit.projects.length > 1 ? project.label : 'Fiche projet', `data-cg-project="${esc(project.id)}"`, `Ouvrir la fiche de ${project.label}, onglet Budget`));
    const lines = unit.lineIds.slice(0, 2).map((id, index) => actBtn(unit.lineIds.length > 1 ? unit.codes[index] : 'Ligne OPE', `data-cg-ope-open="${esc(id)}"`, 'Ouvrir la ligne OPE (installation des fonds)'));
    const imp = [actBtn('Dans l\'import', `data-cg-mimport="${esc(unit.id)}"`, 'Ouvrir le dossier dans l\'import UB Invest')];
    // Une prolongation sans parent se règle sur place : les boutons écrivent tout de suite (rattacher, créer le projet initial), aucun lien vers une fiche.
    // « Prendre UB Invest : X » écrit tout de suite le montant du dernier envoi sur la (les) ligne(s) OPE de Grist : un lot annulable (audit C1). Jamais un lien : le widget peut écrire.
    const takeValue = unit.staleFields && unit.staleFields.length ? { att: unit.attW, ae: unit.ae, cp: unit.cp, dispoAE: unit.dispoAE, dispoCP: unit.dispoCP }[unit.staleFields[0]] : unit.attO; // la valeur d'UB Invest du premier maillon qui diffère
    const take = [actBtn(CoreLabels.takeUb(eur(takeValue)), `data-cg-take-ligne="${esc(unit.lineIds.join(','))}"`, 'Met la ligne OPE de Grist à jour avec ce que le dernier envoi d\'UB Invest dit de cette OPE (montants attribués, consommés, disponibles). Écrit tout de suite : lot annulable dans l\'import.')];
    const acts = ({ ligne: take, budget: projects.concat(imp), install: lines, 'sans-ope': projects.concat(imp), 'sans-projet': lines.concat(imp), ae: lines.concat(imp), cp: lines.concat(imp), ae0: lines.concat(imp), absente: [actBtn('Signaler', `data-cg-signal="absente" data-cg-signal-unit="${esc(unit.id)}"`, global.CoreSignal ? global.CoreSignal.title('absente') : 'Prépare un message à copier')].concat(lines), 'sans-parent': [PCUI() ? PCUI().actionsHtml(pcFirst(unit.projects.map(project => project.id)), 'cg-act') : ''] })[key];
    // Le projet range sa ligne OPE sous un rang vide (budget en OPE 1, ligne en OPE 2) : la cause de l'écart est là, le geste qui la règle aussi (écrit seul, un lot annulable).
    return (key === 'budget' || key === 'sans-ope' ? [rangsActOf(unit)].concat(acts) : acts).join('');
  }
  function yearsTable(unit) {
    // Les colonnes : chaque année du programme jusqu'à l'année en cours, et toute année à venir qui porte un montant d'un côté ou de l'autre (audit C2, 17/12/2026 : 2027 à 2030 existent, mais neuf colonnes
    // de zéros ne disent rien) ; au 01/01/2027, 2027 s'ajoute seule.
    const years = C.PROJECT_YEARS, every = L.OPE_YEARS, now = global.CoreYears.current();
    const all = every.filter(year => year <= now || unit.yearsO[year] || unit.yearsP[year]);
    const sumP = years.reduce((total, year) => total + (unit.yearsP[year] || 0), 0), sumO = every.reduce((total, year) => total + unit.yearsO[year], 0);
    const head = `<tr><th></th>${all.map(year => `<th>${year}</th>`).join('')}<th title="Ce qu'UB Invest ne répartit pas par année : son montant total moins les années ci-dessus">Reste</th><th>Total</th></tr>`;
    // UB Invest n'a rien à comparer à la fiche : l'OPE n'est pas dans le dernier envoi (R1, R2 : jamais un 0 qu'il n'a pas envoyé) ou son seul montant est un négatif masqué ; ses années disent « — » et celles de la fiche ne sont jamais orange.
    const silent = unit.attO === null || unit.absent || unit.negHeld, silentWhy = unit.absent ? 'Pas dans le dernier envoi d\'UB Invest : aucun montant' : (unit.negHeld ? 'Rien à comparer dans cette vue' : '');
    const projRow = unit.attP === null ? `<tr><td>Fiche projet</td>${all.map(() => '<td class="cg-none">—</td>').join('')}<td class="cg-none">—</td><td class="cg-none">—</td></tr>`
      : `<tr><td>Fiche projet</td>${all.map(year => (!years.includes(year) ? `<td class="cg-none" title="La fiche projet n'a pas de colonne ${year}">—</td>` : `<td${!silent && unit.hasYears && Math.abs((unit.yearsP[year] || 0) - unit.yearsO[year]) > C.TOLERANCE ? ' class="is-diff"' : ''}>${esc(plain(unit.yearsP[year] || 0))}</td>`)).join('')}<td>${esc(plain(Math.max(0, unit.attP - sumP)))}</td><td>${esc(plain(unit.attP))}</td></tr>`;
    const opeRow = silent ? `<tr><td>UB Invest</td>${all.map(() => `<td class="cg-none"${silentWhy ? ` title="${esc(silentWhy)}"` : ''}>—</td>`).join('')}<td class="cg-none"${silentWhy ? ` title="${esc(silentWhy)}"` : ''}>—</td><td class="cg-none"${silentWhy ? ` title="${esc(silentWhy)}"` : ''}>—</td></tr>`
      : `<tr><td>UB Invest</td>${all.map(year => `<td>${esc(plain(unit.yearsO[year]))}</td>`).join('')}<td>${esc(plain(Math.max(0, unit.attO - sumO)))}</td><td>${esc(plain(unit.attO))}</td></tr>`;
    // Une année sans colonne dans la fiche projet (2022, 2030) est un fait du schéma, pas une faute de saisie : le montant d'UB Invest n'a pas de pendant à comparer (recette du fil expert, 17/12).
    const noColumn = all.filter(year => !years.includes(year) && unit.yearsO[year]);
    const noColumnNote = noColumn.length ? `<p class="cg-note">La fiche projet n'a pas de colonne ${esc(noColumn.join(' ni '))} : ${noColumn.length > 1 ? 'ces montants d\'UB Invest n\'ont' : 'ce montant d\'UB Invest n\'a'} pas de pendant à comparer, ce n'est pas une erreur de saisie.</p>` : '';
    return `<div><h3>Attribué par année</h3><div class="cg-sc"><table class="cg-mini"><thead>${head}</thead><tbody>${projRow}${opeRow}</tbody></table></div>${noColumnNote}</div>`;
  }
  function consoTable(unit) {
    if (unit.attO === null || !unit.hasConso) return '';
    const row = (label, consumed, dispo) => `<tr><td>${label}</td><td>${esc(plain(consumed))}</td><td>${esc(plain(dispo))}</td></tr>`;
    return `<div><h3>Consommation de l'OPE</h3><div class="cg-sc"><table class="cg-mini"><thead><tr><th></th><th>Consommé</th><th>Disponible</th></tr></thead><tbody>`
      + row('Engagé (AE)', unit.ae, unit.dispoAE) + row('Payé (CP)', unit.cp, unit.dispoCP) + '</tbody></table></div>'
      + `<p class="cg-note">Valable pour toute l'OPE : le consommé et le disponible ne se répartissent pas par financeur. Attribué par UB Invest : ${esc(eur(unit.attO))}.</p></div>`;
  }
  function financeursTable(unit) {
    if (unit.financeurs.length < 2) return '';
    return `<div class="cg-fin"><h3>Attribué par financeur</h3><div class="cg-sc"><table class="cg-mini"><thead><tr><th>Financeur</th><th>Attribué</th></tr></thead><tbody>${unit.financeurs.map(item => `<tr><td>${esc(item.name)}</td><td>${esc(plain(item.att))}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function detailHtml(unit) {
    const dupId = dupFirst(unit.projects.map(project => project.id));
    const rows = [];
    if (dupId) rows.push(`<div class="cg-gap" role="row"><span class="cg-cb is-bad" aria-hidden="true">≡</span><p class="cg-gt" role="cell">${DUP().noteHtml(dupId)}</p><div class="cg-gf" role="cell">${DUP().mergeButtonHtml(dupId, 'cg-act')}${DUP().dismissButtonHtml(dupId, 'cg-link')}</div></div>`);
    unit.cases.forEach(key => {
      const def = C.CASE_BY_KEY.get(key);
      rows.push(`<div class="cg-gap" role="row"><span class="cg-cb is-${def.tone}" aria-hidden="true">${esc(def.glyph)}</span><p class="cg-gt" role="cell"><b>${esc(def.label)}</b> · ${whyHtml(unit, key)}</p><div class="cg-gf" role="cell">${actsHtml(unit, key)}</div></div>`);
    });
    // Gris : l'OPE partagée dont le total ne voit pas la part de chaque projet (information, pas une anomalie). L'OPE absente du dernier envoi n'est plus ici : c'est une anomalie orange (`absente`, 23/12/2026).
    if (!unit.absent && unit.projects.length > 1 && unit.attP !== null && unit.attO !== null && same(unit.attO, unit.attP)) rows.push(`<div class="cg-gap" role="row"><span class="cg-cb is-info" aria-hidden="true">i</span><p class="cg-gt" role="cell"><b>OPE partagée</b> · même total des deux côtés ; la part de chaque projet se compare dans la vue Structure</p><div class="cg-gf" role="cell"></div></div>`);
    // Une OPE tenue par une fiche alors qu'UB Invest ne dit aucun montant à afficher : jamais « Aucun écart » (rien n'a été comparé), une ligne grise le dit (23/12/2026, recette du fil expert).
    if (unit.negHeld) rows.push(`<div class="cg-gap" role="row"><span class="cg-cb is-info" aria-hidden="true">i</span><p class="cg-gt" role="cell"><b>Rien à comparer dans cette vue</b> · la fiche du projet (${strong(unit.attP)}) reste telle quelle</p><div class="cg-gf" role="cell"></div></div>`);
    const gaps = rows.length
      ? `<section class="cg-sec"><div class="cg-gaps" role="table" aria-label="Écarts et où corriger"><div class="cg-gh" role="row"><span role="columnheader">Écart</span><span role="columnheader">Où corriger</span></div>${rows.join('')}</div></section>`
      : `<section class="cg-sec"><p class="cg-okline">${glyph('ok', 'Aucun écart')}Aucun écart sur cette OPE.</p></section>`;
    const yearsOn = state.years.has(unit.id);
    const label = unit.libelle ? `<p class="cg-note">Ligne OPE : ${esc(unit.libelle)}</p>` : '';
    return `<div class="cg-dm">${label}${gaps}<button type="button" class="cg-link" data-cg-years="${esc(unit.id)}" aria-expanded="${yearsOn}">${yearsOn ? 'Masquer' : 'Voir'} le détail par année</button>`
      + `${yearsOn ? `<div class="cg-yr">${yearsTable(unit)}${consoTable(unit)}${financeursTable(unit)}</div>` : ''}</div>`;
  }

  // --- Financements d'UB Invest sans N° OPE (R3, Antoine 14/12/2026 : « oui ils ont bien été attribués ») : comptés dans l'attribué, listés ici un par un, jamais écartés. Aucune OPE : ni installé, ni engagé, ni payé, ---
  // aucun budget de fiche, donc aucune anomalie ; la pastille grise « sans OPE » est le signal « attribué sans OPE » (R8). Le projet de Grist qui porte ce nom n'est qu'une référence à cliquer (jamais un montant déplacé).
  const bareWhy = unit => `${eur(unit.attO)}${unit.financeur ? ` (${unit.financeur})` : ''} attribué par UB Invest sans N° OPE : compté dans le total attribué. Cause : UB Invest ne lui a pas encore donné de N° OPE (l'OPE n'est pas encore créée par le gestionnaire, ou pas encore rattachée par la DR). Sans OPE, rien ne peut être installé, engagé ni payé.`;
  const bareTodo = 'Donner son N° OPE à ce financement dans UB Invest : à l\'envoi suivant (puis Import UB Invest) il rejoint son projet et sort de cette liste.';
  function bareRowHtml(unit) {
    const open = state.open.has(unit.id);
    const who = unit.holder ? refBtn(unit.holder.label, `data-cg-project="${esc(unit.holder.id)}"`, `${unit.holder.label} : ouvrir la fiche du projet`) : (unit.name ? esc(unit.name) : '<span class="cg-none">Projet non précisé</span>');
    const meta = [unit.programme, unit.financeur].filter(Boolean).join(' · ');
    return `<tr class="cg-main cg-bare" data-cg-row="${esc(unit.id)}" tabindex="0" aria-expanded="${open}"><td class="cg-who"><div class="cg-wh"><span class="cg-chev" aria-hidden="true">›</span><div class="cg-wm"><span class="cg-pn">${who}</span><span class="cg-none cg-code">sans N° OPE</span>`
      + `${meta ? `<span class="cg-att" title="Programme et financeur, tels qu'UB Invest les donne">${esc(meta)}</span>` : ''}</div></div></td>`
      + `<td class="is-r">${cell(null)}</td><td class="cg-lk"></td><td class="is-r">${cell(unit.attO)}</td><td class="cg-lk">${diffPill('sans OPE', bareWhy(unit), 'mute')}</td><td class="is-r">${cell(null)}</td>`
      + `<td class="is-r">${cell(null)}</td><td class="cg-lk"></td><td class="is-r">${cell(null)}</td><td class="cg-rate"><span class="cg-none">—</span></td></tr>`
      + `<tr class="cg-det" data-cg-detail="${esc(unit.id)}"${open ? '' : ' hidden'}><td colspan="10">${open ? bareDetailHtml(unit) : ''}</td></tr>`;
  }
  function bareDetailHtml(unit) {
    const years = L.OPE_YEARS.filter(year => unit.yearsO[year] !== 0);
    const rows = [`<div class="cg-gap" role="row"><span class="cg-cb is-info" aria-hidden="true">i</span><p class="cg-gt" role="cell"><b>Attribué sans OPE</b> · ${esc(bareWhy(unit))}</p><div class="cg-gf" role="cell"><span>${esc(bareTodo)}</span></div></div>`];
    const yr = years.length ? `<p class="cg-note">Attribué par année : ${esc(years.map(year => `${year} ${plain(unit.yearsO[year])}`).join(' · '))}.</p>` : '';
    return `<div class="cg-dm"><section class="cg-sec"><div class="cg-gaps" role="table" aria-label="Financement sans N° OPE"><div class="cg-gh" role="row"><span role="columnheader">Constat</span><span role="columnheader">À faire</span></div>${rows.join('')}</div></section>${yr}</div>`;
  }
  // --- Les OPE du dernier envoi pas encore dans Grist (Antoine, 23/12/2026 : le total doit être celui d'UB Invest) : comptées, listées, sans fiche projet à comparer. Le geste est l'import. ---
  const offWhy = unit => `${unit.codes[0]} : ${eur(unit.attO)} attribués par UB Invest (dernier envoi), et aucune ligne OPE à ce numéro dans Grist. Compté dans le total attribué.`;
  const importAttrs = unit => `data-cg-mimport="${esc(unit.id)}"`;
  function offRowHtml(unit) {
    const open = state.open.has(unit.id), toImport = 'Pas encore dans Grist : ouvre ce dossier dans l\'import';
    const who = unit.holder ? projectRef(unit.holder) : (unit.name ? refBtn(unit.name, importAttrs(unit), toImport) : '<span class="cg-none">Projet non précisé</span>');
    const meta = [unit.programme, unit.financeur].filter(Boolean).join(' · ');
    const money = value => (unit.consoUnread ? `<td class="is-r"><span class="cg-none" title="${esc(consoWhyText(unit))}">pas reçu</span></td>` : `<td class="is-r">${cell(value)}</td>`);
    return `<tr class="cg-main cg-off" data-cg-row="${esc(unit.id)}" tabindex="0" aria-expanded="${open}"><td class="cg-who"><div class="cg-wh"><span class="cg-chev" aria-hidden="true">›</span><div class="cg-wm"><span class="cg-pn">${who}</span><span class="cg-code">${refBtn(unit.codes[0], importAttrs(unit), toImport)}</span>`
      + `${meta ? `<span class="cg-att" title="Programme et financeur, tels qu'UB Invest les donne">${esc(meta)}</span>` : ''}</div></div></td>`
      + `<td class="is-r">${cell(null)}</td><td class="cg-lk">${diffPill('à importer', offWhy(unit))}</td><td class="is-r">${cell(unit.attO)}</td><td class="cg-lk">${linkInstall(unit)}</td><td class="is-r">${instCell(unit)}</td>`
      + `${money(unit.ae)}<td class="cg-lk">${linkPaid(unit)}</td>${money(unit.cp)}<td class="cg-rate">${rateHtml(unit.ae, unit.cp, unit.attO, unit.hasConso)}</td></tr>`
      + `<tr class="cg-det" data-cg-detail="${esc(unit.id)}"${open ? '' : ' hidden'}><td colspan="10">${open ? offDetailHtml(unit) : ''}</td></tr>`;
  }
  function offDetailHtml(unit) {
    const years = L.OPE_YEARS.filter(year => unit.yearsO[year] !== 0);
    const row = `<div class="cg-gap" role="row"><span class="cg-cb is-bad" aria-hidden="true">+</span><p class="cg-gt" role="cell"><b>Pas encore dans Grist</b> · ${esc(offWhy(unit))}</p><div class="cg-gf" role="cell">${actBtn('Dans l\'import', importAttrs(unit), 'Ouvrir le dossier dans l\'import UB Invest')}</div></div>`;
    const yr = years.length ? `<p class="cg-note">Attribué par année : ${esc(years.map(year => `${year} ${plain(unit.yearsO[year])}`).join(' · '))}.</p>` : '';
    return `<div class="cg-dm"><section class="cg-sec"><div class="cg-gaps" role="table" aria-label="OPE pas encore dans Grist"><div class="cg-gh" role="row"><span role="columnheader">Constat</span><span role="columnheader">À faire</span></div>${row}</div></section>${yr}${financeursTable(unit)}</div>`;
  }

  // --- Tableau ---------------------------------------------------------------------------------------------
  function rowHtml(unit, level) {
    if (unit.bare) return bareRowHtml(unit);
    if (unit.offGrist) return offRowHtml(unit);
    const open = state.open.has(unit.id), first = unit.projects[0], hasLine = unit.attO !== null;
    const name = first ? `<span class="cg-pn">${refBtn(first.label, `data-cg-project="${esc(first.id)}"`, `${first.label} : ouvrir la fiche du projet`)}</span>${unit.projects.length > 1 ? `<span class="cg-none cg-more">+${unit.projects.length - 1}</span>` : ''}` : '<span class="cg-none cg-pn">Aucun projet</span>';
    const code = unit.codes.length ? `<span class="cg-code">${unit.codes.map((one, i) => OpeType.iconFor({ id: unit.lineIds[i], code: one }) + opeRef(one, unit.lineIds[i])).join(' + ')}</span>` : '<span class="cg-none cg-code">sans OPE</span>';
    const dupFlagHtml = (DUP() ? DUP().flagHtml(dupFirst(unit.projects.map(project => project.id)), 'cg-pill is-w') : '') + pcFlag(unit.projects.map(project => project.id));
    // Un fils dit de qui il dépend (Antoine, 10/12/2026), cliquable comme tout projet affiché ; rangé sous son parent, il est en retrait (niveau 1, 2…).
    const mother = unit.mother ? `<span class="cg-att">rattaché à ${refBtn(unit.mother.label, `data-cg-project="${esc(unit.mother.id)}"`, `${unit.mother.label} : ouvrir la fiche du projet`)}</span>` : '';
    const kid = level > 0 ? ` cg-kid cg-kid-${Math.min(level, 2)}` : '';
    // Une OPE à ne pas comparer (négatif masqué, tenue par une fiche) garde son engagé et son payé, mais ils n'entrent dans aucun taux : « hors taux » dessous, comme « dont X sans installé » (recette du fil expert, 23/12/2026).
    const outOfRate = value => (unit.negHeld && value > C.TOLERANCE ? '<span class="cg-unr" title="Ce montant n\'entre dans aucun taux : rien à comparer dans cette vue.">hors taux</span>' : '');
    const money = (value, over, why) => (unit.consoUnread ? `<td class="is-r"><span class="cg-none" title="${esc(consoWhyText(unit))}">pas reçu</span></td>` : `<td class="is-r${over ? ' cg-over' : ''}"${over ? ` title="${esc(why)}"` : ''}>${cell(value)}${outOfRate(value)}</td>`);
    return `<tr class="cg-main${kid}" data-cg-row="${esc(unit.id)}" tabindex="0" aria-expanded="${open}"><td class="cg-who"><div class="cg-wh"><span class="cg-chev" aria-hidden="true">›</span><div class="cg-wm">${name}${code}${dupFlagHtml}${mother}</div></div></td>`
      + `<td class="is-r">${cell(unit.attP)}</td><td class="cg-lk">${linkBudget(unit)}</td><td class="is-r">${unit.absent ? `<span class="cg-none" title="${esc(absentWhy(unit))}">pas dans l'envoi</span>` : (unit.negHeld ? '<span class="cg-none" title="Rien à comparer dans cette vue.">—</span>' : cell(unit.attO))}</td><td class="cg-lk">${linkInstall(unit)}</td><td class="is-r">${instCell(unit)}</td>`
      + `${money(hasLine ? unit.ae : null, unit.cases.includes('ae'), 'Dépasse le montant attribué par UB Invest')}<td class="cg-lk">${linkPaid(unit)}</td>${money(hasLine ? unit.cp : null, hasLine && unit.attO >= 0 && !unit.negHeld && unit.cp > unit.attO + C.TOLERANCE, 'Dépasse le montant attribué par UB Invest')}`
      + `<td class="cg-rate">${rateHtml(unit.ae, unit.cp, unit.attO, hasLine && unit.hasConso && !unit.negHeld)}</td></tr>`
      + `<tr class="cg-det" data-cg-detail="${esc(unit.id)}"${open ? '' : ' hidden'}><td colspan="10">${open ? detailHtml(unit) : ''}</td></tr>`;
  }
  const filtering = () => state.filter.size > 0 || !!String(state.search || '').trim();
  const groupOpen = name => state.pgOpen.has(name) || (filtering() && !state.pgShut.has(name));
  function groupRowHtml(group, open) {
    return `<tr class="cg-prog" data-cg-pg="${esc(group.name)}" tabindex="0" aria-expanded="${open}"><td class="cg-who"><div class="cg-wh"><span class="cg-chev" aria-hidden="true">›</span><div class="cg-wm"><b>${esc(group.name)}</b>`
      + `<small>${group.name === C.NO_OPE ? `${plural(group.units.length, 'financement', 'financements')} · attribués sans OPE` : group.name === C.NOT_IN_GRIST ? `${group.units.length} OPE · à importer` : [plural(group.units.length, 'OPE', 'OPE'), group.flagged ? `${group.flagged} à vérifier` : 'rien à vérifier'].filter(Boolean).join(' · ')}</small></div></div></td>${totalCells(group.totals)}</tr>`;
  }
  // « 120 OPE · 3 financements sans N° OPE » : une OPE a un N° OPE, un financement sans N° OPE n'est jamais compté comme une OPE.
  const countText = units => { const bare = units.filter(unit => unit.bare).length; return [plural(units.length - bare, 'OPE', 'OPE'), bare ? `${plural(bare, 'financement', 'financements')} sans N° OPE` : ''].filter(Boolean).join(' · '); };
  function tableHtml(units) {
    const groups = C.groupByProgramme(units);
    const head = '<thead><tr class="cg-bands"><th></th><th class="is-g is-cmp" colspan="5">Budget</th><th class="is-g is-one" colspan="4">Consommation</th></tr>'
      + '<tr><th title="Le nom du projet est son acronyme (le titre complet se lit en ouvrant la fiche)">Acronyme · N° OPE</th><th class="is-r">Montant projet Grist</th><th class="is-r" colspan="2">Attribué UB Invest</th><th class="is-r" colspan="2">Installé sur l\'OPE</th><th class="is-r">Engagé (AE)</th><th class="is-r" colspan="2">Payé (CP)</th>'
      + '<th class="is-r" title="Engagé et payé, en % du montant attribué par UB Invest">Taux AE / CP</th></tr></thead>';
    const total = `<tr class="cg-tot"><td class="cg-who"><div class="cg-wh"><b>Total</b><small>${countText(units)}</small></div></td>${totalCells(C.totalsOf(units))}</tr>`;
    const body = groups.map(group => { const open = groupOpen(group.name); return groupRowHtml(group, open) + (open ? group.units.map(unit => rowHtml(unit, group.depth.get(unit.id) || 0)).join('') : ''); }).join('');
    return `<table class="cg-chain-t"><colgroup><col><col><col><col><col><col><col><col><col><col></colgroup>${head}<tbody>${units.length ? total + body : ''}</tbody></table>${units.length ? '' : '<div class="cg-empty">Aucune OPE pour ce filtre.</div>'}`;
  }
  const anomalyGroups = m => C.FAMILIES.map(family => ({ label: family.label, items: C.CASES.filter(def => def.family === family.key).map(def => ({ key: def.key, label: def.label, glyph: def.glyph, tone: def.tone, count: m.counts[def.key] || 0, help: def.help })) }));
  const filteredUnits = () => C.filterUnits(state.model.units, state.filter, state.search);
  const frDate = iso => (iso ? iso.split('-').reverse().join('/') : '');
  // La légende au-dessus du tableau : ce qui est affiché, les anomalies choisies (retirables), « Tout afficher » / « Tout déplier », puis la date des données et « Comparer à UB Invest ».
  // « 120 sur 130 OPE » (les OPE seulement) puis, quand il y en a, « + 3 sans N° OPE » : les financements sans N° OPE ne sont jamais comptés comme des OPE.
  const capCount = (units, m) => { const bare = units.filter(unit => unit.bare).length; return `${units.length - bare} sur ${m.units.filter(unit => !unit.bare).length} OPE${bare ? ` + ${bare} sans N° OPE` : ''}`; };
  function capLeftHtml(m, units) {
    const names = C.groupByProgramme(units).map(group => group.name), all = names.length > 0 && names.every(groupOpen);
    const hiddenN = m.outOfScope.count + (m.outOfScope.bare || 0), hidden = hiddenN ? ` · ${plural(hiddenN, 'masquée', 'masquées')}` : '';
    return `<span class="cg-cn" id="cg-sum"${hiddenN ? ` title="${esc(`Masquée(s) par le financeur choisi : ${plural(m.outOfScope.count, 'OPE', 'OPE')}${m.outOfScope.bare ? `, ${plural(m.outOfScope.bare, 'financement', 'financements')} sans N° OPE` : ''}`)}"` : ''}>${esc(capCount(units, m))}${esc(hidden)}</span>${AnomaliesPanel.tagsHtml(anomalyGroups(m), state.filter)}`
      + `${filtering() ? '<button type="button" class="cg-reset" id="cg-reset" data-cg-reset>Tout afficher</button>' : ''}${names.length ? `<button type="button" class="cg-reset" data-cg-pgall>${all ? 'Tout replier' : 'Tout déplier'}</button>` : ''}`;
  }
  function capRightHtml() {
    const lots = global.DashboardPage && global.DashboardPage.state ? global.DashboardPage.state.importLots : null, day = frDate(C.lastImportDate(lots));
    const negatifs = global.SubNav && typeof global.SubNav.negHtml === 'function' ? global.SubNav.negHtml() : ''; // la barre de cette page cache le sous-header : la puce « Montants négatifs » est ici
    return `${negatifs}${day ? `<span class="cg-cn" title="Date des dernières données UB Invest chargées dans l'import">Données UB Invest au ${esc(day)}</span>` : ''}${ubButtonHtml()}`;
  }
  // Une ligne au-dessus du tableau : POURQUOI l'installé n'est pas reçu, par cause avec son nombre d'OPE et le geste qui la règle (Antoine, 14/12 : remonter à la source facilement). Rien quand tout est reçu.
  function instWhyHtml(units) {
    const counts = C.totalsOf(units).instUnreadWhy, lines = reasonsList(counts, true);
    if (!lines.length) return '';
    // Le geste est dit en toutes lettres (« lancer synchroniser.bat… ») ET a son bouton (audit 15/12/2026, M13 : zéro impasse). Deux sortes de causes, deux boutons (recette du fil expert, 23/12/2026) : celles qui se règlent
    // dans l'import (envoi, colonne, case vide, totaux) gardent « Ouvrir l'import » ; une OPE absente du dernier envoi est une affaire de numéro : « Signaler » (message à copier), jamais l'import.
    const toImport = Object.keys(counts).some(key => counts[key] && key !== 'absent'), absent = counts.absent > 0;
    const importBtn = toImport || !absent ? '<button type="button" class="cg-act" data-cg-hidimp>Ouvrir l\'import</button>' : '';
    const signalBtn = absent ? actBtn('Signaler', 'data-cg-signal="absente" data-cg-signal-scope="absentes"', global.CoreSignal ? global.CoreSignal.title('absente') : 'Prépare un message à copier') : '';
    return `<p class="cg-instwhy" role="status"><span class="cg-instwhy-t"><b>Installé pas reçu</b> · ${esc(lines.join(' · '))}</span>${signalBtn}${importBtn}</p>`;
  }
  function renderTable() {
    const m = state.model, host = $('cg-tbl');
    if (!m || !m.available || !host) return;
    const units = filteredUnits();
    host.innerHTML = tableHtml(units);
    const why = $('cg-instwhy'); if (why) why.innerHTML = instWhyHtml(units);
    const left = $('cg-capl');
    if (left) left.innerHTML = capLeftHtml(m, units);
  }

  // --- Totaux d'UB Invest saisis (bulle du bandeau « Attribué ») ------------------------------------------------
  const ubMode = () => (global.DashboardPage ? global.DashboardPage.bailleurMode() : 'inn');
  const ubEntered = () => (global.DashboardPage && global.DashboardPage.getUbTotals ? global.DashboardPage.getUbTotals() : { inn: {}, idex: {} });
  const ubCompare = () => C.compareUb(state.model, ubEntered(), ubMode());
  function ubLabel(cmp) {
    if (!cmp.entered) return 'Comparer à UB Invest';
    return cmp.differing ? `UB Invest : ${plural(cmp.differing, 'année en écart', 'années en écart')}` : 'UB Invest : concorde';
  }
  const ubClass = cmp => `cg-ubbtn${cmp.entered ? (cmp.differing ? ' is-diff' : ' is-ok') : ''}`;
  function ubButtonHtml() {
    const cmp = ubCompare();
    return `<button type="button" class="${ubClass(cmp)}" data-cg-ub-toggle aria-expanded="${state.ubOpen}" aria-controls="cg-ub" title="Taper le total attribué de chaque année tel que le site d'UB Invest l'affiche, pour le comparer aux totaux calculés">${esc(ubLabel(cmp))}</button>`;
  }
  const ubDiff = value => (value === null ? '<span class="cg-none">—</span>' : (Math.abs(value) <= C.TOLERANCE ? '<span class="cg-ecart is-ok">0</span>' : `<span class="cg-ecart is-diff">${esc(signed(value))}</span>`));
  const ubCalcCells = row => `<td class="is-r">${cell(row.o)}</td><td class="is-r">${ubDiff(row.eo)}</td><td class="is-r">${cell(row.p)}</td><td class="is-r">${ubDiff(row.ep)}</td>`;
  function ubPopHtml() {
    const mode = ubMode(), both = mode === 'both', cmp = ubCompare(), who = mode === 'idex' ? 'idex' : 'inn';
    const rows = cmp.rows.map(row => {
      const input = `<input type="text" inputmode="decimal" class="cg-ubin" data-cg-ub-input="${row.year}" autocomplete="off" aria-label="Total attribué ${row.year} dans UB Invest, en euros" placeholder="${both ? '—' : 'ex. 900 000'}"`
        + `${both ? ' disabled title="Choisir un seul financeur pour taper son total"' : ''} value="${row.ub === null ? '' : esc(plain(row.ub))}">`;
      return `<tr data-cg-ub-year="${row.year}"><th scope="row">${row.year}</th><td>${input}</td>${ubCalcCells(row)}</tr>`;
    }).join('');
    const total = cmp.total
      ? `<td class="is-r">${esc(plain(cmp.total.ub))}</td>${ubCalcCells({ o: cmp.total.o, eo: cmp.total.eo, p: cmp.total.p, ep: cmp.total.ep })}`
      : `<td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td>`;
    return `<div class="cg-ub" id="cg-ub" role="group" aria-label="Totaux attribués par année dans UB Invest">`
      + `<div class="cg-ub-h"><b>Total attribué par année, tel qu'UB Invest l'affiche</b><span class="cg-pill is-d">${esc(FIN_LABELS[mode])}</span><button type="button" class="cg-link" data-cg-ub-close aria-label="Fermer">Fermer</button></div>`
      + `<div class="cg-sc"><table class="cg-mini cg-ubtbl"><thead><tr><th>Année</th><th>UB Invest (à saisir)</th><th>OPE</th><th title="UB Invest − OPE">UB − OPE</th><th>Projets</th><th title="UB Invest − Projets">UB − Projets</th></tr></thead>`
      + `<tbody>${rows}</tbody><tfoot><tr class="cg-ubtot" data-cg-ub-total><th scope="row" title="Seules les années saisies sont additionnées">Années saisies</th>${total}</tr></tfoot></table></div>`
      + `<p class="cg-note">${both ? '« Les deux » additionne les totaux saisis pour InnovationS et pour Idex : choisis l\'un des deux financeurs pour les modifier.'
        : `Tape, pour ${esc(FIN_LABELS[who])}, le total attribué que le site d'UB Invest affiche pour chaque année ; laisse vide pour ne pas comparer. Écart = UB Invest − l'autre source.`} `
      + 'Les montants saisis sont retenus pour toi dans Grist (Preferences_Widget) ; rien d\'autre n\'est écrit.</p></div>';
  }
  // Après une saisie : seuls les chiffres calculés et le libellé du bouton changent, le champ en cours de frappe n'est pas redessiné.
  function updateUbCells() {
    const cmp = ubCompare(), pop = $('cg-ub');
    const btn = document.querySelector('[data-cg-ub-toggle]');
    if (btn) { btn.className = ubClass(cmp); btn.textContent = ubLabel(cmp); }
    if (!pop) return;
    cmp.rows.forEach(row => {
      const tr = pop.querySelector(`[data-cg-ub-year="${row.year}"]`);
      if (!tr) return;
      Array.from(tr.children).slice(2).forEach(td => td.remove());
      tr.insertAdjacentHTML('beforeend', ubCalcCells(row));
    });
    const tot = pop.querySelector('[data-cg-ub-total]');
    if (tot) tot.innerHTML = `<th scope="row" title="Seules les années saisies sont additionnées">Années saisies</th>${cmp.total
      ? `<td class="is-r">${esc(plain(cmp.total.ub))}</td>${ubCalcCells({ o: cmp.total.o, eo: cmp.total.eo, p: cmp.total.p, ep: cmp.total.ep })}`
      : '<td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td>'}`;
  }
  function onUbChange(input) {
    const P = global.DashboardPage, year = Number(input.getAttribute('data-cg-ub-input'));
    if (!P || !P.setUbTotal || ubMode() === 'both') return;
    const value = C.parseAmount(input.value);
    if (Number.isNaN(value)) { input.classList.add('is-bad'); input.setAttribute('aria-invalid', 'true'); input.title = 'Montant non reconnu : tape des chiffres, par exemple 900 000 ou 1250000,50.'; return; }
    input.classList.remove('is-bad'); input.removeAttribute('aria-invalid'); input.removeAttribute('title');
    P.setUbTotal(ubMode(), year, value);
    input.value = value === null ? '' : plain(value);
    updateUbCells();
  }
  function closeUbInPlace() {
    state.ubOpen = false;
    const pop = $('cg-ub'), btn = document.querySelector('[data-cg-ub-toggle]');
    if (pop) pop.remove();
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function setUbOpen(open, focus) {
    state.ubOpen = open; render();
    const target = open ? document.querySelector('[data-cg-ub-input]:not([disabled])') || document.querySelector('[data-cg-ub-toggle]') : document.querySelector('[data-cg-ub-toggle]');
    if (focus && target && target.focus) target.focus();
  }
  function topHtml() {
    const structure = state.view === 'structure';
    const views = [['montants', 'Montants', 'Attribué, engagé, payé : les cas à repérer par N° OPE'], ['structure', 'Structure', 'Structure UB Invest : Programme > Projet > Financements d\'UB Invest comparés à Grist']]
      .map(([key, label, title]) => `<button type="button" data-cg-view="${key}" class="${state.view === key ? 'is-on' : ''}" aria-pressed="${state.view === key}" title="${esc(title)}">${label}</button>`).join('');
    // Un seul bandeau : les entrées du sous-header (Dashboard | Import UB Invest | Contrôle de gestion) sont dans cette barre, la bande du haut est cachée (SubNav, INLINE).
    // Le bouton « Anomalies » remplace les grosses cartes du haut (Antoine, 08/12/2026) : dans la barre, jamais une ligne de plus ; le panneau se pose par-dessus la page.
    // Vue Structure : le même bouton et le même panneau (composant AnomaliesPanel), avec ses propres anomalies et son bilan ; Montants : les six anomalies de la chaîne des chiffres.
    const m = state.model, sm = structure ? structureModel() : null, sReady = !!(sm && sm.ready);
    const anomalies = structure
      ? (sReady ? AnomaliesPanel.buttonHtml({ selected: state.sFilter, flagged: structureFlagged(sm), open: state.aOpen }) : '')
      : (m && m.available ? AnomaliesPanel.buttonHtml({ selected: state.filter, flagged: m.units.filter(unit => unit.cases.length).length, open: state.aOpen }) : '');
    const panel = !anomalies || !state.aOpen ? ''
      : (structure ? AnomaliesPanel.popHtml({ groups: structureGroups(sm), selected: state.sFilter, shown: structureShown(sm), noun: ['dossier', 'dossiers'], notes: structureNotesHtml(sm) })
        : AnomaliesPanel.popHtml({ groups: anomalyGroups(m), selected: state.filter, shown: filteredUnits().length, noun: ['OPE', 'OPE'] }));
    return `<div class="project-filters cg-top" id="cg-top" role="group" aria-label="Navigation et filtres du contrôle de gestion"><h2 class="visually-hidden">Contrôle de gestion</h2>`
      + (global.SubNav ? global.SubNav.tabsHtml('cg') : '')
      + `<div class="cg-seg" role="group" aria-label="Vue">${views}</div>`
      + (global.SubNav ? global.SubNav.finHtml() : '') + anomalies // le financeur du sous-header, sur les deux vues (Montants ET Structure) ; le bouton « Anomalies » suit
      + `<label class="filter-search"><span class="visually-hidden">Recherche</span><input id="cg-search" type="search" placeholder="Chercher…" title="${structure ? 'Acronyme, titre complet, programme, N° OPE' : 'N° OPE, acronyme'}" aria-label="${structure ? 'Rechercher : acronyme, titre complet, programme, N° OPE' : 'Rechercher : N° OPE, acronyme'}" autocomplete="off" value="${esc(structure ? state.sSearch : state.search)}"></label>${panel}</div>`;
  }
  // Le haut de page seul (bouton, panneau, puces) : les clics du panneau le redessinent sans toucher au reste ; `focus` redonne le focus à la case ou au bouton.
  function redrawTop(focus) {
    const top = $('cg-top');
    if (!top) { render(); return; }
    top.outerHTML = topHtml();
    if (state.view === 'structure') renderStructureTable(); else renderTable();
    const target = focus && document.querySelector(focus);
    if (target && target.focus) target.focus();
  }
  function closePanelInPlace() {
    state.aOpen = false;
    const pop = $('cg-apop'), btn = $('cg-abtn');
    if (pop) pop.remove();
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function footHtml() {
    // Deux lignes au plus (guide d'interface : « aucun paragraphe de plus de 2 lignes ») ; l'ordre des colonnes se lit dans l'en-tête. Un ✓ ne se pose JAMAIS entre deux montants qui diffèrent (Antoine, 08/12/2026, capture 145 385 → 143 702 avec un ✓ vert) :
    // égaux = ✓ vert ; écart normal (payé < engagé) = pastille grise ; écart anormal = pastille orange.
    return '<div class="cg-foot"><p><b>Lecture :</b> ✓ = montants identiques ; écart gris = normal (payé &lt; engagé : pas encore tout payé) ; pastille orange = à vérifier. « Installé sur l\'OPE » = « Montant total » d\'UB Invest, lu tel quel (« pas reçu » quand le dernier envoi ne le porte pas). Taux en % de l\'attribué par UB Invest.</p></div>';
  }

  // --- Vue « Structure UB Invest » ---------------------------------------------------------------------------
  const SC = () => global.StructureCompareLogic; // lu à l'appel : ce script est chargé avant structure-compare-logic.js
  // Le calcul rejoue la review de l'import : mémorisé tant que l'export, le brouillon et les tables de Grist ne changent pas.
  function structureModel() {
    const P = global.DashboardPage;
    if (!P || !SC() || !P.importInputs) return null;
    const input = P.importInputs();
    if (!input) return { ready: false, empty: true };
    input.fin = P.bailleurMode(); // le financeur du sous-header : les dossiers d'un autre financeur ne sont ni listés ni comptés
    const sig = [input.rows, input.lots, input.projets, input.lignes, input.programmes, input.grandsProgrammes, input.draftJson, input.fin, input.journal];
    if (state.structure && state.structure.sig.every((item, index) => item === sig[index])) return state.structure.model;
    const model = SC().compute(input);
    state.structure = { sig, model };
    return model;
  }
  const findNode = (model, key) => (model && model.ready ? model.programmes.flatMap(group => group.projects).find(node => node.key === key) : null);
  const FILTER_MARK = { missing: '✕', confirm: '?', programme: '≠', valeurs: '≠', todo: '▲', finMissing: '−', finExtra: '+' };
  // Les anomalies de la vue Structure, rangées en deux groupes pour le panneau « Anomalies » (le même composant que la vue Montants) : le dossier (projet) et ses financements.
  const FILTER_GROUPS = [['Projets', ['missing', 'confirm', 'programme', 'valeurs', 'todo']], ['Financements', ['finMissing', 'finExtra']]];
  function structureGroups(model) {
    return FILTER_GROUPS.map(([label, keys]) => ({ label, items: keys.map(key => SC().FILTERS.find(def => def.key === key)).map(def => ({ key: def.key, label: def.label, glyph: FILTER_MARK[def.key], tone: def.tone, count: model.counts.byFilter[def.key] || 0, help: def.help })) }));
  }
  // Le nombre sur le bouton : les dossiers qui portent au moins une anomalie (un dossier compté une fois, même s'il en porte trois).
  const structureFlagged = model => model.programmes.reduce((sum, group) => sum + group.projects.filter(node => SC().FILTERS.some(def => node.flags.has(def.key))).length, 0);
  const structureShown = model => SC().filterTree(model, state.sFilter, state.sSearch).reduce((sum, group) => sum + group.projects.length, 0);
  // Ce que disaient les trois grosses cartes en dehors des cases : le bilan, en gris sous les cases du panneau (chaque nombre n'est dit qu'une fois).
  function structureNotesHtml(model) {
    const c = model.counts, confirm = c.projects.probable + c.projects.ambiguous;
    const linesRest = c.financements.ub - c.financements.ok - c.financements.missing - c.financements.inMissingProjects; // jamais un reste muet : s'il y en a, il est dit
    // Les parties font le TOTAL (relecture indépendante du 08/12 : « 38 dossiers · 32 + 1 + 1 = 34 » : les 4 absents de Grist manquaient à la phrase) : retrouvés + à confirmer + absents + non affichés = dossiers.
    return `<div class="cg-legend"><span><b>${c.projects.exportTotal}</b> dossiers dans UB Invest : <b>${c.projects.found}</b> retrouvés dans Grist${confirm ? ` · <b>${confirm}</b> à confirmer` : ''}${c.projects.missing ? ` · <b>${c.projects.missing}</b> absent${c.projects.missing > 1 ? 's' : ''} de Grist` : ''}${c.projects.excluded ? ` · <b>${c.projects.excluded}</b> non affiché${c.projects.excluded > 1 ? 's' : ''}` : ''}</span><span title="Dans la review de l'import : projets qui n'attendent plus que « Écrire » (prêts), ou déjà à jour"><b>${c.imp.ready}</b> prêts à écrire · <b>${c.imp.same}</b> à jour</span></div>`
      + `<div class="cg-legend"><span><b>${c.financements.ub}</b> lignes d'UB Invest : <b>${c.financements.ok}</b> dans Grist${c.financements.missing ? ` · <b>${c.financements.missing}</b> manquante${c.financements.missing > 1 ? 's' : ''}` : ''}${c.financements.inMissingProjects ? ` · <b>${c.financements.inMissingProjects}</b> dans des projets absents` : ''}${linesRest ? ` · <b>${linesRest}</b> autre${linesRest > 1 ? 's' : ''} (à confirmer)` : ''}</span></div>`
      + `<div class="cg-legend" title="Chaque écart propose son correctif, dans le détail d'un dossier"><span>Correctifs :</span><span><b>${c.fixes.auto}</b> réglés par « Écrire »</span><span><b>${c.fixes.choice}</b> à choisir (Grist ou UB Invest)</span>${c.fixes.done ? `<span><b>${c.fixes.done}</b> choisi${c.fixes.done > 1 ? 's' : ''}, à écrire</span>` : ''}</div>`;
  }
  const ST_PILL = { found: 'is-d', probable: 'is-w', ambiguous: 'is-w', blocked: 'is-b', missing: 'is-b' };
  const ICON_TODO = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"><path d="M8 1.6 15 14H1z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 6v4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="12" r=".9" fill="#fff"/></svg>';
  // Le dossier dans la review de l'import (Antoine, 07/12/2026) : « À régler » = au moins une case rouge ou orange, ou une ligne de Grist à vérifier.
  const IMP_LABEL = { todo: 'À régler dans l\'import', later: 'Mis de côté (⏱ Plus tard)', ready: 'Prêt à écrire', same: 'À jour dans l\'import', skip: 'Écarté dans l\'import', bare: 'Hors import' };
  const impOpen = node => node.imp.status === 'todo' || node.imp.gristPending > 0;
  function impTitle(node) {
    const lines = [IMP_LABEL[node.imp.status] + (node.imp.gristPending ? ` · ${plural(node.imp.gristPending, 'ligne de Grist à vérifier', 'lignes de Grist à vérifier')}` : '')].concat(node.imp.causes.slice(0, 5).map(cause => `• ${cause}`));
    if (node.imp.causes.length > 5) lines.push(`… et ${node.imp.causes.length - 5} autre${node.imp.causes.length - 5 > 1 ? 's' : ''}`);
    lines.push('Cliquer pour ouvrir ce dossier dans l\'import.');
    return lines.join('\n');
  }
  // Ce que le côté UB Invest additionne pour une OPE : sa part dans ce dossier + celle de chaque autre dossier qui cite le même N° OPE (Grist porte le total de la ligne).
  const othersText = others => others.slice(0, 2).map(part => `${eur(part.att)} (${part.name})`).join(' + ') + (others.length > 2 ? ` + ${others.length - 2} autre${others.length > 3 ? 's' : ''}` : '');
  // Le côté UB Invest d'un écart de montant : la part de ce dossier pour une OPE partagée (jamais le total de l'OPE), le montant de la ligne sinon.
  const AMOUNT_ZERO = 0.5; // sous 50 centimes, la fiche n'a « aucun budget » sur l'OPE
  const ubSide = item => `${eur(item.e)} dans UB Invest`;
  // UNE phrase claire (Antoine, 08/12/2026 : « je ne sais pas quel est le souci ni comment le corriger ») : ce que dit UB Invest, puis ce que dit la fiche du projet.
  const gapWords = item => (item.byPart
    ? `UB Invest attribue ${eur(item.e)} de cette OPE à ce projet ; dans Grist, ${item.g > AMOUNT_ZERO ? `la fiche du projet en porte ${eur(item.g)}` : 'la fiche du projet n\'a aucun budget sur cette OPE'}`
    : `montant attribué ${eur(item.g)} dans Grist, ${ubSide(item)}`);
  const valuesTitle = node => [node.nameGap ? `Acronyme : « ${node.nameGap.g} » dans Grist, « ${node.nameGap.e} » dans UB Invest${node.nameGap.identical.length ? ` (même acronyme que ${node.nameGap.identical.map(item => item.label).slice(0, 3).join(', ')}…)` : ''}` : ''].concat(node.amountGaps.map(item => `${item.code} : ${gapWords(item)}`)).filter(Boolean).join('\n');
  function sBadgesHtml(node) {
    const badges = [];
    const dupId = dupFirst(dupIdsOfNode(node));
    if (dupId) badges.push(DUP().flagHtml(dupId, 'cg-pill is-w'));
    const pcBadge = pcFlag(dupIdsOfNode(node));
    if (pcBadge) badges.push(pcBadge);
    if (impOpen(node)) badges.push(`<button type="button" class="cg-todo" data-cg-simport="${esc(node.key)}" title="${esc(impTitle(node))}" aria-label="${esc(IMP_LABEL.todo)}">${ICON_TODO}</button>`);
    if (node.status === 'missing') badges.push('<span class="cg-pill is-b">Absent de Grist</span>');
    else if (node.status !== 'found') badges.push(`<span class="cg-pill is-w">${esc(node.statusLabel)}</span>`);
    const view = SC().programmeGapView(node);
    if (view) badges.push(`<span class="cg-pill is-w" title="${esc(view.title)}">${esc(view.pill)}</span>`);
    // Nom ou montant différent (jamais un ✓ « conforme » : Antoine, 07/12/2026) : une seule pastille, le détail dit lequel.
    // Un nom que l'import a coupé (08/12/2026) : pas un écart, une information grise ; le bouton « Rétablir » est dans le bandeau du détail.
    if (node.nameCut && !node.nameGap) badges.push(`<span class="cg-pill is-d" title="${esc(`L'acronyme de Grist « ${node.nameCut.g} » est le début de celui d'UB Invest : l'import l'avait coupé. « Prendre UB Invest : nom complet » dans le détail du projet.`)}">Acronyme coupé</span>`);
    if (node.titleGap) badges.push(`<span class="cg-pill is-w" title="${esc(`Titre complet : « ${node.titleGap.g} » dans Grist, « ${node.titleGap.e} » dans UB Invest. Le dossier reste à régler tant que le nom d'UB Invest ne correspond ni à l'acronyme ni au titre.`)}">Titre différent</span>`);
    if (node.nameGap || node.amountGaps.length) badges.push(`<span class="cg-pill is-w" title="${esc(valuesTitle(node))}">${node.nameGap && node.amountGaps.length ? 'Acronyme et montant' : (node.nameGap ? (node.nameGap.identical.length ? 'Acronyme identique' : 'Acronyme différent') : 'Montant différent')}</span>`);
    const missing = node.opes.filter(ope => ['absente', 'a-relier', 'autre'].includes(ope.state)).length + node.opes.reduce((sum, ope) => sum + ope.lines.filter(line => line.state === 'financeur').length, 0);
    const extra = node.extraOpes.length + node.opes.reduce((sum, ope) => sum + ope.extraFinanceurs.length, 0);
    if (missing) badges.push(`<span class="cg-pill is-b" title="Financements d'UB Invest absents de Grist">${plural(missing, 'manquant', 'manquants')}</span>`);
    if (extra) badges.push(`<span class="cg-pill is-w" title="Dans Grist, pas dans UB Invest">${extra} en trop</span>`);
    if (badges.length) return `<div class="cg-cases">${badges.join('')}</div>`;
    // Conforme, mais avec une OPE partagée : le total de Grist (18 144) n'est pas la part de ce dossier (10 080) ; la pastille grise dit pourquoi les deux nombres de la ligne diffèrent.
    const shared = node.opes.filter(ope => ope.state === 'ok' && ope.sharedN > 1);
    return shared.length ? `<div class="cg-cases"><span class="cg-pill is-d" title="${esc(shared.map(sharedTitle).join('\n'))}">Partagée ×${Math.max(...shared.map(ope => ope.sharedN))}</span></div>` : '<span class="cg-okmark">OK</span>';
  }
  // Deux côtés alignés (Antoine, 04/12/2026 : « un côté Grist / Dashboard et l'autre côté UB Invest, les volets se déplient en même temps pour garder l'alignement ») : les mêmes sept colonnes pour
  // les en-têtes, les programmes, les projets et leurs financements (table à largeurs fixes), de sorte qu'une ligne du Dashboard et la ligne d'UB Invest qui lui correspond sont l'une en face de l'autre.
  // Un projet = un <tbody> : sa ligne, puis (dépliée) une bande « ce qui diffère » et une ligne par financement d'UB Invest, avec en face la ligne OPE de Grist.
  // Références cliquables (règle permanente d'Antoine, 07/12/2026 : « toute OPE ou tout projet affiché ouvre sa modale », des deux côtés) : un projet de Grist ouvre sa fiche, une ligne OPE de Grist sa modale ;
  // ce que Grist ne connaît pas encore (OPE ou projet qui n'existe que dans l'export) ouvre son dossier dans l'import. Un bouton « cg-ref » : il n'ouvre ni ne replie la ligne qui le porte.
  // Un nom long peut être raccourci par la mise en page (3 lignes) : le survol le dit en entier.
  const refBtn = (label, attrs, title) => `<button type="button" class="cg-ref" ${attrs} title="${esc(String(label).length > 30 ? `${label} : ${title}` : title)}">${esc(label)}</button>`;
  const projectRef = (project, label) => (project && project.id ? refBtn(label || project.label, `data-cg-project="${esc(project.id)}"`, 'Ouvrir la fiche du projet') : esc(label || (project && project.label) || ''));
  const opeRef = (code, ligneId, dossierKey) => {
    if (!code) return '—';
    if (ligneId) return refBtn(code, `data-cg-ope-open="${esc(ligneId)}"`, 'Ouvrir la ligne OPE');
    return dossierKey ? refBtn(code, `data-cg-simport="${esc(dossierKey)}"`, 'Pas encore dans Grist : ouvre ce dossier dans l\'import') : esc(code);
  };
  // La ligne OPE de Grist d'un N° OPE d'un dossier (les OPE de l'export, puis celles que Grist porte en plus).
  const ligneIdOf = (node, code) => {
    const ope = node.opes.find(item => item.code === code && item.grist), extra = node.extraOpes.find(item => item.code === code);
    return ope ? ope.grist.ligneId : (extra ? extra.ligneId : 0);
  };
  const codeRef = (node, code) => opeRef(code, ligneIdOf(node, code), node.key);
  // Une phrase du détail qui cite des projets de Grist par leur nom : chaque nom devient une référence (le texte reste échappé).
  const withProjectRefs = (text, refs) => (refs || []).reduce((html, ref) => html.split(esc(ref.label)).join(projectRef(ref)), esc(text));
  const GLYPH = { ok: ['✓', 'is-ok', 'Identique de chaque côté'], diff: ['≠', 'is-warn', 'Écart'], miss: ['✕', 'is-bad', 'Manque dans Grist'], extra: ['+', 'is-warn', 'Seulement dans Grist'], ask: ['?', 'is-warn', 'À confirmer'], mute: ['·', 'is-mute', ''], cut: ['≈', 'is-mute', 'Acronyme coupé : l\'acronyme de Grist est le début du nom d\'UB Invest'] };
  const glyph = (kind, title) => { const [mark, tone, hint] = GLYPH[kind]; return `<span class="cg-gl ${tone}" title="${esc(title || hint)}">${mark}</span>`; };
  const projectGlyph = node => (node.status === 'missing' || node.status === 'blocked' ? 'miss' : (node.status !== 'found' ? 'ask' : (node.gaps || node.titleGap ? 'diff' : (node.nameCut ? 'cut' : 'ok'))));
  // Gravité d'un indicateur : le programme porte au moins celle du pire de ses projets (✓ et · = rien à signaler ; ? ≠ + = orange ; ✕ = manque).
  const GLYPH_RANK = { ok: 0, mute: 0, cut: 0, ask: 1, diff: 1, extra: 1, miss: 2 };
  function programmeGlyph(group, ownKind, ownHint) {
    const worst = group.projects.reduce((rank, node) => Math.max(rank, GLYPH_RANK[projectGlyph(node)] || 0), 0);
    if (worst <= (GLYPH_RANK[ownKind] || 0)) return { kind: ownKind, hint: ownHint };
    const concerned = group.projects.filter(node => (GLYPH_RANK[projectGlyph(node)] || 0) > 0).length;
    return { kind: worst >= 2 ? 'miss' : 'diff', hint: `${concerned > 1 ? `${concerned} projets ont` : '1 projet a'} un écart ou un point à régler : déplie le programme pour le voir` };
  }
  const opeGlyph = ope => (ope.state === 'ok' ? (ope.amountGap || ope.lines.some(line => line.state === 'financeur') ? 'diff' : 'ok') : (ope.state === 'projet-absent' || ope.state === 'sans-numero' ? 'mute' : 'miss'));
  function sRowHtml(node) {
    const open = state.sOpen.has(node.key);
    const lines = node.opes.reduce((sum, ope) => sum + ope.lines.length, 0), codes = node.opes.filter(ope => ope.key).length;
    const pill = node.status === 'found' ? '' : `<span class="cg-pill ${ST_PILL[node.status]}">${esc(node.statusLabel)}</span> `;
    const more = node.family.length > 1 ? ` <span class="cg-none" title="${esc(node.family.slice(1).map(item => item.label).join(', '))}">+${node.family.length - 1} rattachée${node.family.length > 2 ? 's' : ''}</span>` : '';
    // Un acronyme GARDÉ (« volontairement différent », Antoine 07/12/2026) : pas d'alerte, le nom de Grist reste, et le nom que l'export lui donne est dit en petit dessous, en gris.
    const kept = node.keptName ? `<small class="cg-kept" title="Nom qu'UB Invest donne à ce projet : correspondance retenue, ce n'est pas un écart. Elle se retire dans l'import, fenêtre « Correspondances ».">UB Invest : « ${esc(node.keptName)} »</small>` : '';
    const left = node.project
      ? `${pill}<b>${projectRef(node.project)}</b>${more}${kept}`
      : `${pill}${node.candidates.length ? `<small class="cg-cands" title="${esc(node.candidates.map(item => item.label).join(' · '))}">${node.candidates.map(item => `<span class="cg-cand">${projectRef(item)}</span>`).join('')}</small>` : ''}`;
    // Le titre de l'export ouvre le projet de Grist qui lui correspond ; sans projet trouvé, le dossier dans l'import.
    const title = node.project ? refBtn(node.name, `data-cg-project="${esc(node.project.id)}"`, 'Ouvrir la fiche du projet de Grist') : refBtn(node.name, `data-cg-simport="${esc(node.key)}"`, 'Ce projet n\'est pas encore dans Grist : ouvre son dossier dans l\'import');
    return `<tr class="cg-main" data-cg-srow="${esc(node.key)}" tabindex="0" aria-expanded="${open}"><td class="cg-proj cg-lc"><span class="cg-chev" aria-hidden="true">›</span>${left}</td>`
      + `<td class="is-r cg-lc">${node.gristAtt === null ? '<span class="cg-none">—</span>' : esc(plain(node.gristAtt))}</td><td class="cg-mid">${glyph(projectGlyph(node), projectGlyph(node) === 'diff' ? 'Écart : le détail du dossier dit lequel' : node.statusLabel)}</td>`
      + `<td class="cg-proj cg-rc"><b>${title}</b></td><td class="is-r cg-rc">${codes ? `${plural(codes, 'OPE', 'OPE')} · ${plural(lines, 'ligne', 'lignes')}` : '<span class="cg-none">sans N° OPE</span>'}</td>`
      + `<td class="is-r cg-rc">${codes ? esc(plain(node.ubAtt)) : '<span class="cg-none">—</span>'}</td><td>${sBadgesHtml(node)}</td></tr>`;
  }
  // Les trois sortes de correctif : réglé tout seul à « Écrire », un choix à faire dans l'import, ou à faire à la main dans Grist.
  // Un correctif ne porte plus de mot-pastille (« Choix à faire », « Automatique », « À la main », « Posé au brouillon » : Antoine, 08/12/2026, « ce n'est pas clair pour l'utilisateur ») : il est ses boutons,
  // dont le libellé dit le geste et d'où vient la valeur (« Garder Grist : X », « Prendre UB Invest : Y », « Créer dans Grist : Z »). Le dictionnaire est js/core/labels.js (CoreLabels).
  const OPE_WHY = { absente: 'absente de Grist', 'a-relier': 'à relier au projet', autre: 'portée par un autre projet' };
  // La bande d'un projet déplié (Antoine, 07/12/2026 : « tout est fouillis ») : UN tableau « Écart | Correctif » (chaque écart face à son correctif, un seul endroit), puis
  // « Dans l'import » (l'état du dossier dans la review, et le bouton pour l'y ouvrir), puis les liens vers les fiches. Le détail de chaque correctif est dans son infobulle.
  const gapTone = tone => (tone === 'bad' ? ['−', 'is-bad'] : ['+', 'is-warn']);
  // Chaque écart est suivi de son correctif (`fixes` suit le même ordre que les écarts, rangés par `gap` et N° OPE).
  function pairFixes(items, fixes) {
    const used = new Set();
    const rows = items.map(item => {
      const index = fixes.findIndex((fix, i) => !used.has(i) && fix.gap === item.gap && fix.code === (item.code || ''));
      if (index < 0) return Object.assign({ fix: null }, item);
      used.add(index);
      return Object.assign({ fix: fixes[index] }, item);
    });
    fixes.forEach((fix, i) => { if (!used.has(i) && fix.gap !== 'coupe') rows.push({ tone: 'warn', html: fix.who ? `<b>${esc(fix.label)}</b> ${projectRef({ id: fix.who.id, label: fix.who.label })}${fix.who.meta ? ` · ${esc(fix.who.meta)}` : ''}` : `<b>${esc(fix.label)}</b>`, gap: fix.gap, code: fix.code, fix }); }); // « coupe » : pas un écart, son bouton est dans le bandeau
    return rows;
  }
  const writeButton = key => `<button type="button" class="cg-act is-main" data-cg-write="${esc(key)}" title="Ouvre le récapitulatif « Écrire dans Grist » : tu relis, tu valides, ça part">Écrire maintenant</button>`;
  // Ce que « Écrire » fera VRAIMENT de ce dossier (08/12/2026, Antoine : « je clique sur Écrire maintenant, puis sur Écrire : il se passe rien ») : un dossier qui reste « À régler » (une autre case orange du tableau d'import,
  // par exemple le titre complet) n'est pas écrit, même avec un correctif posé au brouillon. On ne lui propose donc pas « Écrire maintenant » : on dit ce qui reste à trancher, avec un bouton qui ouvre sa ligne d'import.
  const writableNode = node => !!node && !!node.imp && (node.imp.status === 'ready' || (node.imp.status === 'same' && !!node.imp.writes && node.imp.writes.length > 0));
  const blockedWhy = node => {
    const st = node.imp.status, causes = node.imp.causes || [];
    if (st === 'todo') return causes.length ? `« Écrire » n'écrit pas ce dossier tant qu'il reste à régler : ${causes.join(' ; ')}.` : 'Ce dossier reste à régler dans l\'import : « Écrire » ne l\'écrit pas.';
    if (st === 'later') return 'Ce dossier est mis de côté (⏱) : « Écrire » ne l\'écrit pas.';
    if (st === 'skip') return 'Ce dossier est écarté : « Écrire » ne l\'écrit pas.';
    return 'Rien à écrire pour ce dossier.';
  };
  // Après un choix, TOUJOURS l'un des deux (Antoine, 08/12/2026, 14:37 : « j'ai fait une modif et elle ne se fait pas, et je n'ai pas de bouton pour la pousser ») : « Écrire maintenant », qui écrit vraiment, ou la
  // RAISON dite en toutes lettres (jamais seulement dans une infobulle) avec un bouton orange qui règle ce qui bloque. Un état = une raison + un geste ; « Pas écrit » ne règle rien et n'existe plus.
  //   todo : une autre case du dossier reste à trancher → « Régler ce dossier » (ouvre sa ligne d'import) · later : mis de côté (⏱) → « Reprendre ce dossier » · skip : écarté → « Remettre dans l'import »
  //   same : le plan n'écrit rien (valeur déjà identique, colonne non écrivable) → « Annuler ce choix » · bare : dossier sans N° OPE, que l'import ne traite pas → « Ouvrir la fiche ».
  const BLOCKED = {
    // Le nom d'UB Invest plus court que le titre de Grist : la ligne « Titre complet » se tait (UB Invest n'a pas de titre complet), c'est la ligne « Acronyme différent » qui règle le dossier : la raison le dit avec ces mots.
    todo: node => ({ why: node.titleCovered ? 'Le nom d\'UB Invest n\'est pas l\'acronyme de Grist : règle la ligne « Acronyme différent »' : (node.imp.causes && node.imp.causes[0]) || 'Une autre case du dossier reste à trancher', label: 'Régler ce dossier', title: blockedWhy(node) }),
    later: node => ({ why: 'Dossier mis de côté (⏱ Plus tard)', label: 'Reprendre ce dossier', title: blockedWhy(node) }),
    skip: node => ({ why: 'Dossier écarté de l\'import', label: 'Remettre dans l\'import', title: blockedWhy(node) }),
    same: node => ({ why: node.imp.noOp ? `Rien ne s'écrit : ${node.imp.noOp}` : 'Rien ne s\'écrit : Grist a déjà cette valeur', label: 'Annuler ce choix', title: 'Retire le choix posé au brouillon (Ctrl+Z dans l\'import fait la même chose).' }),
    // Un dossier sans N° OPE n'a rien à écrire (aucune ligne d'import) : un choix resté au brouillon (« OPE confirmée dans ce projet ») se retire d'un bouton ; le retrait d'une OPE, lui, s'écrit tout de suite.
    bare: () => ({ why: 'UB Invest liste ce projet sans N° OPE : rien à écrire pour ce choix', label: 'Annuler ce choix', title: 'Retire le choix posé au brouillon (Ctrl+Z dans l\'import fait la même chose).' })
  };
  // Un choix qui vise une colonne que Grist n'accepte pas (formule, absente) : le dossier peut s'écrire pour d'autres raisons, ce choix-là jamais (il serait « posé » sans effet).
  const GAP_COLUMN = { nom: 'Acronyme', coupe: 'Acronyme', titre: 'Projet', programme: 'Programme' }, GAP_CELL = { nom: 'acr', coupe: 'acr', titre: 'name', programme: 'prog' };
  const lostColumn = (node, fix) => (fix && GAP_COLUMN[fix.gap] && node.imp.lost && node.imp.lost.includes(GAP_COLUMN[fix.gap]) ? GAP_COLUMN[fix.gap] : '');
  const blockedKind = node => (node.imp.status === 'todo' || node.imp.status === 'later' || node.imp.status === 'skip' || node.imp.status === 'bare' ? node.imp.status : 'same');
  const blockedHtml = (node, kind, info, extra, editId) => `<span class="cg-bwhy" role="status">${esc(info.why)}</span><button type="button" class="cg-act is-warn" data-cg-blocked="${esc(node.key)}" data-cg-bkind="${kind}"${editId ? ` data-cg-bedit="${esc(editId)}"` : ''} title="${esc(info.title)}">${esc(info.label)}</button>${extra || ''}`;
  const writeCta = (node, key, fix) => {
    if (!node) return writeButton(key);
    const lost = lostColumn(node, fix);
    if (lost) return blockedHtml(node, 'same', { why: `Ce choix ne peut pas s'écrire : la colonne « ${lost === 'Projet' ? 'Titre complet' : lost} » de Projets n'est pas modifiable par le widget (formule ou absente)`, label: 'Annuler ce choix', title: 'Retire le choix posé au brouillon.' }, node.project ? `<button type="button" class="cg-act" data-cg-blocked="${esc(node.key)}" data-cg-bkind="bare">Ouvrir la fiche</button>` : '', `${node.key}|${GAP_CELL[fix.gap]}`);
    if (writableNode(node)) return writeButton(node.key);
    const kind = blockedKind(node);
    return blockedHtml(node, kind === 'bare' ? 'same' : kind, BLOCKED[kind](node), '', fix && fix.editId); // « bare » : même geste que « same » (annuler le choix) ; le bouton « Ouvrir la fiche » d'une colonne en formule garde son propre kind
  };
  // Le bouton d'un correctif réglé par « Écrire » : il porte le geste (« Créer dans Grist : OPE-… ») et ouvre la fenêtre « Écrire » de ce dossier ; un dossier qui ne peut pas s'écrire dit sa raison et porte le bouton qui la règle (writeCta).
  const autoButton = (node, fix) => (writableNode(node)
    ? `<button type="button" class="cg-act" data-cg-write="${esc(node.key)}" title="${esc(`Ouvre la fenêtre « Écrire dans Grist » pour ce projet : tu relis, tu valides, ça part. ${fix.how}`)}">${esc(fix.btn)}</button>`
    : `<span class="cg-flabel">${esc(fix.btn)}</span>${writeCta(node, undefined, fix)}`);
  function fixCellHtml(node, fix, index) {
    if (!fix) return '';
    const acts = fix.acts.map((act, i) => `<button type="button" class="cg-act" data-cg-fix="${esc(node.key)}|${index}|${i}" data-cg-side="${esc(act.side || '')}" title="${esc(`${actTitle(act)} ${fix.how || ''}`.trim())}">${esc(act.label)}</button>`).join('');
    // Posé au brouillon : « Écrire maintenant » juste à côté (Antoine, 07/12/2026 : « me laisse pas dans une impasse ») ; il rouvre la fenêtre de confirmation de l'import.
    if (fix.done) return `<span class="cg-fdone">✓ ${esc(fix.done)}</span>${writeCta(node, undefined, fix)}`;
    // Le seul cas où un bouton OUVRE une fiche au lieu d'écrire : le widget ne PEUT PAS écrire (colonne en formule, chiffre qui ne se découpe pas…) ; la raison est dite à côté du bouton, jamais en infobulle seule.
    if (acts) return (fix.cannotWrite ? `<span class="cg-bwhy" role="status">${esc(fix.cannotWrite.charAt(0).toUpperCase() + fix.cannotWrite.slice(1))}</span>` : '') + acts + (fix.tone === 'auto' && fix.btn ? autoButton(node, fix) : ''); // un correctif réglé par « Écrire » garde son bouton à côté de « Rattacher… »
    if (fix.tone === 'auto' && fix.btn) return autoButton(node, fix);
    return `<span class="cg-flabel${fix.tone === 'auto' ? ' is-auto' : ''}" title="${esc(fix.how || '')}">${esc(fix.label)}</span>`;
  }
  function sWhyRowHtml(node) {
    const why = [];
    if (node.status === 'missing') why.push({ tone: 'bad', gap: 'projet', html: '<b>Projet absent de Grist</b> : UB Invest le liste, aucun projet de Grist ne correspond.' });
    else if (node.status !== 'found') why.push({ tone: 'warn', gap: 'projet', html: `<b>${esc(node.statusLabel)}</b> : ${esc(node.reason || 'rapprochement avec Grist à confirmer dans l\'import')}` });
    const gapView = SC().programmeGapView(node);
    if (gapView) why.push({ tone: 'warn', gap: 'programme', html: `<b>${esc(gapView.scale)}</b> : ${esc(gapView.why)}` });
    if (node.nameGap) why.push({ tone: 'warn', gap: 'nom', html: node.nameGap.identical.length
      ? `<b>Acronyme identique, à distinguer</b> : « ${esc(node.nameGap.g)} » est aussi l'acronyme de ${node.nameGap.identical.length} autre${node.nameGap.identical.length > 1 ? 's' : ''} projet${node.nameGap.identical.length > 1 ? 's' : ''} de Grist ; UB Invest dit « ${esc(node.nameGap.e)} ».`
      : `<b>Acronyme différent</b> : « ${esc(node.nameGap.g)} » dans Grist, « ${esc(node.nameGap.e)} » dans UB Invest.` });
    if (node.titleGap) why.push({ tone: 'warn', gap: 'titre', html: `<b>Titre complet différent</b> : « ${esc(node.titleGap.g)} » dans Grist, « ${esc(node.titleGap.e)} » dans UB Invest.` });
    node.amountGaps.forEach(item => why.push({ tone: 'warn', gap: 'montant', code: item.code, html: `<b>${codeRef(node, item.code)}</b> : ${esc(gapWords(item))}${item.byPart ? ` (OPE partagée ×${item.sharedN} : chaque côté compte la part de ce projet)` : ''}.` }));
    node.opes.forEach(ope => {
      if (ope.state === 'absente' || ope.state === 'a-relier' || ope.state === 'autre') why.push({ tone: 'bad', gap: 'ope', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : ${esc(OPE_WHY[ope.state])}. ${withProjectRefs(ope.detail, ope.grist ? ope.grist.holderRefs : [])}` });
      ope.lines.filter(line => line.state === 'financeur').forEach(line => why.push({ tone: 'bad', gap: 'financeur', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : ${esc(line.note)}` }));
      if (ope.extraFinanceurs.length) why.push({ tone: 'warn', gap: 'financeur', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : bailleur ${esc(ope.extraFinanceurs.join(', '))} noté dans Grist, absent d'UB Invest.` });
    });
    node.extraOpes.forEach(item => why.push({ tone: 'warn', gap: 'extra', code: item.code, html: `<b>${codeRef(node, item.code)}</b> en trop : dans Grist (${esc(eur(item.att))}), pas dans UB Invest.` }));
    const dupId = dupFirst(dupIdsOfNode(node));
    if (dupId) why.push({ tone: 'warn', gap: 'doublon', html: DUP().noteHtml(dupId), fixHtml: `${DUP().mergeButtonHtml(dupId, 'cg-act')}${DUP().dismissButtonHtml(dupId, 'cg-link')}` });
    const pcId = pcFirst(dupIdsOfNode(node));
    if (pcId) why.push({ tone: 'warn', gap: 'parent', html: PCUI().noteHtml(pcId), fixHtml: PCUI().actionsHtml(pcId, 'cg-act') });
    const rows = pairFixes(why, node.fixes);
    const gaps = rows.length
      ? '<div class="cg-gaps" role="table" aria-label="Écarts et correctifs"><div class="cg-gh" role="row"><span role="columnheader">Écart</span><span role="columnheader">Correctif</span></div>'
        + rows.map(row => { const [mark, cls] = gapTone(row.tone); return `<div class="cg-gap" role="row"><span class="cg-cb ${cls}" aria-hidden="true">${mark}</span><p class="cg-gt" role="cell">${row.html}</p><div class="cg-gf" role="cell">${row.fixHtml || fixCellHtml(node, row.fix, node.fixes.indexOf(row.fix))}</div></div>`; }).join('') + '</div>'
      : '';
    // « Dans l'import » : l'état du dossier dans la review (les mêmes cases rouges et orange que le tableau d'import) et ce qu'il reste à y faire.
    // Point 21 (07/12/2026) : un dossier « inchangé » dont la description, les montants ou un rattachement s'écrivent n'est pas « à jour » : la bande dit ce que « Écrire » en fait (comme la barre de la ligne d'import).
    const imp = node.imp, pend = imp.status === 'same' && imp.writes && imp.writes.length > 0, impStatus = pend ? 'ready' : imp.status, impTone = impOpen(node) ? 'is-b' : (imp.status === 'later' ? 'is-w' : 'is-d');
    const impWhat = imp.status === 'todo' ? `${plural(imp.anomalies, 'point reste', 'points restent')} à trancher avant « Écrire »${imp.causes && imp.causes.length ? ` : ${imp.causes[0]}${imp.causes.length > 1 ? ` (+${imp.causes.length - 1})` : ''}` : ''}`
      : imp.status === 'later' ? 'mis de côté avec ⏱ : ni à régler, ni écrit'
        : pend ? `« Écrire » écrit : ${imp.writes.join(', ')}`
          : imp.status === 'ready' ? (imp.creates ? '« Écrire » crée le projet et ses lignes OPE' : '« Écrire » applique les changements à Grist')
            : imp.status === 'skip' ? 'ce dossier est écarté : l\'import ne l\'écrira pas' : 'Grist est à jour pour ce dossier, rien à écrire';
    const impGrist = imp.gristPending ? ` · ${plural(imp.gristPending, 'ligne de Grist à vérifier', 'lignes de Grist à vérifier')}` : '';
    const embedOn = state.sEmbed === node.key;
    // Acronyme coupé par l'import (08/12/2026) : pas un écart, un seul geste dans le bandeau : rétablir le nom complet (au brouillon, puis la fenêtre « Écrire »).
    const cutIndex = node.fixes.findIndex(item => item.gap === 'coupe'), cutFix = cutIndex >= 0 ? node.fixes[cutIndex] : null;
    const cutHtml = !cutFix ? '' : (cutFix.done ? `<span class="cg-fdone">${esc(cutFix.done)}</span>${writeCta(node, undefined, cutFix)}`
      : cutFix.acts.map((act, i) => `<button type="button" class="cg-act is-main" data-cg-fix="${esc(node.key)}|${cutIndex}|${i}" data-cg-side="${esc(act.side || '')}" title="${esc(`${cutFix.how} ${actTitle(act)}`.trim())}">${esc(act.label)}</button>`).join(''));
    // Un dossier à jour : la pastille suffit (la phrase « rien à écrire » la répéterait).
    const calm = imp.status === 'same' && !pend && !impGrist;
    // Un acronyme coupé n'est pas un écart (≈), mais « Aucun écart ✓ » serait faux à côté de « Rétablir le nom complet » : la bande dit ce qui est vrai.
    const noGap = node.nameCut
      ? `<span class="cg-bstate">${glyph('cut')}Acronyme coupé</span><span class="cg-bsep" aria-hidden="true"></span>`
      : `<span class="cg-bstate">${glyph('ok', 'Identique de chaque côté')}Aucun écart</span><span class="cg-bsep" aria-hidden="true"></span>`;
    // Un dossier sans N° OPE n'est pas dans le tableau d'import (qui ne traite que les lignes avec N° OPE) : ni « Modifier la ligne ici », ni « Ouvrir dans l'import » (deux boutons qui ne mèneraient nulle part).
    // La fiche du projet dans UB Invest (15/12/2026, js/core/ub-link.js) : « Fiche UB Invest ↗ » + « ? » qui explique le favori à poser une fois ; rien quand l'envoi ne porte pas les identifiants.
    const ficheHtml = ubFicheHtml(node);
    const bareBlock = `<div class="cg-imp"><div class="cg-impbar">${rows.length ? '' : noGap}<h4>Dans l'import</h4><span class="cg-pill is-d">${esc(IMP_LABEL.bare)}</span><span class="cg-how">UB Invest liste ce projet sans financement : aucun N° OPE, rien à écrire ; son rattachement à un projet de Grist s'écrit tout de suite.</span>`
      + `<span class="cg-impacts"><button type="button" class="cg-act${embedOn ? '' : ' is-main'}" data-cg-sembed="${esc(node.key)}" aria-pressed="${embedOn}" title="${embedOn ? 'Cache la ligne d\'import' : 'Affiche ici la ligne de ce dossier avec sa liste « Quel projet de Grist ? » : choisir un projet l\'écrit tout de suite'}">${embedOn ? 'Masquer la ligne' : 'Modifier la ligne ici'}</button>${ficheHtml}</span></div>`
      + `${embedOn ? `<div class="cg-embed" data-cg-embed="${esc(node.key)}"><p class="cg-embed-wait" role="status">Lecture du tableau d'import…</p></div>` : ''}</div>`;
    const impBlock = node.bare ? bareBlock : `<div class="cg-imp"><div class="cg-impbar">${rows.length ? '' : noGap}<h4>Dans l'import</h4><span class="cg-pill ${impTone}">${esc(IMP_LABEL[impStatus])}</span>${calm ? '' : `<span class="cg-how">${esc(impWhat + impGrist)}</span>`}`
      + `<span class="cg-impacts">${cutHtml}<button type="button" class="cg-act${embedOn && !cutHtml ? '' : ' is-main'}" data-cg-sembed="${esc(node.key)}" aria-pressed="${embedOn}" title="${embedOn ? 'Cache la ligne d\'import' : 'Affiche ici la ligne de ce dossier, telle qu\'elle est dans le tableau d\'import : cellules modifiables, annuler, Écrire'}">${embedOn ? 'Masquer la ligne' : 'Modifier la ligne ici'}</button>`
      + `<button type="button" class="cg-act cg-impgo" data-cg-simport="${esc(node.key)}" title="Ouvre l'import sur ce dossier seul, avec un bouton pour revenir ici">Ouvrir dans l'import</button>${ficheHtml}</span></div>`
      + `${embedOn ? `<div class="cg-embed" data-cg-embed="${esc(node.key)}"><p class="cg-embed-wait" role="status">Lecture du tableau d'import…</p></div>` : ''}</div>`;
    // Plus de liens « Ouvrir le projet » ni « Ouvrir la ligne OPE » : le projet et chaque N° OPE affichés sont eux-mêmes cliquables (Antoine, 07/12/2026).
    return `<tr class="cg-sd cg-sw" data-cg-sd="${esc(node.key)}"><td colspan="7"><div class="cg-swin">${gaps ? `<section class="cg-sec">${gaps}</section>` : ''}<section class="cg-sec cg-band">${impBlock}</section></div></td></tr>`;
  }
  // OPE partagée (Antoine, 08/12/2026) : chaque côté montre et compare la PART du projet ; le total de l'OPE n'apparaît qu'en gris, dans la fenêtre « Partagée ×N » (jamais sur une ligne de projet ou d'OPE).
  const sharedTitle = ope => `OPE partagée par ${ope.sharedN} projets : ${ope.part !== null ? `part de ce projet ${eur(ope.part)} dans Grist, ` : ''}${eur(ope.att)} dans UB Invest. Clique pour voir les parts.`;
  const sharedKey = (node, ope) => `${node.key}|${ope.key}`;
  const sharedPill = (node, ope) => (ope.sharedN > 1 && ope.state === 'ok'
    ? `<button type="button" class="cg-pill is-d cg-shared" data-cg-shared="${esc(sharedKey(node, ope))}" aria-expanded="false" title="${esc(sharedTitle(ope))}">Partagée ×${ope.sharedN}</button>${sharedPopHtml(node, ope)}` : '');
  // La fenêtre d'une OPE partagée : la part de chaque projet qui la porte (cliquable), puis, en gris, le total de l'OPE des deux côtés. Hauteur bornée : la liste défile, la ligne du tableau ne grandit pas.
  function sharedPopHtml(node, ope) {
    const total = (ope.grist ? ope.grist.att : 0), own = node.project ? node.project.id : 0;
    const holders = ope.holderShares.map(item => `<li class="${Number(item.id) === Number(own) ? 'is-own' : ''}"><span>${projectRef(item)}</span><span class="is-r">${item.share === null ? '—' : esc(plain(item.share))}</span></li>`).join('');
    const ub = [{ name: node.name, att: ope.att }].concat(ope.others).map(part => `<li><span>${esc(part.name)}</span><span class="is-r">${esc(plain(part.att))}</span></li>`).join('');
    return `<div class="cg-shp" data-cg-sp="${esc(sharedKey(node, ope))}" role="dialog" aria-label="OPE partagée ${esc(ope.code)}" hidden>`
      + `<div class="cg-shp-h"><b>${esc(ope.code)} · partagée par ${ope.sharedN} projets</b><button type="button" class="cg-shp-x" data-cg-sp-close aria-label="Fermer">×</button></div>`
      + `<div class="cg-shp-b"><h5>Grist : part de chaque projet (${ope.holderShares.length})</h5><ul>${holders || '<li><span class="cg-none">aucun projet</span></li>'}</ul><h5>UB Invest : part de chaque dossier</h5><ul>${ub}</ul></div>`
      + `<p class="cg-shp-t">Total de l'OPE : ${esc(plain(total))} dans Grist · ${esc(plain(ope.total))} dans UB Invest</p></div>`;
  }
  // Le côté Dashboard d'un N° OPE : la ligne OPE de Grist (montant, bailleur noté, projet qui la porte) ou ce qui manque.
  function sGristCells(node, ope, span) {
    const g = ope.grist;
    let body;
    // Jamais plus de deux projets cités (Antoine, 08/12/2026) : « +N » dit le reste, la ligne OPE (cliquable) les montre tous.
    const refs = g ? g.holderRefs : [];
    const holders = refs.slice(0, 2).map(item => projectRef(item)).join(', ') + (refs.length > 2 ? ` <span class="cg-none" title="${esc(refs.slice(2).map(item => item.label).join(', '))}">+${refs.length - 2}</span>` : '');
    if (ope.state === 'projet-absent' || ope.state === 'sans-numero') body = g ? `<b>${OpeType.iconFor(ope.code)}${opeRef(ope.code, g.ligneId, node.key)}</b><small>déjà dans Grist${holders ? ` · ${holders}` : ', reliée à aucun projet'}</small>` : '<span class="cg-none">—</span>';
    else if (ope.state === 'absente') body = '<span class="cg-miss">absente de Grist</span>';
    else {
      // Jamais la liste des projets qui partagent l'OPE (11 noms = une cellule de 350 px, Antoine 08/12) : « Partagée ×N » est une pastille cliquable qui les montre.
      const bits = [g && g.bailleurs.length ? `bailleur : ${esc(g.bailleurs.join(', '))}` : (g ? 'bailleur non noté' : ''), ope.state === 'ok' ? '' : (ope.state === 'a-relier' ? 'reliée à aucun projet' : `portée par ${holders}`)].filter(Boolean);
      body = `<b>${OpeType.iconFor(ope.code)}${opeRef(ope.code, g.ligneId, node.key)}</b>${bits.length ? `<small>${bits.join(' · ')}</small>` : ''}`;
    }
    const att = g && ope.state !== 'absente' ? esc(plain(ope.part !== null && ope.part !== undefined ? ope.part : g.att)) : '<span class="cg-none">—</span>'; // la part du projet pour une OPE partagée, jamais le total de la ligne
    return `<td rowspan="${span}" class="cg-proj cg-lc is-sub">${body}</td><td rowspan="${span}" class="is-r cg-lc">${att}</td>`
      + `<td rowspan="${span}" class="cg-mid">${glyph(opeGlyph(ope), ope.state === 'ok' && opeGlyph(ope) === 'diff' ? (ope.amountGap ? 'Montant attribué différent de celui d\'UB Invest' : 'Financeur non noté sur la ligne OPE') : (ope.state === 'ok' && ope.sharedN > 1 ? sharedTitle(ope) : (SC().FIN_STATE[ope.state] || '')))}</td>`;
  }
  // Les lignes d'un projet déplié : la bande « ce qui diffère », puis une ligne par financement d'UB Invest (le côté Dashboard en face, sur autant de lignes que le N° OPE en a),
  // puis, pour finir, les N° OPE que Grist porte et que l'export ne cite pas.
  // « Fiche UB Invest ↗ » (la fiche du projet, dans l'onglet nommé « ubinvest ») + « ? » : l'aide qui donne le favori à glisser dans la barre de favoris, à cliquer une fois par onglet UB Invest.
  // La fenêtre est celle de « Partagée ×N » (`.cg-shp`) : une seule ouverte, un clic ailleurs et Échap la ferment. Rien sans les deux identifiants (envoi plus ancien que le script à jour).
  function ubFicheHtml(node) {
    const link = window.CoreUbLink ? window.CoreUbLink.projectLinkHtml(node.ub, 'cg-act cg-ublink') : '';
    if (!link) return '';
    const mark = window.CoreUbLink.bookmarkHtml('cg-ubmark');
    return `<span class="cg-ubwrap">${link}<button type="button" class="cg-act cg-ubhelp" data-cg-ubhelp="${esc(node.key)}" aria-haspopup="dialog" aria-expanded="false" aria-label="Fiche UB Invest : le favori à poser une fois" title="Si la fiche reste bloquée : le favori à poser une fois">?</button>`
      + `<div class="cg-shp cg-ubprep" role="dialog" aria-label="Fiche UB Invest : à préparer une fois" hidden>`
      + `<div class="cg-shp-h"><b>Fiche UB Invest : à préparer une fois</b><button type="button" class="cg-shp-x" data-cg-sp-close aria-label="Fermer">×</button></div>`
      + `<ol class="cg-ubsteps"><li>Glisse ce bouton dans ta barre de favoris : ${mark}</li><li>Dans l'onglet UB Invest, clique ce favori : un message vert l'annonce.</li><li>Reclique « Fiche UB Invest ↗ » ici.</li></ol>`
      + `<p class="cg-shp-t" data-ub-hint hidden>Un clic ici ne fait rien : glisse le bouton dans la barre (Ctrl+Maj+B l'affiche).</p>`
      + `<p class="cg-shp-t">À refaire pour un nouvel onglet UB Invest. Sans cela, UB Invest ouvre une page bloquée : c'est leur site, pas le widget.</p></div></span>`;
  }
  // « ↗ » au bout de la ligne : la page de CE financement dans UB Invest (js/core/ub-link.js). Rien quand l'envoi n'en donne pas l'identifiant. Espace insécable : la flèche ne passe jamais seule à la ligne.
  const fundLink = line => (window.CoreUbLink && line.fundId ? '&nbsp;' + window.CoreUbLink.fundLinkHtml(line.fundId, 'cg-ubfund') : '');
  function sDetailRowsHtml(node) {
    const rows = [];
    node.opes.forEach(ope => {
      if (ope.state === 'sans-numero') return; // aucune OPE : une ligne de tirets ne dirait rien, la bande dessous dit « sans financement, aucun N° OPE »
      const lines = ope.lines.length ? ope.lines : [{ financeur: '', ligne: '', att: 0, statuts: '', state: ope.state, note: '' }];
      lines.forEach((line, index) => {
        const flagged = line.state === 'financeur';
        const right = `<td class="cg-proj cg-rc is-sub">${index === 0 ? `<b>${opeRef(ope.code, ope.grist && ope.grist.ligneId, node.key)}</b>` : ''}</td><td class="cg-rc is-sub${flagged ? ' is-flag' : ''}" title="${esc(line.note || '')}">${esc([line.financeur, line.ligne].filter(Boolean).join(' · ') || '—')}${fundLink(line)}${line.statuts && line.statuts !== 'Accepté' ? ` <small class="cg-lstat">${esc(line.statuts)}</small>` : ''}${flagged ? '<small class="cg-miss">non noté sur la ligne OPE</small>' : ''}</td><td class="is-r cg-rc is-sub">${line.att ? esc(plain(line.att)) : ''}</td>`;
        rows.push(`<tr class="cg-sd" data-cg-sd="${esc(node.key)}">${index === 0 ? sGristCells(node, ope, lines.length) : ''}${right}<td class="cg-spc">${index === 0 ? sharedPill(node, ope) : ''}</td></tr>`);
      });
    });
    node.extraOpes.forEach(item => rows.push(`<tr class="cg-sd is-extra" data-cg-sd="${esc(node.key)}"><td class="cg-proj cg-lc is-sub"><b>${OpeType.iconFor(item.code)}${opeRef(item.code, item.ligneId, node.key)}</b><small>${item.bailleurs.length ? `bailleur : ${esc(item.bailleurs.join(', '))} · ` : ''}${projectRef({ id: item.projectId, label: item.project })}</small></td><td class="is-r cg-lc">${esc(plain(item.att))}</td><td class="cg-mid">${glyph('extra', 'Seulement dans Grist')}</td><td colspan="3" class="cg-rc is-sub"><span class="cg-miss is-soft">absente d\'UB Invest</span></td><td></td></tr>`));
    rows.push(sWhyRowHtml(node)); // Antoine, 07/12/2026 : les OPE juste sous le projet, puis UN bandeau d'une ligne (écart + import + boutons)
    return rows.join('');
  }
  // Programmes repliés par défaut (Antoine, 07/12/2026 : « les programmes repliés par défaut, et dé/re pliables à la demande »). Un programme est ouvert quand la personne l'a ouvert (`sPgOpen`) ;
  // pendant un filtre ou une recherche, les programmes qui ont des résultats s'ouvrent d'eux-mêmes (sinon on ne verrait pas ce qu'on cherche), sauf ceux qu'elle a refermés (`sPgShut`).
  const sFiltering = () => state.sFilter.size > 0 || !!String(state.sSearch || '').trim();
  const pgOpen = name => state.sPgOpen.has(name) || (sFiltering() && !state.sPgShut.has(name));
  function setPgOpen(name, open) {
    if (open) { state.sPgOpen.add(name); state.sPgShut.delete(name); } else { state.sPgOpen.delete(name); if (sFiltering()) state.sPgShut.add(name); }
  }
  function toggleProgramme(row) {
    const name = row.getAttribute('data-cg-spg');
    setPgOpen(name, !pgOpen(name));
    renderStructureTable();
    const again = Array.from($('cg-stbl').querySelectorAll('tr.cg-prog')).find(item => item.getAttribute('data-cg-spg') === name);
    if (again && again.focus) again.focus();
  }
  // « Tout déplier » / « Tout replier » : les programmes affichés (ceux du filtre en cours).
  function toggleAllProgrammes() {
    const model = structureModel();
    if (!model || !model.ready) return;
    const names = SC().filterTree(model, state.sFilter, state.sSearch).map(group => group.name), open = !names.every(pgOpen);
    names.forEach(name => setPgOpen(name, open));
    renderStructureTable();
  }
  // Ce que fait un bouton de correctif, dit vrai : écrit tout de suite (renommer, garder) ou posé au brouillon.
  const actTitle = act => act.local === 'attach' ? 'Ouvre ici la ligne d\'import de ce dossier, sa liste « Quel projet de Grist ? » déjà ouverte : le projet choisi s\'écrit tout de suite (lot annulable dans l\'import).' : `${act.full && CoreLabels.clip(act.full) !== CoreLabels.text(act.full) ? `${CoreLabels.text(act.full)}. ` : ''}${act.immediate ? 'Écrit tout de suite dans Grist, seul : lot annulable dans l\'import.' : 'Retient ce choix : rien n\'est écrit dans Grist avant « Écrire » (Ctrl+Z l\'annule dans l\'import).'}`;
  function dupCountOf(group) {
    const n = group.projects.filter(node => dupFirst(dupIdsOfNode(node))).length;
    return n ? ` <span class="dup-count" title="Projets de ce programme présents deux fois dans Grist : la pastille « Doublon » du projet ouvre la fusion">${plural(n, 'doublon', 'doublons')}</span>` : '';
  }
  function sTableHtml(model, tree) {
    const head = '<colgroup><col style="width:23%"><col style="width:7.5%"><col style="width:3%"><col style="width:21%"><col style="width:21%"><col style="width:7%"><col style="width:17.5%"></colgroup>'
      + '<thead><tr><th class="is-g is-cmp" colspan="2">Grist</th><th class="cg-mid"></th><th class="is-g is-one" colspan="3">UB Invest</th><th></th></tr>'
      + '<tr><th title="Acronyme du projet dans Grist (à défaut d\'acronyme, son titre complet)">Acronyme · N° OPE</th><th class="is-r">Attribué</th><th class="cg-mid"></th><th title="Titre complet du projet, tel qu\'UB Invest l\'écrit">Titre complet · N° OPE</th><th>Financeur · ligne budgétaire</th><th class="is-r">Attribué</th><th>Écarts</th></tr></thead>';
    const body = tree.map((group, groupIndex) => {
      // Le « ≠ » du programme dit toujours pourquoi, avec les mêmes mots que la ligne du projet et la bande du détail (`programmeGapView`) : écriture différente (avec son bouton « Renommer en … »),
      // nom inconnu de Grist, ou l'écart d'un projet (autre programme).
      const nodeOf = kind => group.projects.find(node => node.programmeGap && node.programmeGap.kind === kind);
      const elsewhere = group.projects.filter(node => node.programmeGap && node.programmeGap.kind === 'different');
      const pillOf = (view, title) => ` <span class="cg-pill is-w" title="${esc(title || view.title)}">${esc(view.pill)}</span>`;
      const unknownNode = group.name && !group.known ? nodeOf('inconnu') : null, spellingNode = group.spelling ? nodeOf('ecriture') : null;
      const gap = (unknownNode ? pillOf(SC().programmeGapView(unknownNode)) : '')
        + (elsewhere.length ? pillOf(SC().programmeGapView(elsewhere[0]), elsewhere.map(node => `${node.name} : ${SC().programmeGapView(node).title}`).join(' · ')) : '')
        + (spellingNode ? pillOf(SC().programmeGapView(spellingNode)) : '');
      const gristName = group.gristProgrammes.length ? esc(group.gristProgrammes.join(', ')) : '<span class="cg-none">—</span>';
      const same = !!group.name && !group.mismatch && group.gristProgrammes.length >= 1;
      const ownKind = !group.name ? 'mute' : (group.mismatch ? 'diff' : (same ? 'ok' : 'mute'));
      const ownHint = !group.name ? 'Pas de programme dans UB Invest' : (group.spelling ? `Écrit « ${group.spelling.g} » dans Grist, « ${group.spelling.e} » dans UB Invest` : (group.mismatch ? 'Écart de programme : le détail des projets dit lequel' : (same ? 'Même programme de chaque côté' : '')));
      // Un parent n'est jamais plus rassurant que son pire enfant (Antoine, 08/12/2026 : « on a perdu le triangle à l'échelle d'un programme pour dire qu'il y a des soucis en dessous ») : le ✓ d'un programme
      // dont un projet a un écart devient l'indicateur orange, avec le nombre de projets concernés au survol ; un clic sur la ligne déplie les projets.
      const { kind: glyphKind, hint: glyphHint } = programmeGlyph(group, ownKind, ownHint);
      const pf = group.programmeFix;
      const fixCell = !pf ? '' : (pf.done ? `<span class="cg-fdone cg-pfd" title="${esc(pf.done)}">✓ Posé</span>${writeCta(findNode(structureModel(), pf.key), pf.key)}`
        : pf.acts.map((act, i) => `<button type="button" class="cg-act" data-cg-fix="${esc(pf.key)}|${pf.index}|${i}" data-cg-side="${esc(act.side || '')}" title="${esc(actTitle(act))}">${esc(act.label)}</button>`).join(''));
      const open = pgOpen(group.name), label = `${group.name || 'Sans programme'} : ${open ? 'replier' : 'déplier'} les ${plural(group.projects.length, 'projet', 'projets')}`;
      // Une seule ligne, jamais plus haute : le nom, ses pastilles et ses comptes se raccourcissent (points de suspension, le titre dit tout) AVANT que le bouton ne soit coupé.
      return (groupIndex ? '<tbody class="cg-air" aria-hidden="true"><tr><td colspan="7"></td></tr></tbody>' : '') + `<tbody class="cg-pg"><tr class="cg-prog" data-cg-spg="${esc(group.name)}" tabindex="0" aria-expanded="${open}" title="${esc(label)}"><td colspan="2" class="cg-lc"><span class="cg-chev" aria-hidden="true">›</span><b>${gristName}</b></td><td class="cg-mid">${glyph(glyphKind, glyphHint)}</td>`
        + `<td colspan="4" class="cg-rc cg-pgc"><div class="cg-pgl"><span class="cg-pgn"><b>${group.name ? esc(group.name) : 'Sans programme'}</b>${gap}<span class="cg-none"> · ${plural(group.projects.length, 'projet', 'projets')}${hiddenOf(model, group.name) ? ` · <button type="button" class="cg-hidn" data-cg-hidgo title="Des dossiers de ce programme sont dans UB Invest mais non affichés : la liste et la raison sont en bas de page">${plural(hiddenOf(model, group.name), 'non affiché', 'non affichés')}</button>` : ''}${group.counts.gaps ? ` · ${plural(group.counts.gaps, 'écart', 'écarts')}` : ''}</span>${dupCountOf(group)}${group.counts.todo ? ` <span class="cg-pill is-b" title="${esc(`${plural(group.counts.todo, 'projet', 'projets')} de ce programme que la review de l'import garde en « À régler »`)}">${group.counts.todo} à régler</span>` : ''}</span>${fixCell ? `<span class="cg-pf">${fixCell}</span>` : ''}</div></td></tr></tbody>`
        + (open ? group.projects.map(node => `<tbody class="cg-st" data-cg-sgrp="${esc(node.key)}">${sRowHtml(node)}${state.sOpen.has(node.key) ? sDetailRowsHtml(node) : ''}</tbody>`).join('') : '');
    }).join('');
    return `<table class="cg-split">${head}${body}</table>${tree.length ? '' : '<div class="cg-empty">Aucun projet pour ce filtre.</div>'}`;
  }
  // Les dossiers de l'export que la vue ne montre pas, chacun avec sa raison et un bouton qui règle (Antoine, 08/12/2026 : « dans UB Invest j'ai 4 projets, la vue en montre 3, sans aucun message »).
  const HID_WHY = { lot: 'Envoi mis de côté', retire: 'Retiré de la file d\'attente de l\'import', 'meme-nom': 'Même nom qu\'un dossier d\'un autre programme', inconnu: 'Raison inconnue' };
  function sHiddenHtml(model) {
    const list = model.excluded || [];
    if (!list.length) return '';
    const rows = list.map(item => `<tr><td>${esc(item.programme || '—')}</td><td><b>${esc(item.name)}</b></td><td>${esc(item.detail ? item.detail.charAt(0).toUpperCase() + item.detail.slice(1) : HID_WHY[item.why])}</td>`
      + `<td class="is-r">${item.why === 'meme-nom' ? `<button type="button" class="cg-act is-main" data-cg-simport="${esc(item.key)}">Ouvrir dans l'import</button>` : '<button type="button" class="cg-act is-main" data-cg-hidimp>Ouvrir l\'import</button>'}</td></tr>`).join('');
    return `<section aria-labelledby="cg-h-hid"><h3 class="cg-h" id="cg-h-hid">Dans UB Invest, non affichés<span>(${plural(list.length, 'dossier', 'dossiers')} : le total d'UB Invest est ${model.counts.projects.exportTotal})</span></h3>`
      + `<div class="cg-tbl"><table class="cg-extra"><thead><tr><th>Programme</th><th>Nom dans UB Invest</th><th>Pourquoi</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  const normName = value => String(value == null ? '' : value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const hiddenOf = (model, programme) => (model.excluded || []).filter(item => normName(item.programme) === normName(programme)).length;
  function sExtraHtml(model) {
    if (!model.extraProjects.length && !model.extraProgrammes.length) return '';
    const projects = model.extraProjects.length
      ? `<div class="cg-tbl"><table class="cg-extra"><thead><tr><th>Programme</th><th title="Acronyme du projet (à défaut d'acronyme, son titre complet)">Acronyme (Grist)</th><th>N° OPE</th><th class="is-r">Attribué</th><th>Dans l'import</th><th></th></tr></thead><tbody>${model.extraProjects.map(item => `<tr><td>${esc(item.programme || '—')}</td><td><b>${projectRef(item)}</b>${item.type ? ` <span class="cg-none">${esc(item.type)}</span>` : ''}</td><td>${item.lines.map(line => opeRef(line.code, line.ligneId)).join(', ')}${item.sharedLines.length ? ` <span class="cg-pill is-d" title="${esc(item.sharedLines.map(line => `${line.code} : portée par ${line.n} projets de Grist`).join(' · '))}. Le montant affiché est la part de ce projet, jamais le total de l'OPE.">Partagée ×${Math.max.apply(null, item.sharedLines.map(line => line.n))}</span>` : ''}</td><td class="is-r">${item.att === null ? '<span class="cg-none" title="Part de ce projet non saisie par ligne OPE : voir sa fiche">—</span>' : esc(plain(item.att))}</td><td>${(DUP() ? DUP().flagHtml(item.id, 'cg-pill is-w') : '') + pcFlag([item.id]) + (item.gristPending ? `<span class="cg-pill is-b" title="Section « Dans Grist, à vérifier » de l'import : UB Invest donne ces OPE à d'autres projets">${plural(item.gristPending, 'ligne à vérifier', 'lignes à vérifier')}</span>` : '') || '<span class="cg-none">—</span>'}</td><td>${DUP() && DUP().groupOfProject(item.id) ? `${DUP().mergeButtonHtml(item.id, 'cg-act')} ${DUP().dismissButtonHtml(item.id, 'cg-link')}` : ''}${PCUI() && pcFirst([item.id]) ? PCUI().actionsHtml(item.id, 'cg-act') : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
    const programmes = model.extraProgrammes.length ? `<p class="cg-note">Programmes de Grist sans projet dans UB Invest : ${model.extraProgrammes.map(item => `<b>${esc(item.label)}</b> (${plural(item.projects, 'projet', 'projets')})`).join(', ')}.</p>` : '';
    return `<section aria-labelledby="cg-h-extra"><h3 class="cg-h" id="cg-h-extra">Seulement dans Grist<span>(des projets avec une ligne OPE mais sans dossier dans UB Invest, des programmes sans projet dans UB Invest)</span></h3>${projects}${programmes}</section>`;
  }
  // La ligne d'import prêtée au détail d'un dossier (#ih-root, déplacé par ImportHistoriquePage.embedRow) vit DANS le tableau : on la rend à sa vue avant de redessiner le tableau, puis on la remet.
  const IH = () => global.ImportHistoriquePage;
  let mountToken = 0;
  function parkImport() { mountToken += 1; const page = IH(); if (page && page.releaseEmbed) page.releaseEmbed(); } // une ligne encore en cours de lecture n'est plus attendue
  function mountImport() {
    const key = state.sEmbed, page = IH(), root = $('cg-root');
    if (!key || state.view !== 'structure' || !page || !page.embedRow || !root) return Promise.resolve(false);
    const slot = Array.from(root.querySelectorAll('[data-cg-embed]')).find(el => el.getAttribute('data-cg-embed') === key);
    if (!slot) return Promise.resolve(false);
    const token = mountToken += 1, wait = slot.querySelector('.cg-embed-wait'), node = findNode(structureModel(), key);
    const fail = text => { if (wait && wait.isConnected) wait.textContent = text; };
    const edit = state.sAttach === key ? 'status' : ''; state.sAttach = null; // la liste « Quel projet de Grist ? » s'ouvre une seule fois, à la demande
    return page.embedRow(slot, key, { label: node ? node.name : key, edit, onChange: refreshAfterImport, stillWanted: () => token === mountToken && slot.isConnected }).then(ok => {
      if (token !== mountToken) return false;
      if (ok) { if (wait) wait.remove(); } else fail('Ce dossier n\'est pas (ou plus) dans le tableau de l\'import.');
      return !!ok;
    }).catch(err => { console.warn('Structure UB Invest : ligne d\'import non affichée :', err); fail('Le tableau d\'import n\'a pas pu s\'afficher ici : ouvre le dossier dans l\'import.'); return false; });
  }
  // Un choix ou une écriture dans la ligne d'import : la comparaison est recalculée (cartes, tableau, bande), la ligne d'import revient à sa place.
  function refreshAfterImport() {
    if (awaitingTables || state.view !== 'structure' || !$('cg-stbl')) return; // une relecture de Grist est en cours : on redessine à son arrivée
    const model = structureModel();
    if (!model || !model.ready || model === state.sLast) return;
    const top = $('cg-top');
    if (top) top.outerHTML = topHtml(); // le nombre du bouton « Anomalies » (et son panneau ouvert) suit la comparaison recalculée
    const rgBar = $('cg-rgbar'); if (rgBar) rgBar.outerHTML = rangsBarHtml(); // le bandeau des OPE mal rangées aussi
    const cutBar = $('cg-cutbar'); if (cutBar) cutBar.outerHTML = cutBarHtml(model); // le bandeau des noms coupés suit lui aussi (il disparaît quand plus rien n'est coupé)
    const owBar = $('cg-owbar'); if (owBar) owBar.outerHTML = overwrittenBarHtml(model); // et celui des acronymes écrasés
    renderStructureTable();
  }
  function toggleEmbed(key) {
    state.sEmbed = state.sEmbed === key ? null : key;
    renderStructureTable();
  }
  function renderStructureTable() { parkImport(); drawStructureTable(); mountImport(); }
  function drawStructureTable() {
    const model = structureModel(), host = $('cg-stbl');
    if (!model || !model.ready || !host) return;
    state.sLast = model;
    if (!sFiltering()) state.sPgShut.clear(); // les programmes refermés pendant un filtre ne le restent que le temps du filtre
    const tree = SC().filterTree(model, state.sFilter, state.sSearch);
    host.innerHTML = sTableHtml(model, tree);
    const picked = SC().FILTERS.filter(def => state.sFilter.has(def.key));
    const shown = tree.reduce((sum, group) => sum + group.projects.length, 0);
    const sum = $('cg-ssum'), reset = $('cg-sreset');
    // La légende du tableau : ce qui est affiché, puis les anomalies choisies en puces bleues que l'on retire d'un clic (le composant de la vue Montants), et la recherche en cours.
    const hidden = model.counts.projects.excluded ? ` <button type="button" class="cg-hidtag" data-cg-hidgo title="Des dossiers d'UB Invest ne sont pas affichés : la liste et la raison sont en bas de page">${plural(model.counts.projects.excluded, 'non affiché', 'non affichés')}</button>` : '';
    if (sum) sum.innerHTML = `${esc(plural(shown, 'projet', 'projets'))} sur ${model.counts.projects.exportTotal}${hidden}${AnomaliesPanel.tagsHtml(structureGroups(model), state.sFilter)}${state.sSearch ? ` <span class="cg-none">· recherche « ${esc(state.sSearch)} »</span>` : ''}`;
    if (reset) reset.hidden = !picked.length && !state.sSearch;
    const all = $('cg-spall');
    if (all) { const every = tree.length > 0 && tree.every(group => pgOpen(group.name)); all.textContent = every ? 'Tout replier' : 'Tout déplier'; all.hidden = !tree.length; }
  }
  function structureHtml() {
    const model = structureModel();
    if (!model) return '<p class="cg-state">Comparaison indisponible.</p>';
    if (!model.ready) return '<div class="cg-state"><p>Aucun fichier d\'UB Invest dans Grist pour l\'instant : rien à comparer.</p><button type="button" class="cg-act is-main" data-cg-hidimp>Ouvrir l\'import UB Invest</button></div>';
    const lot = model.lot ? ` · dernier envoi : ${esc(model.lot.slice(0, 10).split('-').reverse().join('/'))}` : '';
    return `${rangsBarHtml()}${cutBarHtml(model)}${overwrittenBarHtml(model)}${noticeHtml()}<section aria-labelledby="cg-h-st"><div class="cg-tbhead"><h3 class="cg-h" id="cg-h-st">Programme &gt; Projet &gt; Financements<span>(Grist comparé à UB Invest${lot})</span></h3><span class="cg-sum" id="cg-ssum"></span><button type="button" class="cg-reset" id="cg-sreset" data-cg-sreset hidden>Tout afficher</button><button type="button" class="cg-reset" id="cg-spall" data-cg-spall>Tout déplier</button></div><div class="cg-tbl" id="cg-stbl"></div></section>`
      + sHiddenHtml(model)
      + sExtraHtml(model)
      + '<div class="cg-foot"><p><b>Lecture :</b> une ligne par dossier d\'UB Invest, comparée au projet de Grist. Lecture seule : rien n\'est écrit dans Grist avant « Écrire ».</p></div>';
  }
  // Le dossier dans l'import (Antoine, 07/12/2026 : « afficher sa ligne dans l'UI du tableau d'import, que je puisse faire les modifs puis tout traiter ») : le vrai tableau d'import, filtré sur ce dossier, avec « ← Contrôle de gestion »
  // pour revenir ici (la comparaison est alors recalculée avec ce qui a été fait). À défaut, l'ancien geste : l'import entier, la ligne repérée.
  function openInImport(key) {
    const page = global.ImportHistoriquePage, node = findNode(structureModel(), key);
    if (page && page.openOnDossier) { page.openOnDossier([key], { label: node ? node.name : key, back: () => open(), backLabel: 'Contrôle de gestion' }); return; }
    if (global.DashboardPage && global.DashboardPage.openImportOn) global.DashboardPage.openImportOn([key]);
  }
  // Un bouton de correctif : pose le choix au brouillon de l'import (même brouillon, même Ctrl+Z que dans le tableau), puis recalcule la comparaison. Rien n'est écrit dans Grist.
  async function applyFix(button) {
    const [key, fixIndex, actIndex] = button.getAttribute('data-cg-fix').split('|'), node = findNode(structureModel(), key);
    const fix = node && node.fixes[Number(fixIndex)], act = fix && fix.acts[Number(actIndex)];
    const page = global.ImportHistoriquePage;
    if (!act || !page || !page.applyChoices || !SC()) return;
    // Les gestes qui n'écrivent rien : ouvrir la fiche budget du projet, la ligne OPE, ou la fenêtre « Écrire » (un bouton qui ouvre ce qu'il faut pour régler, jamais une consigne).
    if (act.local) { await applyLocal(act, node); return; }
    global.CoreUtils.greyOut(button, 'Écriture en cours');
    // « Renommer » s'applique tout de suite dans Grist (lot annulable) ; les autres choix se posent au brouillon de l'import, « Écrire » les applique.
    if (act.immediate && typeof page.renameProgrammeNow === 'function' && typeof page.keepProgrammeNow === 'function' && typeof page.createProgrammeNow === 'function' && typeof page.createProjectNow === 'function' && typeof page.setProjectFieldsNow === 'function' && typeof page.removeBailleurNow === 'function' && typeof page.removeOpeNow === 'function' && typeof page.linkProjectNow === 'function' && typeof page.unlinkProjectNow === 'function' && typeof page.linkAndKeepNow === 'function' && typeof page.linkAndTakeNow === 'function' && typeof page.takeAmountNow === 'function') { await applyNow(button, act, node, page); return; }
    let placed = false;
    try { placed = await page.applyChoices(`${act.label} (${node.name}, depuis le contrôle de gestion)`, stores => SC().applyAct(act, stores)); }
    catch (err) { console.warn('Structure UB Invest : correctif non posé :', err); }
    if (!placed) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Non posé : à faire dans l\'import'; button.title = 'Le choix n\'a pas pu se poser au brouillon : ouvre le dossier dans l\'import.'; return; }
    state.structure = null;
    // Un dossier sans N° OPE n'est jamais écrit par « Écrire » : un choix qui garde la valeur de Grist ne demande aucune écriture, il règle l'écart et le dit (jamais la ligne d'import, qui n'existe pas pour lui).
    if (node.bare) { setNotice(`✓ ${act.label} : l'écart est réglé, rien à écrire dans Grist.`); renderStructureTable(); return; }
    // Un dossier qui reste « À régler » ne sera pas écrit : pas de fenêtre « Écrire » qui écrirait autre chose en silence ; sa ligne d'import s'ouvre, avec ce qui reste à trancher.
    const fresh = findNode(structureModel(), node.key);
    if (fresh && lostColumn(fresh, fix)) { renderStructureTable(); return; } // ce choix vise une colonne non écrivable : le correctif le dit (raison + « Annuler ce choix »), la fenêtre « Écrire » n'écrirait pas ce choix
    if (fresh && !writableNode(fresh)) { await showEmbed(fresh); return; }
    // Le choix est au brouillon : la fenêtre « Écrire » s'ouvre tout de suite (Antoine, 07/12/2026 : « propose-le moi directement, je relis et pouf ça part »). « Retour » le laisse au brouillon,
    // et le correctif porte « Écrire maintenant ».
    await askWrite(node, true);
  }
  // Ouvre la fenêtre « Écrire dans Grist » de l'import pour ce dossier. Elle vit dans la ligne d'import du dossier : programme et dossier dépliés, ligne d'import affichée, puis la fenêtre. Si l'écran filtré
  // cache le dossier, la fenêtre s'ouvre dans l'import lui-même (même fenêtre, même brouillon).
  // Affiche la ligne d'import de ce dossier sous lui (programme et dossier dépliés) : c'est là qu'on tranche ce qui reste « À régler ».
  async function showEmbed(node) {
    setPgOpen(node.programme || '', true); state.sOpen.add(node.key); state.sEmbed = node.key;
    parkImport(); renderPage();
    return mountImport();
  }
  // « Rattacher à un projet de Grist… » : la ligne d'import du dossier s'ouvre sous lui, sa liste « Quel projet de Grist ? » déjà ouverte (Antoine, 10/12/2026 : « juste afficher la ligne d'import, l'UI de l'onglet Import, via un bouton dans Structure »).
  async function attachDossier(node) {
    state.sAttach = node.key;
    return showEmbed(node);
  }
  async function askWrite(node, redraw) {
    const page = IH();
    if (!page || !page.openWriteConfirm || !node) return { ok: false, reason: 'L\'import n\'est pas disponible ici.' };
    const current = findNode(structureModel(), node.key) || node;
    if (!writableNode(current)) { await showEmbed(current); return { ok: false, reason: blockedWhy(current) }; }
    const hostOf = () => Array.from(($('cg-root') || document).querySelectorAll('[data-cg-embed]')).find(el => el.getAttribute('data-cg-embed') === node.key);
    let shown = !redraw && state.sEmbed === node.key && !!hostOf() && !!hostOf().querySelector('#ih-root');
    if (!shown) {
      setPgOpen(node.programme || '', true); state.sOpen.add(node.key); state.sEmbed = node.key;
      parkImport(); renderPage();
      shown = await mountImport();
    }
    if (!shown) { await page.openOnDossier([node.key], { label: node.name, back: () => open(), backLabel: 'Contrôle de gestion' }); }
    return page.openWriteConfirm({ scope: [node.key] }); // « Écrire maintenant » d'un dossier n'écrit que ce dossier (jamais les choix posés plus tôt sur d'autres)
  }
  // Le geste du bouton orange d'un correctif qui ne s'écrit pas (voir BLOCKED) : il règle ce qui bloque, puis, si le dossier est enfin écrivable, ouvre la fenêtre « Écrire » ; sinon la ligne d'import
  // du dossier s'ouvre sur ce qui reste. Rien n'est écrit dans Grist ici : ce ne sont que des choix du brouillon (annulables, Ctrl+Z).
  async function resolveBlocked(button) {
    const key = button.getAttribute('data-cg-blocked'), kind = button.getAttribute('data-cg-bkind') || 'todo', node = findNode(structureModel(), key), page = IH(), IHL = global.ImportHistoriqueLogic;
    if (!node) return;
    if (kind === 'bare') {
      const row = node.project ? table('Projets').find(item => item.id === node.project.id) : null;
      if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'general' }); else await showEmbed(node);
      return;
    }
    if (kind === 'todo' || !page || !page.applyChoices || !IHL) { await showEmbed(node); return; }
    global.CoreUtils.greyOut(button, 'Écriture en cours');
    let placed = false;
    try {
      if (kind === 'later') placed = await page.applyChoices(`Reprendre le dossier (${node.name}, depuis le contrôle de gestion)`, stores => { stores.edits.delete(IHL.laterKey(key)); return true; });
      else if (kind === 'skip') placed = await page.applyChoices(`Remettre le dossier dans l'import (${node.name}, depuis le contrôle de gestion)`, stores => { stores.decisions.set(key, Object.assign({}, stores.decisions.get(key) || {}, { mode: 'auto' })); return true; });
      else if (kind === 'same' && button.getAttribute('data-cg-bedit')) { const editId = button.getAttribute('data-cg-bedit'); placed = await page.applyChoices(`Annuler le choix posé (${node.name}, depuis le contrôle de gestion)`, stores => { stores.edits.delete(editId); return true; }); }
      else if (kind === 'same') placed = !!(page.stepHistory && page.stepHistory('undo'));
    } catch (err) { console.warn('Structure UB Invest : le bouton du correctif bloqué n\'a pas pu agir :', err); }
    state.structure = null;
    if (!placed) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Non appliqué : ouvre le dossier'; button.title = 'Le choix n\'a pas pu changer : ouvre le dossier dans l\'import.'; await showEmbed(node); return; }
    const fresh = findNode(structureModel(), key);
    if (!fresh) { renderStructureTable(); return; }
    if (kind !== 'same' && writableNode(fresh)) { await askWrite(fresh, true); return; }
    if (kind !== 'same') { await showEmbed(fresh); return; }
    renderStructureTable();
  }
  async function writeNow(button) {
    const key = button.getAttribute('data-cg-write'), node = findNode(structureModel(), key);
    global.CoreUtils.greyOut(button, 'Écriture en cours');
    const outcome = await askWrite(node);
    const again = Array.from($('cg-root') ? $('cg-root').querySelectorAll('[data-cg-write]') : []).find(el => el.getAttribute('data-cg-write') === key);
    if (!again) return;
    global.CoreUtils.greyOut(again, '');
    if (!outcome.ok) { again.textContent = 'À régler d\'abord'; again.title = outcome.reason; }
  }
  async function applyLocal(act, node) {
    if (act.local === 'budget') { const row = table('Projets').find(item => item.id === act.projectId); if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'budget' }); return; }
    if (act.local === 'ope') { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(act.ligneId), () => refresh()); return; }
    if (act.local === 'write') { await askWrite(findNode(structureModel(), node.key) || node, true); return; }
    if (act.local === 'project') { const row = table('Projets').find(item => item.id === act.projectId); if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'general' }); return; }
    if (act.local === 'import') { openInImport(node.key); return; }
    if (act.local === 'attach') { await attachDossier(node); return; }
    if (act.local === 'create') { if (global.ProjectModal && ProjectModal.open) ProjectModal.open(null, { prefill: act.prefill }); }
  }
  // Pose le renommage au brouillon (sauf s'il y est déjà), l'écrit seul, puis laisse l'application relire Grist : la comparaison se redessine d'elle-même à ce moment (`tables-refreshed`).
  let awaitingTables = null;
  // Le retour d'un geste immédiat reste lisible APRÈS le redessin (la ligne corrigée disparaît de la liste dès que l'écart est réglé) : une ligne de bilan au-dessus du tableau, avec « Fermer ».
  // Les noms que l'import avait coupés à 40 caractères : UNE ligne orange au-dessus du tableau (elle n'existe que s'il y en a) et UN bouton qui les rétablit tous d'un coup, en un lot annulable.
  const cutBarHtml = model => {
    const list = model && model.ready && model.cutNames ? model.cutNames : [];
    if (!list.length) return '<div id="cg-cutbar" hidden></div>';
    const names = list.slice(0, 2).map(item => `« ${esc(item.label)} »`).join(', ');
    return `<div class="cg-notice is-warn" id="cg-cutbar" role="status"><span><b>${esc(plural(list.length, 'acronyme coupé', 'acronymes coupés'))}</b> à 40 caractères par l'import (${names}${list.length > 2 ? ` +${list.length - 2}` : ''}) : le titre complet est intact.</span><button type="button" class="cg-act is-warn" data-cg-cutall title="Remet l'acronyme entier de ${list.length} projet${list.length > 1 ? 's' : ''}, en un seul lot annulable dans l'import (celui d'UB Invest quand le dossier est retrouvé, sinon le titre complet de Grist)">Rétablir les acronymes entiers (${list.length})</button></div>`;
  };
  // Les acronymes ÉCRASÉS (10/12/2026, SPARK : trois projets de Grist appelés « Advancing Ebselen ») : le nom d'un dossier d'UB Invest avait été écrit sur un autre projet. Le journal de l'import a gardé l'acronyme d'avant :
  // UNE ligne orange au-dessus du tableau (elle n'existe que si le journal le prouve) et UN bouton qui remet les acronymes d'avant, en un lot annulable.
  const overwrittenBarHtml = model => {
    const list = model && model.ready && model.overwritten ? model.overwritten : [];
    if (!list.length) return '<div id="cg-owbar" hidden></div>';
    const names = list.slice(0, 2).map(item => `« ${esc(item.from)} » redevient « ${esc(item.to)} »`).join(' ; ');
    return `<div class="cg-notice is-warn" id="cg-owbar" role="status"><span><b>${esc(plural(list.length, 'acronyme écrasé', 'acronymes écrasés'))}</b> par une écriture passée (${names}${list.length > 2 ? ` +${list.length - 2}` : ''}).</span><button type="button" class="cg-act is-warn" data-cg-owall title="Remet l'acronyme d'avant de ${list.length} projet${list.length > 1 ? 's' : ''}, tel que le journal de l'import l'a gardé, en un seul lot annulable dans l'import">Rétablir les acronymes d'avant (${list.length})</button></div>`;
  };
  // Les OPE mal rangées d'un projet (Antoine, 10/12/2026, « 24h de l'innovation mars 2027 » : budget saisi en OPE 1, ligne OPE-2026-0673 rangée en OPE 2 ; Structure voit l'OPE, Montants dit « sans OPE ») :
  // « un projet qui a une OPE 2 sans OPE 1, c'est un bug qui aurait dû être identifié ». Le contrôle de l'import (ImportRangs : doublon, trou, « N° à venir ») tourne ici aussi, sur les mêmes tables, et ses
  // projets sont remis en ordre d'un clic (même plan que « Tout ranger » de l'import : un lot annulable, la ligne monte, le budget saisi reste où il est). Un projet dont les deux rangs ont saisi
  // des valeurs différentes n'est jamais fusionné au hasard : il est dit avec sa raison, et sa fiche s'ouvre (le widget ne peut pas deviner lequel garder).
  // Mémorisé par les tables lues (même objet = même résultat) ; seuls les projets que la page montre (financeur du sous-header) sont comptés.
  function rangsModel() {
    const R = global.ImportRangs, IHL = global.ImportHistoriqueLogic, P = global.DashboardPage;
    if (!R || !IHL || !P) return null;
    const aux = P.state.importAux || {}, projets = table('Projets'), lignes = table('Lignes_OPE'), programmes = table('Programmes'), journal = aux.journal || null;
    const sig = [projets, lignes, programmes, journal, state.model];
    if (state.rangs && state.rangs.sig.every((item, index) => item === sig[index])) return state.rangs.model;
    let model = null;
    try {
      const grist = global.CoreGrist;
      const ctx = IHL.buildContext({
        projets, lignes, programmes, structures: aux.structures || [],
        isFormula: (tableId, col) => !!grist && grist.isFormulaColumn(tableId, col),
        hasColumn: (tableId, col) => { const known = grist && grist.knownColumns ? grist.knownColumns(tableId) : null; return !known || known.has(col); }
      });
      const m = state.model, shown = m && m.available ? new Set(m.units.flatMap(unit => unit.projects.map(project => Number(project.id)))) : null;
      const byId = new Map(projets.map(row => [Number(row.id), row]));
      const items = R.analyse(ctx, { created: R.createdBy(journal) }).projects.filter(item => !shown || shown.has(Number(item.id)))
        .map(item => ({ id: Number(item.id), name: global.CoreUtils.projectName(byId.get(Number(item.id))) || item.label, kinds: item.kinds, notes: item.notes, blocked: item.blocked || '', fixable: Object.keys(item.fields).length > 0 }));
      model = { items, fixable: items.filter(item => item.fixable), blocked: items.filter(item => item.blocked && !item.fixable) };
    } catch (err) { console.warn('Contrôle de gestion : contrôle des rangs OPE impossible :', err); }
    state.rangs = { sig, model };
    return model;
  }
  const rangsActOf = unit => {
    const model = rangsModel(), ids = model ? unit.projects.map(project => Number(project.id)).filter(id => model.fixable.some(item => item.id === id)) : [];
    return ids.length ? actBtn('Remettre en ordre', `data-cg-rangs="${ids.join(',')}"`, 'Range les OPE de ce projet sans trou, l\'OPE 1 d\'abord : la ligne monte en OPE 1, le budget saisi reste où il est. Un lot annulable dans l\'import.') : '';
  };
  const rangsBarHtml = () => {
    const model = rangsModel();
    if (!model || !model.items.length) return '<div id="cg-rgbar" hidden></div>';
    const names = items => items.slice(0, 2).map(item => refBtn(item.name, `data-cg-project="${esc(item.id)}"`, 'Ouvrir la fiche du projet')).join(', ') + (items.length > 2 ? ` +${items.length - 2}` : '');
    const holeOnly = model.fixable.length > 0 && model.fixable.every(item => item.kinds.length === 1 && item.kinds[0] === 'hole');
    const one = model.fixable.length === 1;
    const what = holeOnly ? `${one ? 'a' : 'ont'} une OPE rangée en OPE 2 ou plus, sans OPE 1` : `${one ? 'a' : 'ont'} ${one ? 'ses' : 'leurs'} OPE mal rangées (trou, doublon ou « N° à venir »)`;
    const fixLine = model.fixable.length
      ? `<div class="cg-notice is-warn" role="status"><span><b>${esc(plural(model.fixable.length, 'projet', 'projets'))}</b> ${what} : ${names(model.fixable)}.</span>`
        + `<button type="button" class="cg-act is-warn" data-cg-rangs="${model.fixable.map(item => item.id).join(',')}" title="Range les OPE de ${esc(plural(model.fixable.length, 'projet', 'projets'))} sans trou ni doublon, l'OPE 1 d'abord : la ligne monte, le budget saisi reste où il est. Un lot annulable dans l'import.">Remettre en ordre (${model.fixable.length})</button></div>` : '';
    // Un projet dont l'OPE 1 et l'OPE 2 ont chacune saisi une valeur différente : le widget ne devine pas laquelle garder ; il le dit, avec la raison, et la fiche s'ouvre (seul recours : il ne peut pas écrire).
    const stuck = model.blocked.map(item => `<div class="cg-notice is-warn" role="status"><span><b>${refBtn(item.name, `data-cg-project="${esc(item.id)}"`, 'Ouvrir la fiche du projet')}</b> : <span class="cg-bwhy">${esc(item.blocked)}</span>.</span>`
      + `<button type="button" class="cg-act is-warn" data-cg-project="${esc(item.id)}" title="Les OPE de ce projet ne se rangent pas toutes seules : le widget ne choisit pas laquelle des deux valeurs garder. Ouvre la fiche pour en retirer une.">Ouvrir la fiche</button></div>`).join('');
    return `<div id="cg-rgbar">${fixLine}${stuck}</div>`;
  };
  async function fixRangs(button, ids) {
    const page = IH();
    if (!page || typeof page.fixRangsNow !== 'function') { setNotice('✕ OPE non remises en ordre : l\'import n\'est pas disponible ici.'); return; }
    global.CoreUtils.greyOut(button, 'Écriture en cours'); button.textContent = 'Rangement…';
    let outcome = { ok: false, message: 'Écriture impossible.' };
    try { outcome = await page.fixRangsNow(ids); } catch (err) { console.warn('Contrôle de gestion : remise en ordre des OPE impossible :', err); outcome = { ok: false, message: (err && err.message) || 'Écriture impossible.' }; }
    state.rangs = null; state.structure = null;
    if (!outcome.ok) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Réessayer'; setNotice(`✕ OPE non remises en ordre : ${outcome.message}`); showResult(button, `✕ Non écrit : ${outcome.message}`, true); return; }
    setNotice(outcome.message);
    const bar = $('cg-rgbar'); if (bar) bar.outerHTML = rangsBarHtml(); // le bandeau suit tout de suite ; les montants, à la relecture des tables (`tables-refreshed`)
    if (state.view === 'structure') renderStructureTable(); else if (state.model) refresh();
  }
  // « Prendre UB Invest : X » sur une ligne OPE pas à jour (audit C1, 17/12/2026) : l'import écrit les montants du dernier envoi sur la ligne OPE (un lot annulable), sans fenêtre ni fiche. Même retour que les autres
  // gestes immédiats : ✓ ce qui est écrit, ou ✕ la raison exacte à côté du bouton, qui devient « Réessayer ».
  async function takeLigne(button, ids) {
    const page = IH(), label = button.textContent;
    if (!page || typeof page.takeLigneAmountsNow !== 'function') { setNotice('✕ Ligne OPE non mise à jour : l\'import n\'est pas disponible ici.'); showResult(button, '✕ Non écrit : l\'import n\'est pas disponible ici.', true); return; }
    global.CoreUtils.greyOut(button, 'Écriture en cours'); button.textContent = 'Mise à jour…';
    let outcome = { ok: false, message: 'Écriture impossible.' };
    try { outcome = await page.takeLigneAmountsNow(ids); } catch (err) { console.warn('Contrôle de gestion : mise à jour de la ligne OPE impossible :', err); outcome = { ok: false, message: (err && err.message) || 'Écriture impossible.' }; }
    if (!outcome.ok) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Réessayer'; setNotice(`✕ Ligne OPE non mise à jour : ${outcome.message}`); showResult(button, `✕ Non écrit : ${outcome.message}`, true); return; }
    button.textContent = label;
    setNotice(outcome.message);
    state.structure = null;
    if (state.view === 'structure') renderStructureTable(); else if (state.model) refresh(); // les montants se relisent avec les tables (`tables-refreshed`)
  }
  // « Signaler » (23/12/2026) : prépare un message pour la personne qui règle ce que le widget ne peut pas écrire (une OPE de Grist absente du dernier envoi). La fenêtre est celle de Finance V2 (`CoreSignal.open` :
  // « Signaler à la DR / à la gestion / à la personne qui suit le projet », cas OPE à rattacher / Numéro à vérifier / Fiche à relire). Rien n'est écrit dans Grist. Même retour que les gestes immédiats :
  // ✓ ce qui est fait, ou ✕ la raison exacte à côté du bouton, qui devient « Réessayer ». Le bouton d'une ligne signale son OPE ; celui du bandeau « Installé pas reçu » toutes les OPE absentes affichées.
  function signal(button) {
    const kind = button.getAttribute('data-cg-signal'), all = button.getAttribute('data-cg-signal-scope') === 'absentes';
    const units = !state.model ? [] : (all ? filteredUnits().filter(unit => unit.absent) : state.model.units.filter(item => item.id === button.getAttribute('data-cg-signal-unit')));
    const fail = reason => { button.textContent = 'Réessayer'; setNotice(`✕ Message non copié : ${reason}.`); showResult(button, `✕ Non copié : ${reason}.`, true); };
    if (!units.length || !global.CoreSignal || typeof global.CoreSignal.open !== 'function') { fail('la demande n\'est plus disponible ici'); return; }
    const codes = Array.from(new Set(units.flatMap(unit => unit.codes))), projects = Array.from(new Set(units.flatMap(unit => unit.projects.map(project => project.acronyme || project.label))));
    global.CoreSignal.open(kind, { codes, projects }, {
      from: button,
      onCopied: (outcome, ask) => {
        button.textContent = 'Signaler';
        setNotice(`✓ Message copié pour ${codes.join(', ')} (à ${ask.to}) : à coller dans votre messagerie. Rien n'est écrit dans Grist.`);
        showResult(button, '✓ Message copié', false);
      },
      onFailed: outcome => fail(outcome.reason)
    });
  }
  async function restoreNames(button, listKey, method, none) {
    const model = structureModel(), list = model && model[listKey] ? model[listKey] : [], page = IH();
    if (!list.length) { setNotice(none); return; }
    if (!page || typeof page[method] !== 'function') { setNotice('✕ Non rétabli : l\'import n\'est pas disponible ici.'); return; }
    global.CoreUtils.greyOut(button, 'Écriture en cours'); const label = button.textContent; button.textContent = 'Rétablissement…';
    let outcome = { ok: false, message: 'Écriture impossible.' };
    try { outcome = await page[method](list); } catch (err) { console.warn('Structure UB Invest : rétablissement des acronymes impossible :', err); outcome = { ok: false, message: (err && err.message) || 'Écriture impossible.' }; }
    state.structure = null;
    if (!outcome.ok) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Réessayer'; setNotice(`✕ Acronymes non rétablis : ${outcome.message}`); showResult(button, `✕ Non écrit : ${outcome.message}`, true); return; }
    setNotice(outcome.message);
    renderStructureTable(); // le bandeau suit à la relecture des tables (`tables-refreshed` → refreshAfterImport)
  }
  const restoreCutNames = button => restoreNames(button, 'cutNames', 'restoreCutNamesNow', 'Aucun acronyme coupé à rétablir.');
  const restoreOverwrittenNames = button => restoreNames(button, 'overwritten', 'restoreOverwrittenNamesNow', 'Aucun acronyme écrasé à rétablir.');
  const noticeHtml = () => (state.sNotice ? `<div class="cg-notice" id="cg-notice" role="status"><span>${esc(state.sNotice)}</span><button type="button" class="cg-act" data-cg-notice-close>Fermer</button></div>` : '<div id="cg-notice" hidden></div>');
  function setNotice(message) { state.sNotice = String(message || ''); const host = $('cg-notice'); if (host) host.outerHTML = noticeHtml(); }
  // Le retour d'un geste immédiat, dit en toutes lettres à côté du bouton (jamais seulement en infobulle) : ✓ ce qui a été écrit, ou ✕ la raison exacte ; le bouton reste (« Réessayer »).
  function showResult(button, message, failed) {
    if (!button || !button.parentNode) return;
    Array.from(button.parentNode.querySelectorAll('.cg-res')).forEach(item => item.remove());
    const span = document.createElement('span');
    span.className = failed ? 'cg-res cg-bwhy' : 'cg-res cg-fdone';
    span.setAttribute('role', failed ? 'alert' : 'status');
    span.textContent = String(message || '');
    button.insertAdjacentElement('afterend', span);
  }
  // Les gestes immédiats : le texte du bouton pendant l'écriture, puis une fois écrit, et l'écriture elle-même (l'import la fait avec son journal et un lot annulable). Un nouveau geste = une ligne ici.
  const NOW_KINDS = {
    keep: { busy: 'Enregistrement…', done: 'Retenu ✓', run: (act, page) => (act.kind === 'proj' ? page.keepProjectNow(act.projectId, act.exportName) : page.keepProgrammeNow(act.programmeId, act.exportName)) },
    create: { busy: 'Création…', done: 'Créé ✓', run: (act, page) => page.createProgrammeNow(act.exportName) },
    link: { busy: 'Enregistrement…', done: 'Relié ✓', run: (act, page) => page.linkProjectNow(act.projectId, act.exportName) },
    linkkeep: { busy: 'Enregistrement…', done: 'Gardé ✓', run: (act, page) => page.linkAndKeepNow(act.projectId, act.exportName) },
    linktake: { busy: 'Écriture…', done: 'Pris ✓', run: (act, page) => page.linkAndTakeNow(act.projectId, act.exportName) },
    unlink: { busy: 'Retrait…', done: 'Détaché ✓', run: (act, page) => page.unlinkProjectNow(act.projectId, act.exportName) },
    project: { busy: 'Création…', done: 'Créé ✓', run: (act, page) => page.createProjectNow(act.prefill) },
    field: { busy: 'Écriture…', done: 'Écrit ✓', run: (act, page) => page.setProjectFieldsNow(act.write) },
    bailleur: { busy: 'Retrait…', done: 'Retiré ✓', run: (act, page) => page.removeBailleurNow(act.ligneId, act.removeIds) },
    ope: { busy: 'Retrait…', done: 'Retiré ✓', run: (act, page) => page.removeOpeNow(act.projectId, act.ligneId) },
    amount: { busy: 'Écriture…', done: 'Écrit ✓', run: (act, page) => page.takeAmountNow(act.take) },
    rename: { busy: 'Renommage…', done: 'Renommé ✓', run: (act, page) => page.renameProgrammeNow(act.change.programmeId) }
  };
  async function applyNow(button, act, node, page) {
    const kind = NOW_KINDS[act.now] || NOW_KINDS.rename;
    button.textContent = kind.busy;
    let outcome = { ok: false, message: '' };
    try {
      let placed = !!act.applyOnly;
      if (!placed) placed = await page.applyChoices(`${act.label} (${node.name}, depuis le contrôle de gestion)`, stores => SC().applyAct(act, stores));
      if (!placed) outcome = { ok: false, message: 'Le renommage n\'a pas pu se poser au brouillon : ouvre le dossier dans l\'import.' };
      else {
        clearTimeout(awaitingTables); awaitingTables = setTimeout(() => { awaitingTables = null; }, 8000); // pas de redessin sur d'anciennes données pendant la relecture
        outcome = await kind.run(act, page);
        if (!outcome.ok) { clearTimeout(awaitingTables); awaitingTables = null; }
      }
    } catch (err) { console.warn('Structure UB Invest : correctif immédiat impossible :', err); outcome = { ok: false, message: 'Écriture impossible : voir l\'import.' }; }
    if (!outcome.ok) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Réessayer'; button.title = outcome.message || 'Le correctif n\'a pas pu s\'appliquer : ouvre le dossier dans l\'import.'; showResult(button, `✕ Non écrit : ${outcome.message || 'le correctif n\'a pas pu s\'appliquer ; ouvre le dossier dans l\'import'}`, true); return; }
    button.textContent = kind.done; button.title = outcome.message; showResult(button, outcome.message); setNotice(outcome.message);
  }
  // Un clic sur la ligne du projet déplie (ou replie) d'un seul geste les deux côtés : les lignes de détail s'insèrent dans le même <tbody>, sous les mêmes colonnes.
  function toggleStructureRow(row) {
    const key = row.getAttribute('data-cg-srow'), open = !state.sOpen.has(key), node = findNode(structureModel(), key);
    if (!node) return;
    parkImport();
    const before = state.sEmbed;
    if (open) { state.sOpen.add(key); if (state.sAuto && (node.imp.status === 'todo' || node.imp.gristPending)) state.sEmbed = key; } // un dossier à régler s'ouvre avec sa ligne d'import (une seule à la fois)
    else { state.sOpen.delete(key); if (state.sEmbed === key) state.sEmbed = null; }
    if (before !== state.sEmbed && before && state.sOpen.has(before) && before !== key) { drawStructureTable(); mountImport(); return; } // la ligne d'import change de dossier : l'autre bande se redessine
    row.setAttribute('aria-expanded', String(open));
    const group = row.parentElement;
    Array.from(group.querySelectorAll('tr.cg-sd')).forEach(item => item.remove());
    if (open) row.insertAdjacentHTML('afterend', sDetailRowsHtml(node));
    mountImport();
  }

  function render() { parkImport(); renderPage(); mountImport(); }
  function renderPage() {
    const root = $('cg-root');
    if (!root) return;
    syncModel();
    const m = state.model;
    if (state.status === 'loading' && !m) { root.innerHTML = `${topHtml()}<p class="cg-state" role="status">Lecture des données…</p>`; return; }
    if (state.status === 'error') { root.innerHTML = `${topHtml()}<p class="cg-state" role="alert">Lecture impossible : ${esc(state.error)} <button type="button" class="cg-reset" data-cg-retry>Réessayer</button></p>`; return; }
    dupWarm(); // doublons de Projets : lecture en arrière-plan, la page se redessine quand ils changent
    if (state.view === 'structure') { root.innerHTML = `${topHtml()}${structureHtml()}${dupRecent()}`; drawStructureTable(); return; }
    if (!m) { root.innerHTML = `${topHtml()}<p class="cg-state">Contrôle indisponible.</p>`; return; }
    if (!m.available) {
      root.innerHTML = `${topHtml()}<p class="cg-state">Aucun montant UB Invest dans <b>Lignes_OPE</b> pour l'instant : l'import (Alt+Maj+I) les écrit, colonne <code>Montant_attribue</code>, au premier « Écrire » avec les montants. Rien à contrôler.</p>`;
      return;
    }
    root.innerHTML = `${topHtml()}${rangsBarHtml()}${noticeHtml()}<div id="cg-instwhy"></div>`
      + `<section aria-labelledby="cg-h-tab"><h3 class="cg-h visually-hidden" id="cg-h-tab">Par N° OPE</h3><div class="cg-capw"><div class="cg-cap"><div class="cg-capl" id="cg-capl"></div><div class="cg-capr">${capRightHtml()}</div></div>${state.ubOpen ? ubPopHtml() : ''}</div><div class="cg-tbl" id="cg-tbl"></div></section>`
      + footHtml() + dupRecent();
    renderTable();
  }

  // --- Données et ouverture --------------------------------------------------------------------------------
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function load() {
    const P = global.DashboardPage;
    state.status = 'loading'; render();
    try {
      if (!P) throw new Error('Le Dashboard n\'est pas chargé.');
      await P.loadExpenses(false);
      for (let i = 0; i < 100 && P.state.expensesState === 'loading'; i += 1) await pause(100); // le Dashboard lit encore : on attend la fin de sa lecture
      state.status = 'ready';
    } catch (err) { state.status = 'error'; state.error = err.message || String(err); }
    refresh();
  }
  async function open() {
    wire();
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(VIEW_ID);
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $(VIEW_ID)?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // le contrôle fait partie du Dashboard (menu ▾ de l'onglet) : l'onglet reste allumé
    await load();
  }
  function back() {
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView('view-dashboard');
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $('view-dashboard')?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard'));
  }
  function resetState() { parkImport(); Object.assign(state, freshState()); }

  // --- Événements ------------------------------------------------------------------------------------------
  function toggleRow(row) {
    const id = row.getAttribute('data-cg-row'), open = !state.open.has(id);
    if (open) state.open.add(id); else state.open.delete(id);
    row.setAttribute('aria-expanded', String(open));
    const detail = row.nextElementSibling, unit = state.model && state.model.units.find(item => item.id === id);
    if (!detail || !unit) return;
    detail.hidden = !open;
    detail.firstElementChild.innerHTML = open ? (unit.bare ? bareDetailHtml(unit) : (unit.offGrist ? offDetailHtml(unit) : detailHtml(unit))) : '';
  }
  // Fenêtres « Partagée ×N » : une seule ouverte à la fois ; un clic ailleurs ou Échap les ferme.
  function closeSharedPops(except) {
    Array.from(document.querySelectorAll('.cg-shp:not([hidden])')).forEach(pop => { if (pop !== except) pop.hidden = true; });
    Array.from(document.querySelectorAll('[data-cg-shared][aria-expanded="true"], [data-cg-ubhelp][aria-expanded="true"]')).forEach(button => { if (!except || button.nextElementSibling !== except) button.setAttribute('aria-expanded', 'false'); });
  }
  function toggleShared(button) {
    const pop = button.nextElementSibling && button.nextElementSibling.classList.contains('cg-shp') ? button.nextElementSibling : null;
    if (!pop) return;
    const open = pop.hidden;
    closeSharedPops(open ? pop : null);
    pop.hidden = !open; button.setAttribute('aria-expanded', String(open));
  }
  // Un programme (vue Montants) : un clic le plie ou le déplie ; filtrer ou chercher déplie ceux qui ont des lignes, un programme replié à la main le reste.
  function toggleGroup(row) {
    const name = row.getAttribute('data-cg-pg'), open = !groupOpen(name);
    if (open) { state.pgOpen.add(name); state.pgShut.delete(name); } else { state.pgOpen.delete(name); state.pgShut.add(name); }
    renderTable();
    const again = Array.from(document.querySelectorAll('tr[data-cg-pg]')).find(el => el.getAttribute('data-cg-pg') === name);
    if (again && again.focus) again.focus();
  }
  function toggleAllGroups() {
    const names = C.groupByProgramme(filteredUnits()).map(group => group.name), all = names.every(groupOpen);
    names.forEach(name => { if (all) { state.pgOpen.delete(name); state.pgShut.add(name); } else { state.pgOpen.add(name); state.pgShut.delete(name); } });
    renderTable();
  }
  // Le détail par année d'une ligne : seulement en creusant (Antoine, 08/12/2026).
  function toggleYears(button) {
    const id = button.getAttribute('data-cg-years'), unit = state.model && state.model.units.find(item => item.id === id);
    if (!unit) return;
    if (state.years.has(id)) state.years.delete(id); else state.years.add(id);
    const detail = button.closest('tr.cg-det');
    if (detail) detail.firstElementChild.innerHTML = detailHtml(unit);
    const again = detail && detail.querySelector('[data-cg-years]');
    if (again) again.focus();
  }
  // « Dans l'import » : le dossier de l'import qui porte cette OPE ou ce projet, retrouvé au clic (la review n'est calculée que si on la demande).
  function openUnitInImport(button) {
    const unit = state.model && state.model.units.find(item => item.id === button.getAttribute('data-cg-mimport'));
    const model = structureModel();
    const codes = new Set(unit ? unit.codes.map(code => L.opeKey(code)) : []), projects = new Set(unit ? unit.projects.map(project => String(project.id)) : []);
    const nodes = model && model.ready ? model.programmes.flatMap(group => group.projects) : [];
    const node = nodes.find(item => item.opes.some(ope => codes.has(L.opeKey(ope.code)))) || nodes.find(item => item.project && projects.has(String(item.project.id)));
    if (node) { openInImport(node.key); return; }
    button.disabled = true; button.textContent = 'Pas dans l\'import'; button.title = 'Aucun dossier de l\'import ne porte cette OPE ni ce projet.';
  }
  // Le panneau « Anomalies » sert les deux vues : chacune a ses filtres choisis et ses programmes refermés à la main.
  const filterSet = () => (state.view === 'structure' ? state.sFilter : state.filter);
  const shutSet = () => (state.view === 'structure' ? state.sPgShut : state.pgShut);
  // Un clic ailleurs ferme les panneaux déroulants de la page (« Anomalies », bulle « Comparer à UB Invest », « Partagée ×N »), OÙ QU'IL SOIT : sur la page, mais aussi sur l'en-tête, le sous-header ou
  // le fond (Antoine, 10/12/2026 : « le panneau Anomalies ne se ferme pas quand on clique ailleurs, il faut recliquer sur le bouton »). L'écoute est sur le DOCUMENT, en capture : celle de la page
  // (`#cg-root`) ne voyait pas les clics hors d'elle, ni ceux d'un élément qui arrête la propagation. Le panneau se retire sans tout redessiner : la ligne cliquée reste vivante.
  function closeOutside(event) {
    const hit = event.target && event.target.closest ? event.target : null;
    if (!hit) return;
    if (!hit.closest('.cg-shp, [data-cg-shared], [data-cg-ubhelp]')) closeSharedPops(null);
    if (state.aOpen && !hit.closest('#cg-apop, #cg-abtn')) closePanelInPlace();
    if (state.ubOpen && !hit.closest('#cg-ub, [data-cg-ub-toggle], [data-subnav-fin]')) closeUbInPlace();
  }
  // Échap ferme le panneau ouvert même quand le focus est retombé sur la page (<body>) : la page ne l'écoutait que si le focus était dedans.
  function escapeOutside(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('.cg-shp:not([hidden])')) { event.preventDefault(); closeSharedPops(null); return; }
    if (state.aOpen) { event.preventDefault(); closePanelInPlace(); return; }
    if (state.ubOpen) { event.preventDefault(); closeUbInPlace(); }
  }
  function onClick(event) {
    // Le favori « UB Invest : fiches » (js/core/ub-link.js) se glisse dans la barre de favoris : un clic ici ne fait rien (il vaut dans l'onglet UB Invest, jamais dans le widget), la page arrête la navigation « javascript: » et le dit.
    const bookmark = event.target.closest ? event.target.closest('[data-ub-bookmark]') : null;
    if (bookmark) { event.preventDefault(); const pop = bookmark.closest('.cg-shp'), hint = pop && pop.querySelector('[data-ub-hint]'); if (hint) hint.hidden = false; return; }
    const target = event.target.closest ? event.target.closest('[data-cg-shared],[data-cg-ubhelp],[data-cg-sp-close],[data-cg-back],[data-cg-view],[data-cg-abtn],[data-cg-afilter],[data-cg-aun],[data-cg-aclear],[data-cg-aclose],[data-cg-pg],[data-cg-pgall],[data-cg-years],[data-cg-mimport],[data-cg-reset],[data-cg-retry],[data-cg-sfilter],[data-cg-sreset],[data-cg-simport],[data-cg-sembed],[data-cg-ope-open],[data-cg-project],[data-cg-row],[data-cg-srow],[data-cg-ub-toggle],[data-cg-ub-close],[data-cg-fix],[data-cg-write],[data-cg-blocked],[data-cg-notice-close],[data-cg-cutall],[data-cg-owall],[data-cg-rangs],[data-cg-take-ligne],[data-cg-signal],[data-cg-spg],[data-cg-spall],[data-cg-hidimp],[data-cg-hidgo]') : null;
    if (!target) return;
    if (target.hasAttribute('data-cg-shared') || target.hasAttribute('data-cg-ubhelp')) { toggleShared(target); return; }
    if (target.hasAttribute('data-cg-sp-close')) { closeSharedPops(null); return; }
    if (target.hasAttribute('data-cg-view')) { const wanted = target.getAttribute('data-cg-view'), view = wanted === 'structure' ? wanted : 'montants'; if (view !== state.view) { state.view = view; state.ubOpen = false; state.aOpen = false; render(); } }
    else if (target.hasAttribute('data-cg-abtn')) { state.aOpen = !state.aOpen; redrawTop(state.aOpen ? '#cg-apop .cg-ao' : '#cg-abtn'); }
    else if (target.hasAttribute('data-cg-afilter')) { const key = target.getAttribute('data-cg-afilter'), set = filterSet(); if (set.has(key)) set.delete(key); else set.add(key); shutSet().clear(); redrawTop(`#cg-apop [data-cg-afilter="${key}"]`); }
    else if (target.hasAttribute('data-cg-aun')) { filterSet().delete(target.getAttribute('data-cg-aun')); shutSet().clear(); redrawTop(state.aOpen ? '#cg-apop .cg-ao' : '#cg-abtn'); }
    else if (target.hasAttribute('data-cg-aclear')) { filterSet().clear(); if (state.view === 'structure') state.sSearch = ''; else state.search = ''; shutSet().clear(); redrawTop('#cg-apop [data-cg-aclear]'); }
    else if (target.hasAttribute('data-cg-aclose')) { state.aOpen = false; redrawTop('#cg-abtn'); }
    else if (target.hasAttribute('data-cg-pg')) toggleGroup(target);
    else if (target.hasAttribute('data-cg-pgall')) toggleAllGroups();
    else if (target.hasAttribute('data-cg-years')) toggleYears(target);
    else if (target.hasAttribute('data-cg-mimport')) openUnitInImport(target);
    else if (target.hasAttribute('data-cg-sreset')) { state.sFilter.clear(); state.sSearch = ''; render(); }
    else if (target.hasAttribute('data-cg-hidimp')) { if (global.DashboardPage && global.DashboardPage.openImportOn) global.DashboardPage.openImportOn([]); } // les envois mis de côté et la file d'attente se règlent dans l'import
    else if (target.hasAttribute('data-cg-hidgo')) { const section = $('cg-h-hid'); if (section && section.scrollIntoView) section.scrollIntoView({ block: 'start' }); }
    else if (target.hasAttribute('data-cg-simport')) openInImport(target.getAttribute('data-cg-simport'));
    else if (target.hasAttribute('data-cg-sembed')) toggleEmbed(target.getAttribute('data-cg-sembed'));
    else if (target.hasAttribute('data-cg-blocked')) resolveBlocked(target);
    else if (target.hasAttribute('data-cg-notice-close')) setNotice('');
    else if (target.hasAttribute('data-cg-cutall')) restoreCutNames(target);
    else if (target.hasAttribute('data-cg-owall')) restoreOverwrittenNames(target);
    else if (target.hasAttribute('data-cg-take-ligne')) takeLigne(target, target.getAttribute('data-cg-take-ligne').split(',').map(Number).filter(Boolean));
    else if (target.hasAttribute('data-cg-rangs')) fixRangs(target, target.getAttribute('data-cg-rangs').split(',').map(Number).filter(Boolean));
    else if (target.hasAttribute('data-cg-spg')) toggleProgramme(target);
    else if (target.hasAttribute('data-cg-spall')) toggleAllProgrammes();
    else if (target.hasAttribute('data-cg-fix')) applyFix(target);
    else if (target.hasAttribute('data-cg-write')) writeNow(target);
    else if (target.hasAttribute('data-cg-srow')) toggleStructureRow(target);
    else if (target.hasAttribute('data-cg-ub-toggle')) setUbOpen(!state.ubOpen, true);
    else if (target.hasAttribute('data-cg-ub-close')) setUbOpen(false, true);
    else if (target.hasAttribute('data-cg-back')) back();
    else if (target.hasAttribute('data-cg-retry')) load(); // « Lecture impossible » : relire (zéro impasse)
    else if (target.hasAttribute('data-cg-reset')) { state.filter.clear(); state.search = ''; state.pgShut.clear(); render(); }
    else if (target.hasAttribute('data-cg-signal')) signal(target);
    else if (target.hasAttribute('data-cg-ope-open')) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(target.getAttribute('data-cg-ope-open')), () => refresh()); }
    else if (target.hasAttribute('data-cg-project')) {
      const row = table('Projets').find(item => String(item.id) === target.getAttribute('data-cg-project'));
      if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'budget' });
    } else if (target.hasAttribute('data-cg-row')) toggleRow(target);
  }
  let wired = null;
  function wire() {
    const root = $('cg-root');
    if (!root || wired === root) return;
    wired = root;
    root.addEventListener('click', onClick);
    root.addEventListener('input', event => {
      if (event.target && event.target.id === 'cg-search') { if (state.view === 'structure') { state.sSearch = event.target.value; renderStructureTable(); } else { state.search = event.target.value; renderTable(); } }
      else if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) { event.target.classList.remove('is-bad'); event.target.removeAttribute('aria-invalid'); }
    });
    root.addEventListener('change', event => { if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) onUbChange(event.target); });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && document.querySelector('.cg-shp:not([hidden])')) { event.preventDefault(); closeSharedPops(null); return; }
      if (event.key === 'Escape' && state.aOpen) { event.preventDefault(); state.aOpen = false; redrawTop('#cg-abtn'); return; }
      if (event.key === 'Escape' && state.ubOpen && event.target.closest && event.target.closest('#cg-ub, [data-cg-ub-toggle]')) { event.preventDefault(); setUbOpen(false, true); return; }
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches && event.target.matches('tr.cg-main, tr.cg-prog')) { event.preventDefault(); if (event.target.hasAttribute('data-cg-pg')) toggleGroup(event.target); else if (event.target.hasAttribute('data-cg-spg')) toggleProgramme(event.target); else if (event.target.hasAttribute('data-cg-srow')) toggleStructureRow(event.target); else toggleRow(event.target); }
    });
  }

  document.addEventListener('click', closeOutside, true);
  document.addEventListener('keydown', escapeOutside);

  // Alt+Maj+G : ouvre la page (cachée, comme l'import en Alt+Maj+I).
  document.addEventListener('keydown', event => {
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyG') { event.preventDefault(); open(); }
  });

  // Après une écriture ou un enregistrement de projet, l'application relit les tables de Grist puis le dit (`tables-refreshed`) : la comparaison (projets, programmes, manquants, alertes) se recalcule
  // à ce moment-là, sur les données relues (07/12/2026, Antoine : « que ça refresh bien les infos du projet et du programme, pour des alertes cohérentes en temps réel »). Un délai fixe aurait
  // recalculé sur les anciennes données quand la relecture est lente.
  global.addEventListener('tables-refreshed', () => {
    clearTimeout(awaitingTables); awaitingTables = null;
    const view = $(VIEW_ID);
    if (!view || view.classList.contains('hidden')) return;
    if (state.view === 'structure') refreshAfterImport();
    else if (state.model) refresh();
  });

  // Le financeur du sous-header a changé : le tableau (Montants) et la structure se recalculent pour le nouveau financeur.
  const onFinanceurChanged = () => { state.structure = null; if (state.model) refresh(); else render(); };
  const onNegativesChanged = onFinanceurChanged; // même relecture : le modèle se refait avec les lignes lues par le réglage
  global.ControlGestionPage = { open, load, render, refresh, state, resetState, back, onFinanceurChanged, onNegativesChanged, instWhyText, consoWhyText, NOW_KINDS /* les gestes immédiats, les mêmes dans Finance V2 */ };
})(window);
