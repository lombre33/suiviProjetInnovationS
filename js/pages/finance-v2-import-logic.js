/**
 * Finance V2, onglet « Import UB Invest » : ce qu'il y a à faire du dernier envoi (règles pures : ni DOM, ni Grist ; testées dans tests/suite-finance-v2-import.js).
 *
 * D'après la maquette validée par Antoine (23/12/2026) : quatre listes, une ligne = un projet ou une OPE.
 *  - « À régler » : le widget l'écrit d'un clic (ou il manque un choix) ;
 *  - « Prêts à écrire » : rien à décider, tout se relit (avant, après) puis s'écrit d'un coup ;
 *  - « À signaler » : la donnée est à corriger ailleurs, le widget n'écrit rien (un message à copier) ;
 *  - « Rien à faire ».
 *
 * AUCUNE règle nouvelle : les écarts et leurs correctifs viennent de `StructureCompareLogic` (la vue Structure du Contrôle), ce qui sera écrit du plan de l'import (`ImportRecap`), les montants de
 * `FinanceV2Logic` (le Contrôle). Ce fichier range, et veille à deux choses : un fait n'est dit que dans UNE liste, et chaque ligne « À régler » a un geste qui règle.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic, LB = global.CoreLabels;
  const text = value => (value === null || value === undefined ? '' : String(value)).trim();
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const uniq = list => Array.from(new Set(list.filter(Boolean)));
  const eur = value => L.eur(value);
  const sameName = value => { const IH = global.ImportHistoriqueLogic; return IH && IH.normalize ? IH.normalize(value) : L.fold(value); };
  const plural = (n, one, many) => `${n} ${n > 1 ? many || `${one}s` : one}`;

  // Les groupes de « À régler », dans l'ordre où ils se lisent : d'abord les montants, puis ce qui manque, les noms, le rangement. `help` : la bulle du titre, une phrase.
  const GROUPS = [
    ['ligne', 'Ligne OPE pas à jour', 'La ligne OPE de Grist n\'a pas les montants du dernier envoi. Le bouton la met à jour ; le budget de la fiche ne bouge pas.'],
    ['attend', 'Projet sans OPE, mais elle est dans l\'envoi', 'Le projet est dans Grist, son OPE aussi dans UB Invest : le bouton crée la ligne OPE et la relie au projet.'],
    ['nouveau', 'Nouveau dans UB Invest', 'Aucun projet de Grist ne lui correspond : le créer, ou dire quel projet c\'est.'],
    ['projet', 'Quel projet de Grist ?', 'Un projet de Grist lui ressemble : c\'est à vous de dire si c\'est le même.'],
    ['nom', 'Acronyme différent', 'Le même projet n\'a pas le même acronyme des deux côtés. « Garder Grist » retient que c\'est voulu.'],
    ['titre', 'Titre complet différent', 'Le nom donné par UB Invest n\'est ni l\'acronyme ni le titre complet de la fiche.'],
    ['coupe', 'Acronyme coupé par un ancien import', 'L\'import coupait les noms à 40 caractères. Le bouton remet le nom entier.'],
    ['ecrase', 'Acronyme écrasé par un ancien import', 'Un import a mis le nom d\'un autre projet. Le bouton remet l\'acronyme d\'avant, gardé dans le journal.'],
    ['programme', 'Programme différent', 'Le programme n\'a pas le même nom, ou n\'est pas le même, des deux côtés.'],
    ['ailleurs', 'OPE portée par un autre projet', 'UB Invest la donne à ce projet, Grist à un autre.'],
    ['extra', 'OPE en trop dans Grist', 'La fiche porte une OPE qu\'UB Invest ne donne pas à ce projet.'],
    ['bailleur', 'Bailleur en trop dans Grist', 'La ligne OPE cite un bailleur qu\'UB Invest ne cite pas.'],
    ['case', 'Autre case à choisir', 'L\'import attend un choix sur ce projet : sa ligne s\'ouvre ici.'],
    ['range', 'À ranger dans la fiche', 'Rien à voir avec l\'envoi : la fiche du projet est à compléter ou à remettre en ordre.'],
    ['later', 'Mis de côté', 'Vous les avez mis de côté : ils ne sont pas écrits.']
  ];
  const GROUP_OF_GAP = { nom: 'nom', titre: 'titre', programme: 'programme', extra: 'extra', financeur: 'bailleur' };

  const byLabel = (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true });
  const attOf = (node, neg) => node.opes.reduce((total, ope) => total + ope.lines.reduce((sum, line) => sum + (neg || line.att > 0 ? line.att : 0), 0), 0);

  // Ce que l'on montre d'un dossier d'UB Invest : son nom dans Grist s'il est retrouvé, son N° OPE, son programme.
  function whoOf(node, ctx) {
    const codes = uniq(node.opes.map(ope => ope.code)), programme = (node.project && node.project.programme) || (ctx.programmeOf && ctx.programmeOf(node.programme)) || node.programme;
    return { name: node.project && node.status === 'found' ? node.project.label : node.name, sub: [codes.length ? codes.join(' + ') : 'Sans N° OPE', programme].filter(Boolean).join(' · ') };
  }

  // Les dossiers d'UB Invest que les filtres de la page montrent, et les lignes du tableau de V2 qui leur correspondent : la même réponse pour l'import et pour l'onglet Structure.
  function scopeOf({ compare, v2, settings }) {
    const S = settings || {}, ctx = v2.ctx, every = v2.every || [], scoped = new Set(v2.scoped || []), nodes = (compare && compare.ready ? compare.programmes : []).flatMap(group => group.projects);
    const byKey = new Map(), byProject = new Map(), byName = new Map(), push = (map, key, row) => { if (!map.has(key)) map.set(key, []); map.get(key).push(row); };
    every.forEach(row => { row.keys.forEach(key => push(byKey, key, row)); row.projects.forEach(project => push(byProject, Number(project.id), row)); row.bares.forEach(item => push(byName, sameName(item.name), row)); });
    const rowsOf = node => uniq(node.opes.flatMap(ope => (ope.key && byKey.get(ope.key)) || []).concat(node.project ? node.family.flatMap(member => byProject.get(Number(member.id)) || []) : []).concat(node.opes.some(ope => !ope.key) ? byName.get(sameName(node.name)) || [] : [])); // un financement sans N° OPE se reconnaît au nom qu'UB Invest lui donne

    // Les filtres de la page valent ici aussi. Un projet déjà dans le tableau suit ses lignes ; un nouveau se reconnaît à son nom, son N° OPE et son programme (il n'a ni statut ni type).
    const words = L.fold(S.q || '').split(/\s+/).filter(Boolean), says = value => { const all = L.fold(value); return words.every(word => all.includes(word)); };
    const free = !(S.statut || []).length && !(S.type || []).length, inProgramme = name => !(S.prog || []).length || S.prog.includes(name);
    const keepNode = node => {
      if (!S.neg && node.opes.length && node.opes.some(ope => ope.lines.length) && attOf(node, true) < 0) return false; // attribution négative : hors reporting, jamais montrée par défaut
      const who = whoOf(node, ctx), programme = (node.project && node.project.programme) || (ctx.programmeOf && ctx.programmeOf(node.programme)) || node.programme;
      return rowsOf(node).some(row => scoped.has(row)) || (free && inProgramme(programme) && says([node.name, who.name, who.sub, programme].join(' ')));
    };
    const keepProject = id => { const rows = byProject.get(Number(id)) || [], project = ctx.projects && ctx.projects.get(id); return rows.length ? rows.some(row => scoped.has(row)) : (free && !!project && inProgramme(project.programme) && says(`${project.label} ${project.titre || ''} ${project.programme || ''}`)); };
    return { nodes, shown: nodes.filter(keepNode), rowsOf, keepProject, byProject };
  }

  // compare : ce que rend StructureCompareLogic.compute ; v2 : ce que rend FinanceV2Logic.build ; states : Map(clé de dossier → 'todo' | 'later' | 'ready' | 'skip' | 'same'), l'état du tableau de l'import ;
  // changesOf(clés) → { map: Map(clé → [{ field, before, after, tone, amount }]) }, le plan de ces dossiers et d'eux seuls ; settings : les réglages de Finance V2.
  function lists({ compare, v2, states, changesOf, settings }) {
    const S = settings || {}, ctx = v2.ctx, every = v2.every || [], { nodes, shown, rowsOf, keepProject, byProject } = scopeOf({ compare, v2, settings });
    const stateOf = node => (node.bare ? 'bare' : states.get(node.key) || node.imp.status);
    const nodeOfCode = code => { const key = L.opeKey(code); return nodes.find(node => node.opes.some(ope => ope.key && ope.key === key)) || null; };
    const out = new Map(GROUPS.map(([id]) => [id, []])), handled = new Set(), attending = new Set(), busy = new Set();
    const add = (group, item) => { out.get(group).push(Object.assign({ id: `${group}:${item.key || item.node || item.row}`, group, acts: [] }, item)); if (item.node) handled.add(item.node); };

    // 1. Ce que le tableau de V2 dit déjà : une ligne OPE à mettre à jour, une OPE qui attend l'import, une fiche à ranger.
    const staleCodes = new Set();
    v2.scoped.forEach(row => {
      const issue = row.issue;
      if (!issue || issue.who !== 'moi' || row.unit.offGrist) return; // une OPE pas encore dans Grist sans ligne de projet : son dossier la dit, dans sa liste (nouveau projet, projet à confirmer…)
      busy.add(row);
      if (issue.key === 'ligne') {
        row.unit.keys.forEach(key => staleCodes.add(key));
        add('ligne', { row: row.id, name: row.name, sub: [row.codes.join(' + '), row.programme].join(' · '), say: issue.why, acts: [{ kind: 'take', label: LB.takeUb(eur(issue.value)), title: 'Met la ligne OPE de Grist à jour avec le dernier envoi (attribué, engagé, payé, disponible). Un lot annulable.' }], ids: row.unit.lineIds });
        return;
      }
      if (issue.key === 'attend' || issue.key === 'sans-projet') {
        const codes = issue.codes || row.codes, node = codes.map(nodeOfCode).find(Boolean);
        if (!node) { if (issue.key === 'sans-projet') add('range', { row: row.id, name: row.name, sub: [row.codes.join(' + '), row.programme].join(' · '), say: issue.why, own: true }); return; }
        const state = stateOf(node), confirm = node.status === 'probable' && node.project && !node.claimedBy && row.projects.some(project => Number(project.id) === Number(node.project.id));
        if (state !== 'ready' && !confirm) return; // un autre choix manque : la ligne du dossier le dit, dans son groupe
        if (attending.has(node.key)) return;
        attending.add(node.key);
        const att = attOf(node, S.neg);
        add('attend', { key: node.key, node: node.key, row: row.id, name: row.name, sub: row.programme, say: row.values.g === null || row.values.g === undefined ? `${eur(att)} dans UB Invest` : (Math.abs(row.values.g - att) <= 0.5 ? `${eur(att)} dans UB Invest, comme dans la fiche` : `${eur(att)} dans UB Invest, ${eur(row.values.g)} dans la fiche`),
          acts: [{ kind: 'write', confirm: confirm ? Number(node.project.id) : 0, label: `Rattacher ${codes.join(' et ')}`, title: 'Crée la ligne OPE avec les montants du dernier envoi et la relie au projet. Un lot annulable.' }] });
        return;
      }
      add('range', { row: row.id, name: row.name, sub: [row.codes.join(' + ') || 'Sans OPE', row.programme].join(' · '), say: issue.why, own: true });
    });

    // 2. Les écarts de chaque dossier, avec les correctifs du Contrôle. Un programme écrit autrement est dit une fois, pas une fois par projet.
    const programmes = new Set(), goneCodes = new Set(every.filter(row => row.gone).flatMap(row => row.unit.keys));
    const actsOf = fix => fix.acts.filter(act => act.act !== 'attach' && act.act !== 'open-import').map(act => ({ kind: 'fix', act, label: act.label, title: act.full && act.full !== act.label ? act.full : fix.how, quiet: act.side === 'grist' })).sort((a, b) => b.quiet - a.quiet); // le geste qui prend UB Invest à droite, au même endroit sur chaque ligne
    const pick = (label, candidates) => ({ kind: 'pick', label, quiet: true, candidates: candidates || [] });
    // Avant de rattacher : ce projet porte peut-être déjà le même financement sous un N° mal saisi (recette du fil expert, 23/12).
    const goneWhy = id => { const codes = uniq((byProject.get(Number(id)) || []).filter(row => row.gone).flatMap(row => row.codes)); return codes.length ? ` ${codes.length > 1 ? `Ses ${codes.join(', ')} ne sont pas` : `Son ${codes[0]} n'est pas`} dans le dernier envoi.` : ''; };
    shown.forEach(node => {
      const state = stateOf(node);
      if (state === 'later' || state === 'skip') { if (state === 'later') add('later', Object.assign({ key: node.key, node: node.key, say: (node.imp.causes || []).map(cause => cause.text || cause.label || cause).filter(value => typeof value === 'string').join(', ') || 'Mis de côté dans l\'import', acts: [{ kind: 'resume', label: 'Reprendre', quiet: true, title: 'Le remet dans « À régler »' }] }, whoOf(node, ctx))); return; }
      if (attending.has(node.key)) return;
      const who = whoOf(node, ctx), att = attOf(node, S.neg), amount = node.bare && !att ? 'Aucun financement' : `${eur(att)} attribués`, base = { node: node.key };
      const fixes = node.fixes.filter(fix => fix.tone !== 'done');
      if (node.status === 'missing') {
        if (node.planned !== 'chosen') {
          const own = fixes.find(fix => fix.gap === 'projet'), bareAct = node.bare && own ? own.acts.find(act => act.act === 'create-project') : null;
          add('nouveau', Object.assign({ key: node.key, say: amount, bulk: !node.bare, acts: [pick('Rattacher à…'), bareAct ? { kind: 'fix', act: bareAct, label: 'Créer dans Grist', title: 'Crée le projet dans Grist, avec son titre et son programme. Un lot annulable.' } : { kind: 'create', label: 'Créer dans Grist', title: 'Crée le projet et sa ligne OPE avec les montants du dernier envoi. Un lot annulable.' }] }, base, who));
        }
      } else if (node.status !== 'found') {
        if (node.status === 'blocked') add('case', Object.assign({ key: node.key, say: 'La ligne d\'UB Invest est illisible (nom ou N° OPE).', acts: [{ kind: 'row', label: 'Voir la ligne' }] }, base, who));
        else {
          const lines = node.bare ? fixes.filter(fix => fix.gap === 'candidat' && fix.who) : [];
          const candidates = node.candidates.map(item => Number(item.id)).concat(node.project ? [Number(node.project.id)] : []);
          if (lines.length) lines.forEach(fix => add('projet', Object.assign({ key: `${node.key}|${fix.who.id}`, say: `Le même que ${fix.who.label}${fix.who.meta ? ` (${fix.who.meta})` : ''} ?`, acts: [pick('Autre…', candidates)].concat(actsOf(fix)) }, base, who)));
          else if (node.status === 'probable' && !node.claimedBy) add('projet', Object.assign({ key: node.key, say: `${amount}. Le même que ${node.project.label} ?${goneWhy(node.project.id)}`, acts: [pick('Autre…', candidates)].concat(fixes.filter(fix => fix.gap === 'projet').flatMap(actsOf)) }, base, who));
          else add('projet', Object.assign({ key: node.key, say: node.claimedBy ? `${node.project ? node.project.label : 'Le projet proche'} est déjà pris par « ${node.claimedBy} ».` : `${amount}. ${plural(node.candidates.length, 'projet')} de Grist lui ${node.candidates.length > 1 ? 'ressemblent' : 'ressemble'}.`, acts: [Object.assign(pick('Choisir…', candidates), { quiet: false })] }, base, who));
        }
      }
      fixes.forEach((fix, index) => {
        const group = GROUP_OF_GAP[fix.gap], acts = actsOf(fix);
        if (fix.gap === 'ope' && fix.tone === 'choice' && acts.length) { const ope = node.opes.find(item => item.code === fix.code); add('ailleurs', Object.assign({ key: `${node.key}|${fix.code}`, say: `${fix.code} est chez ${(ope && ope.grist && ope.grist.holders.join(', ')) || 'un autre projet'} dans Grist.`, acts }, base, who)); return; }
        if (!group || fix.tone !== 'choice' || !acts.length) return;
        if (group === 'extra' && goneCodes.has(L.opeKey(fix.code))) { handled.add(node.key); return; } // déjà « Pas dans l'envoi », à signaler
        if (group === 'programme' && node.programmeGap && ['inconnu', 'ecriture'].includes(node.programmeGap.kind)) {
          handled.add(node.key);
          if (programmes.has(node.programme)) return;
          programmes.add(node.programme);
          const mates = shown.filter(other => other.programme === node.programme).length;
          add('programme', { key: `p|${node.programme}`, node: node.key, name: node.programme, sub: plural(mates, 'projet'), say: node.programmeGap.kind === 'inconnu' && !node.programmeGap.suggestion ? 'Aucun programme de Grist ne porte ce nom.' : `Il s'appelle « ${node.programmeGap.suggestion || node.programmeGap.g} » dans Grist.`, acts });
          return;
        }
        const say = { nom: amount, titre: amount, programme: node.programmeGap ? `${amount}. Il est dans « ${node.programmeGap.g} » dans Grist.` : amount, extra: `${fix.code} n'est pas dans ses financements.`, bailleur: `${fix.code} : ${((node.opes.find(item => item.code === fix.code) || {}).extraFinanceurs || []).join(', ')} n'est pas cité par UB Invest.` }[group];
        add(group, Object.assign({ key: `${node.key}|${fix.code || index}`, say, acts, cannot: fix.cannotWrite || '' }, base, who));
      });
      if (state === 'todo' && !handled.has(node.key)) add('case', Object.assign({ key: node.key, say: causeOf(node), acts: [{ kind: 'row', label: 'Voir la ligne' }] }, base, who));
    });

    // 3. Les acronymes abîmés par un ancien import : la liste de tout Grist, pas seulement des dossiers de l'envoi.
    ((compare && compare.cutNames) || []).filter(item => keepProject(item.id)).forEach(item => add('coupe', { key: String(item.id), name: item.to, sub: programmeOfProject(ctx, item.id), say: `« ${item.from} » dans Grist`, names: item, acts: [{ kind: 'cut', label: 'Rétablir', title: `Remet l'acronyme entier : ${item.to}` }] }));
    ((compare && compare.overwritten) || []).filter(item => keepProject(item.id)).forEach(item => add('ecrase', { key: String(item.id), name: item.to, sub: programmeOfProject(ctx, item.id), say: `« ${item.from} » dans Grist, le nom d'un autre projet`, names: item, acts: [{ kind: 'over', label: 'Rétablir', title: `Remet l'acronyme d'avant : ${item.to}` }] }));

    // 4. Prêts à écrire : rien à décider. Ni un nouveau projet que personne n'a encore choisi de créer, ni ce qu'un bouton de « À régler » écrit déjà.
    const ready = shown.filter(node => stateOf(node) === 'ready' && !(node.status === 'missing' && node.planned !== 'chosen') && !attending.has(node.key));
    let plan = ready.length ? changesOf(ready.map(node => node.key)) : { map: new Map() };
    const own = node => (plan.map.get(node.key) || []).filter(change => !change.amount || !staleCodes.has(L.opeKey(change.amount)));
    const kept = ready.filter(node => own(node).length > 0);
    if (kept.length && kept.length < ready.length) plan = changesOf(kept.map(node => node.key));
    const write = kept.map(node => Object.assign({ id: `ready:${node.key}`, node: node.key, changes: plan.map.get(node.key) || [] }, whoOf(node, ctx), { name: whoOf(node, ctx).name })).sort(byLabel);
    const loose = kept.length ? plan.map.get('') || [] : [];

    // 5. À signaler et rien à faire : les lignes du tableau de V2. Une ligne qui a quelque chose dans une autre liste n'est jamais « rien à faire ».
    const signal = v2.scoped.filter(row => row.issue && row.issue.who === 'autre');
    signal.forEach(row => busy.add(row));
    nodes.filter(node => handled.has(node.key) || kept.includes(node)).forEach(node => rowsOf(node).forEach(row => busy.add(row)));
    ['coupe', 'ecrase'].forEach(group => out.get(group).forEach(item => (byProject.get(Number(item.names.id)) || []).forEach(row => busy.add(row))));
    const none = v2.scoped.filter(row => !busy.has(row)).sort(byLabel);
    out.forEach(items => items.sort(byLabel));
    // Les lignes du tableau que porte chaque dossier : « Dans l'import » sur une ligne retrouve son dossier, quel que soit le groupe où il est.
    out.forEach(items => items.forEach(item => { const node = item.node && nodes.find(one => one.key === item.node); if (node) item.rows = rowsOf(node).map(row => row.id); }));

    const groups = GROUPS.map(([id, label, help]) => ({ id, label, help, items: out.get(id) })).filter(group => group.items.length);
    return { groups, fix: groups.reduce((total, group) => total + (group.id === 'later' ? 0 : group.items.length), 0), ready: write, loose, readyKeys: kept.map(node => node.key), signal, none, nodes };
  }
  const programmeOfProject = (ctx, id) => { const project = ctx.projects && (ctx.projects.get(id) || ctx.projects.get(Number(id)) || ctx.projects.get(String(id))); return project ? project.programme || '' : ''; };
  // Ce qui bloque un dossier, avec les mots de l'import.
  function causeOf(node) {
    const causes = uniq((node.imp.causes || []).map(cause => text(typeof cause === 'string' ? cause : cause && (cause.text || cause.label || cause.why))));
    return causes.length ? causes.slice(0, 2).join(' ; ') : 'Un choix manque dans l\'import.';
  }

  // --- « Lire l'envoi » : où sont passées les lignes du dernier envoi. Des sommes de lignes, rien d'autre. ------------------------------------------------------------------------------
  // lines : les lignes du dernier envoi (avec et sans N° OPE), au réglage « négatifs » de la page ; `inGrist(ligne)` : son OPE est-elle déjà dans Grist (ou sans N° OPE) ? Toutes sont dans le Dashboard.
  function envoi(lines, fin, inGrist) {
    const mine = line => fin === 'both' || (L.bailleurClass(line.Financeur) === 'inn' ? 'inn' : 'idex') === fin, add = list => ({ n: list.length, att: Math.round(list.reduce((total, line) => total + num(line.Montant_attribue), 0) * 100) / 100 });
    const here = lines.filter(mine), other = lines.filter(line => !mine(line)), known = here.filter(inGrist), wait = here.filter(line => !inGrist(line));
    return { n: lines.length, known: add(known), wait: add(wait), total: add(here), other: add(other) };
  }

  // --- BO : ce que le détail des dépenses (Import BO) et l'OPE d'UB Invest ne disent pas pareil. Une information, en gris : le BO est mensuel, l'envoi peut être plus récent. ---------------------
  function boGaps(rows, tolerance) {
    return rows.filter(row => row.known && row.codes.length && Object.keys(row.byYear).length).map(row => ({ row, ope: num(row.unit.cp), bo: Object.values(row.byYear).reduce((total, item) => total + num(item.cp), 0) }))
      .filter(item => Math.abs(item.ope - item.bo) > tolerance).sort((a, b) => Math.abs(b.ope - b.bo) - Math.abs(a.ope - a.bo));
  }

  global.FinanceV2ImportLogic = { GROUPS, scopeOf, attOf, lists, envoi, boGaps, whoOf, causeOf };
})(window);
