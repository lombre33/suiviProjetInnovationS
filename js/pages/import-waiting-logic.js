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
      const raw = JSON.parse((storage || global.localStorage).getItem(DRAFT_STORAGE_KEY) || 'null');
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

  // input : rows, lots (export), draftJson, et les tables lues par la page d'import : projets, lignes, programmes, structures, seances, instanceTypes, grandsProgrammes ;
  //         isFormula(table, col), hasColumn(table, col), statusChoices, typeChoices (comme la page d'import) ; now (ms).
  // Renvoie { ready, byProject: Map(id de projet → { status: 'todo' | 'later' | 'ready', anomalies, opes: [{ code, how }], openCodes: [N° OPE encore ouverts], names }), counts }.
  // `ready: false` : l'export est vide ou illisible (rien à dire) ; jamais d'erreur.
  function compute(input) {
    const IH = global.ImportHistoriqueLogic, K = global.ImportLotsLogic;
    const out = { ready: false, byProject: new Map(), counts: { todo: 0, later: 0, ready: 0 } };
    if (!IH || !K || !input || !(input.rows || []).length) return out;
    try {
      const active = K.activeRows(input.rows, input.lots || []);
      const versions = IH.latestVersions(active);
      const grouped = IH.groupProjects(versions.lines, IH.checkLines(versions.lines));
      const ctx = IH.buildContext({
        projets: input.projets || [], lignes: input.lignes || [], programmes: input.programmes || [], structures: input.structures || [],
        isFormula: input.isFormula, hasColumn: input.hasColumn, statusChoices: input.statusChoices, typeChoices: input.typeChoices,
        withAmounts: true, withTexts: true, withBailleur: true, grandsProgrammes: input.grandsProgrammes || [],
        seances: input.seances || [], instanceTypes: input.instanceTypes || [], withInstance: !!input.seances
      });
      const matches = new Map(grouped.entries.map(entry => [entry.key, IH.matchEntry(entry, ctx)]));
      const draft = parseDraft(input.draftJson);
      const table = IH.buildTable({ entries: grouped.entries, matches, decisions: draft.decisions, edits: draft.edits, ctx, now: input.now || Date.now() });
      table.rows.forEach(row => {
        const status = stateOf(row);
        if (!status) return;
        const opes = row.lines.filter(line => line.isNew || line.needsLink).map(line => ({ code: text(line.ope), how: line.isNew ? 'à créer' : 'à relier' }));
        // Les lignes OPE encore ouvertes dans la review (rouge, ou orange une fois le projet rapproché) : le Dashboard y pose un triangle d'alerte (04/12/2026).
        const openCodes = status === 'todo' ? row.lines.filter(line => line.state === 'bad' || (line.state === 'conf' && row.state !== 'tbd')).map(line => text(line.ope)).filter(Boolean) : [];
        projectsOf(row).forEach(id => {
          const known = out.byProject.get(id);
          if (known && RANK[known.status] <= RANK[status]) {
            known.names.push(row.entry.name);
            if (known.status === status) openCodes.forEach(code => { if (!known.openCodes.includes(code)) known.openCodes.push(code); });
            return;
          }
          out.byProject.set(id, { status, anomalies: row.anomalies, opes, openCodes: openCodes.slice(), names: [row.entry.name] });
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

  global.ImportWaitingLogic = { compute, parseDraft, pickDraft, readLocalDraft, projectsOf, LABELS, DRAFT_STORAGE_KEY };
})(window);
