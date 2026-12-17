/**
 * Projets « en attente dans l'import UB Invest » — règles de calcul pures (tests/suite-dashboard-import-attente.js).
 *
 * Demande d'Antoine (04/12/2026) : « quand les alertes du Dashboard disent « OPE manquant » ou autre, est-ce que ça peut indiquer que le projet est en fait en attente dans l'outil d'import ? ».
 * Un projet sans ligne OPE, ou dont la ligne n'a pas de numéro, est parfois déjà dans l'export UB Invest : l'import n'attend plus que ses corrections (« À régler »), qu'il sorte de
 * « Plus tard », ou le clic sur « Écrire » (« Prêt à écrire »). L'alerte n'est alors pas à traiter dans la fiche mais dans l'import.
 *
 * Rien n'est dupliqué : on rejoue les MÊMES fonctions que la page d'import (ImportHistoriqueLogic : dernières versions, contrôles, regroupement par projet, rapprochement, tableau de review) sur
 * les mêmes données lues dans Grist — l'export (Import_Financements, Import_Lots) et le brouillon de tri (Import_Brouillon, plus la copie du navigateur si elle est plus récente).
 * Le résultat est donc celui que l'import affiche. Lecture seule : rien n'est écrit, aucun état de la page d'import n'est touché.
 */
(function (global) {
  'use strict';

  const DRAFT_STORAGE_KEY = 'suiviProjetInnovationS:importBrouillon';
  const text = value => (value == null ? '' : String(value).trim());
  const RANK = { todo: 0, later: 1, ready: 2 };
  const LABELS = { todo: 'À régler', later: 'Plus tard', ready: 'Prêt à écrire' };

  // Brouillon : { v: 1, edits: [[clé, valeur]…], decisions: [[clé, décision]…] } (JSON écrit par la page d'import) ; illisible ou absent = pas de choix.
  function parseDraft(json) {
    try {
      const data = JSON.parse(json);
      if (data && Array.isArray(data.edits) && Array.isArray(data.decisions)) return { edits: new Map(data.edits), decisions: new Map(data.decisions) };
    } catch (err) { /* brouillon illisible : comme s'il n'y en avait pas */ }
    return { edits: new Map(), decisions: new Map() };
  }
  // Le brouillon le plus récent : la dernière ligne de Import_Brouillon (Contenu, Modifie_le en secondes) ou la copie locale `{ json, at }` quand elle est au moins aussi récente (même règle que la page d'import).
  function pickDraft(draftRows, local) {
    const rows = draftRows || [], row = rows[rows.length - 1];
    const remote = row ? { json: text(row.Contenu), at: Number(row.Modifie_le) || 0 } : null;
    const chosen = local && typeof local.json === 'string' && (!remote || (Number(local.at) || 0) >= remote.at) ? local : remote;
    return chosen && chosen.json ? chosen.json : '';
  }
  // Copie locale du brouillon (localStorage, clé de la page d'import) ; stockage bloqué ou illisible = null.
  function readLocalDraft(storage) {
    try {
      const raw = JSON.parse((storage ? storage.getItem(DRAFT_STORAGE_KEY) : global.CoreUtils.storageGet(DRAFT_STORAGE_KEY)) || 'null'); // sans stockage fourni : celui du document ouvert (CoreUtils.storageGet)
      if (raw && typeof raw.json === 'string') return { json: raw.json, at: Number(raw.at) || 0 };
    } catch (err) { /* stockage bloqué ou copie illisible */ }
    return null;
  }

  // Projets de Grist que cette ligne de review concerne : celui qui sera écrit (ou la piste « à confirmer »), à défaut les candidats d'un rapprochement en conflit.
  function projectsOf(row) {
    if (row.target && row.target.id != null) return [Number(row.target.id)];
    const match = row.match || {};
    if (match.projectId != null) return [Number(match.projectId)];
    return (match.candidates || []).map(candidate => Number(candidate.id)).filter(Number.isFinite);
  }
  const stateOf = row => {
    if (row.state === 'skip') return null;                  // mis de côté : l'import ne l'écrira pas
    if (row.anomalies > 0) return row.later ? 'later' : 'todo';
    return row.state === 'mod' || row.state === 'add' ? 'ready' : null;   // « inchangé » : Grist est à jour, rien n'attend
  };

  // Le souci précis de chaque case ouverte de la review (Antoine, 04/12/2026 : « au survol du triangle, qu'il indique le souci ») : les mêmes cases rouges et orange que le tableau d'import et le même
  // décompte que `row.anomalies` (un rapprochement à confirmer, une case de projet, une ligne OPE, l'instance à rattacher, une ligne de Grist à qualifier). Rien n'est écrit ni décidé ici.
  const CELL_LABEL = { name: 'titre complet', acr: 'acronyme', prog: 'programme', start: 'début', end: 'fin de l\'OPE', stat: 'statut', inst: 'instance', dec: 'n° de décision' };
  const shown = value => { const t = text(value); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); return m ? `${m[3]}/${m[2]}/${m[1]}` : t; };
  function causesOf(row) {
    const all = [], byOpe = new Map();
    const unresolved = row.state === 'tbd';
    const open = state => state === 'bad' || (state === 'conf' && !unresolved);
    const gap = cell => `Grist « ${shown(cell.g)} » ≠ UB Invest « ${shown(cell.alt != null ? cell.alt : cell.raw)} »`;
    if (unresolved) all.push(`${row.match && row.match.status === 'conflict' ? 'rapprochement à trancher' : 'rapprochement à confirmer'}${row.match && row.match.reason ? ` : ${row.match.reason}` : ''}`);
    Object.keys(row.cells || {}).forEach(k => {
      const cell = row.cells[k];
      if (!open(cell.state)) return;
      const label = CELL_LABEL[k] || k;
      all.push(cell.state === 'bad' ? `${label}${cell.raw == null || cell.raw === '' ? '' : ` « ${shown(cell.raw)} »`} : ${cell.err}` : `${label} : ${gap(cell)}`);
    });
    (row.lines || []).forEach(line => {
      if (!open(line.state)) return;
      const code = text(line.ope);
      let cause;
      if (line.conflict && !line.conflict.resolved) cause = `N° OPE ${code} déjà dans « ${line.conflict.owner} »`;
      else if (line.state === 'bad') cause = `structure de ${code}${line.cell && line.cell.raw ? ` « ${line.cell.raw} »` : ''} : ${line.cell ? line.cell.err : 'à corriger'}`;
      else cause = `structure de ${code} : ${line.cell ? gap(line.cell) : 'écart avec Grist'}`;
      all.push(cause);
      if (code) { if (!byOpe.has(code)) byOpe.set(code, []); byOpe.get(code).push(cause); }
    });
    if (row.cells && row.cells.inst && row.cells.inst.toSettle) all.push(`instance « ${row.inst && row.inst.name ? row.inst.name : ''} » à rattacher ou à écarter`);
    if (row.rattach && row.rattach.todo) {
      const names = (row.rattach.lines || []).filter(line => line.role === 'qualify' && !line.choice && !line.blocked).map(line => text(line.name || line.label)).filter(Boolean);
      names.forEach(name => all.push(`ligne de Grist « ${name} » à qualifier (réattribution ou prolongation ?)`));
      if (names.length < row.rattach.todo) all.push(`${row.rattach.todo - names.length} ligne${row.rattach.todo - names.length > 1 ? 's' : ''} de Grist à rattacher ou à qualifier`);
    }
    return { all, byOpe };
  }

  // input : rows, lots (export), draftJson, et les tables lues par la page d'import : projets, lignes, programmes, structures, seances, instanceTypes, grandsProgrammes ;
  //         isFormula(table, col), hasColumn(table, col), statusChoices, typeChoices (comme la page d'import) ; now (ms).
  // Renvoie { ready, byProject: Map(id de projet → { status: 'todo' | 'later' | 'ready', anomalies, opes: [{ code, how }], openCodes: [N° OPE encore ouverts], causes: [le souci de chaque case ouverte], opeCauses: { N° OPE: [soucis] }, key (ligne du tableau d'import, avec `keys` quand plusieurs lignes de l'export portent le projet), names }), counts }.
  // `ready: false` : l'export est vide ou illisible (rien à dire) ; jamais d'erreur.
  // Rejoue la page d'import jusqu'au tableau de review (lecture seule) : dernières versions de l'export, regroupement par projet, contexte Grist, rapprochement, tableau avec les choix du brouillon.
  // Partagé avec la comparaison de structure du Contrôle de gestion (StructureCompareLogic). Renvoie null quand l'export est vide ou que les fonctions de l'import manquent.
  // `options.withBare` (contrôle de gestion) : les dossiers de l'export SANS N° OPE font aussi un projet à comparer ; l'import, lui, ne les traite pas.
  function replay(input, options) {
    const IH = global.ImportHistoriqueLogic, K = global.ImportLotsLogic;
    if (!IH || !K || !input || !(input.rows || []).length) return null;
    const active = K.activeRows(input.rows, input.lots || []);
    const versions = IH.latestVersions(active);
    const all = options && options.withBare ? versions.lines.concat(versions.bare || []) : versions.lines;
    const grouped = IH.groupProjects(all, IH.checkLines(all));
    const ctx = IH.buildContext({
      projets: input.projets || [], lignes: input.lignes || [], programmes: input.programmes || [], structures: input.structures || [],
      isFormula: input.isFormula, hasColumn: input.hasColumn, statusChoices: input.statusChoices, typeChoices: input.typeChoices,
      withAmounts: true, withTexts: true, withBailleur: true, grandsProgrammes: input.grandsProgrammes || [],
      seances: input.seances || [], instanceTypes: input.instanceTypes || [], withInstance: !!input.seances
    });
    const matches = IH.matchAll(grouped.entries, ctx);
    const draft = parseDraft(input.draftJson);
    const table = IH.buildTable({ entries: grouped.entries, matches, decisions: draft.decisions, edits: draft.edits, ctx, now: input.now || Date.now() });
    return { IH, ctx, versions, grouped, matches, draft, table };
  }

  function compute(input) {
    const out = { ready: false, byProject: new Map(), counts: { todo: 0, later: 0, ready: 0 } };
    if (!global.ImportHistoriqueLogic || !global.ImportLotsLogic || !input || !(input.rows || []).length) return out;
    try {
      const replayed = replay(input);
      if (!replayed) return out;
      const table = replayed.table;
      table.rows.forEach(row => {
        const status = stateOf(row);
        if (!status) return;
        const opes = row.lines.filter(line => line.isNew || line.needsLink).map(line => ({ code: text(line.ope), how: line.isNew ? 'à créer' : 'à relier' }));
        // Les lignes OPE encore ouvertes dans la review (rouge, ou orange une fois le projet rapproché) : le Dashboard y pose un triangle d'alerte (04/12/2026).
        const openCodes = status === 'todo' ? row.lines.filter(line => line.state === 'bad' || (line.state === 'conf' && row.state !== 'tbd')).map(line => text(line.ope)).filter(Boolean) : [];
        const found = status === 'todo' ? causesOf(row) : { all: [], byOpe: new Map() };
        const opeCauses = {};
        found.byOpe.forEach((list, code) => { opeCauses[code] = list; });
        projectsOf(row).forEach(id => {
          const known = out.byProject.get(id);
          if (known && RANK[known.status] <= RANK[status]) {
            known.names.push(row.entry.name);
            if (known.status === status) {
              openCodes.forEach(code => { if (!known.openCodes.includes(code)) known.openCodes.push(code); });
              found.all.forEach(cause => { if (!known.causes.includes(cause)) known.causes.push(cause); });
              if (!known.keys.includes(row.key)) known.keys.push(row.key);
              Object.keys(opeCauses).forEach(code => { known.opeCauses[code] = (known.opeCauses[code] || []).concat(opeCauses[code]); });
            }
            return;
          }
          out.byProject.set(id, { status, anomalies: row.anomalies, opes, openCodes: openCodes.slice(), causes: found.all.slice(), opeCauses: Object.assign({}, opeCauses), key: row.key, keys: [row.key], names: [row.entry.name] });
        });
      });
      out.byProject.forEach(info => { out.counts[info.status] += 1; });
      out.ready = true;
    } catch (err) {
      console.warn('Projets en attente dans l\'import : calcul impossible :', err);
      return { ready: false, byProject: new Map(), counts: { todo: 0, later: 0, ready: 0 } };
    }
    return out;
  }

  global.ImportWaitingLogic = { compute, replay, causesOf, stateOf, parseDraft, pickDraft, readLocalDraft, projectsOf, LABELS, DRAFT_STORAGE_KEY };
})(window);
