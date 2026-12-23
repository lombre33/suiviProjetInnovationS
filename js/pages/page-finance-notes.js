/**
 * Pages « Plan d'engagement » et « RH » (Finance, 5e et 6e entrées du sous-header : Dashboard | Import UB Invest | Contrôle de gestion | OPE | Plan d'engagement | RH).
 *
 * Demande d'Antoine (07/12/2026) : « un nouvel onglet Plan d'engagement dans Finance, un filtre par année, forcément InnovationS ; pour l'instant juste un champ
 * texte ; créer les tables et colonnes qui vont bien. Et un onglet RH, rien d'autre qu'un champ texte. » Chantier secondaire : rien ici ne touche aux autres pages.
 *
 *  - Plan d'engagement : une bande (années 2022-2030) et une carte avec UN champ texte par année (table `Plan_engagement`, une ligne par année).
 *    Le financeur est celui du sous-header (js/core/subnav.js, 08/12/2026 : plus de bascule propre à la page) ; ces textes ne sont pas rangés par financeur, ils valent pour InnovationS :
 *    la carte le dit (pastille « InnovationS seulement » + bulle « ? »), quel que soit le choix du sous-header, qui n'est ni lu ni modifié ici. L'année choisie est retenue par utilisateur (`Preferences_Widget.Plan_engagement_annee`).
 *  - RH : une carte avec UN champ texte (table `Suivi_RH`, une ligne), même pastille.
 *
 * STRUCTURE : jamais créée au chargement (incident « tableData not yet loaded » du 07/12, voir js/core/safe-schema.js). Tant que la table n'existe pas, la page se lit
 * (champ vide) et montre la puce « Table à créer » + le schéma exact dans sa bulle ; le premier « Enregistrer » (un geste) la crée d'une seule action groupée, puis écrit.
 * Si la création est refusée ou échoue, rien n'est perdu (le texte reste dans le champ) et la puce passe à l'orange avec la raison.
 *
 * Les brouillons de chaque année restent en mémoire quand on change d'année (une pastille ● sur l'année dit « pas enregistré »). Ctrl+Entrée enregistre.
 * Finance V2 (23/12/2026) montre les deux textes côte à côte dans son onglet « Notes » : mêmes tables, même enregistrement (`FinanceNotesPages.create`). Ce qui change se dit dans `cfg` : `id` (préfixe du
 * champ), `heading` (le titre de la carte), `compact` (les années dans la carte, sans la bande), `isShown`, et `year` ({ read, save } : l'année retenue ailleurs que dans `Plan_engagement_annee`).
 *
 * Les écritures de lignes passent par la pile Ctrl+Z / Ctrl+Y commune (js/core/undo.js) ; la page se relit après une annulation.
 */
(function (global) {
  'use strict';

  const PREFS_TABLE = 'Preferences_Widget';
  const HELP_FIN = 'Ce texte n\'est pas rangé par financeur : il vaut pour InnovationS, quel que soit le financeur choisi en haut de la page. Le choix de financeur n\'est pas modifié.';

  const $ = id => document.getElementById(id);
  const esc = value => CoreUtils.escapeHtml(value);
  const L = () => global.FinanceNotesLogic;
  const help = (table, column, fallback) => (global.HelpTooltip ? HelpTooltip.markup(table, column, fallback) : '');
  const hhmm = date => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

  function createPage(cfg) {
    const fresh = () => ({
      status: 'idle', error: '', rows: [], schema: { state: 'unknown', missing: [] }, createError: '', year: null, years: L().YEARS.slice(),
      drafts: {}, savedAt: {}, busy: false, loadToken: 0
    });
    let state = fresh();
    let prefsRowId = null;
    let wired = null;

    const keyOf = () => (cfg.byYear ? state.year : 'rh');
    const rowOfKey = key => (cfg.byYear ? L().rowOfYear(state.rows, key) : L().firstRow(state.rows));
    const savedText = key => L().textOf(rowOfKey(key));
    const draftOf = key => (Object.prototype.hasOwnProperty.call(state.drafts, key) ? state.drafts[key] : null);
    const shownText = key => (draftOf(key) != null ? draftOf(key) : savedText(key));
    const isDirty = key => draftOf(key) != null && draftOf(key) !== savedText(key);

    // --- Dessin ---------------------------------------------------------------------------------------------------------------------------
    function yearsHtml() {
      return `<div class="fnp-tabs" role="group" aria-label="Année">${state.years.map(year => {
        const on = year === state.year, dirty = isDirty(year);
        return `<button type="button" class="fnp-tab${on ? ' is-on' : ''}" data-fnp-year="${year}" aria-pressed="${on}"${dirty ? ' title="Texte pas encore enregistré"' : ''}>${year}${dirty ? ' <span class="fnp-dot" aria-hidden="true"></span>' : ''}</button>`;
      }).join('')}</div>`;
    }
    function bandHtml() {
      if (!cfg.byYear || cfg.compact) return '';
      return `<div class="project-filters fnp-band" role="search" aria-label="Filtres du plan d'engagement">${yearsHtml()}</div>`;
    }
    function cardHtml() {
      const spec = L().SPECS[cfg.key];
      const chip = L().chipLabel(state.schema.state);
      const tip = state.createError
        ? `${state.createError} Créez-la à la main dans Grist : ${CoreSafeSchema.describe(spec)}.`
        : `${CoreSafeSchema.describe(spec)}. Elle est créée à votre premier « Enregistrer ».`;
      const chipHtml = chip ? `<span class="fnp-chip${state.createError ? ' is-warn' : ''}" data-fnp-chip>${esc(chip)}</span>${help(spec.table, '__schema', tip)}` : '';
      const fieldHelp = help(spec.table, 'Texte', cfg.fieldHelp);
      return `<section class="fnp-card" aria-label="${esc(cfg.title)}"><div class="fnp-head"><h3>${esc(cfg.heading || 'Texte')}</h3>${fieldHelp}${cfg.compact ? '' : `<span class="fnp-chip" data-fnp-fin-note>InnovationS seulement</span>${help(spec.table, 'Financeur', HELP_FIN)}`}<span class="fnp-sp"></span>${chipHtml}<span class="fnp-state" data-fnp-state aria-live="polite"></span><button type="button" class="fnp-save" data-fnp-save>Enregistrer</button></div>${cfg.byYear && cfg.compact ? yearsHtml() : ''}` +
        `<textarea id="${cfg.id || cfg.key}-text" class="fnp-text" data-fnp-text aria-label="${esc(cfg.byYear ? `Texte du plan d'engagement ${state.year}` : 'Texte RH')}" placeholder="${esc(cfg.byYear ? `Plan d'engagement ${state.year} : à saisir` : 'Texte RH : à saisir')}"></textarea></section>`;
    }
    function bodyHtml() {
      if (state.status === 'loading' || state.status === 'idle') return '<p class="fnp-note" role="status">Chargement…</p>';
      if (state.status === 'error') return `<section class="fnp-card"><div class="fnp-head"><h3>${esc(cfg.heading || 'Texte')}</h3><span class="fnp-sp"></span><button type="button" class="fnp-retry" data-fnp-retry>Réessayer</button></div><p class="fnp-note" role="alert">${esc(state.error)}</p></section>`;
      return cardHtml();
    }
    function render() {
      const root = $(cfg.root);
      if (!root) return;
      root.innerHTML = bandHtml() + bodyHtml();
      const area = root.querySelector('[data-fnp-text]');
      if (area) area.value = shownText(keyOf());
      syncChrome();
    }
    // Redessin sans perdre le curseur (la puce « Table à créer » disparaît après la création, le champ est refait).
    function renderKeepingFocus() {
      const root = $(cfg.root), area = root && root.querySelector('[data-fnp-text]');
      const had = !!area && document.activeElement === area;
      render();
      const next = root && root.querySelector('[data-fnp-text]');
      if (had && next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    }
    // Ce qui change à chaque frappe : l'état et le bouton (jamais le champ lui-même, il garde son curseur).
    function syncChrome() {
      const root = $(cfg.root);
      if (!root) return;
      const key = keyOf(), dirty = isDirty(key);
      const stateEl = root.querySelector('[data-fnp-state]');
      if (stateEl) {
        const at = state.savedAt[key];
        stateEl.textContent = state.busy ? 'Enregistrement…' : dirty ? 'Pas enregistré' : (at ? `Enregistré à ${hhmm(at)}` : '');
        stateEl.classList.toggle('is-dirty', dirty && !state.busy);
      }
      const save = root.querySelector('[data-fnp-save]');
      if (save) {
        const off = !dirty || state.busy;
        save.setAttribute('aria-disabled', String(off));
        save.title = state.busy ? 'Enregistrement en cours' : dirty ? 'Enregistrer (Ctrl+Entrée)' : 'Rien à enregistrer : le texte n\'a pas changé';
      }
      root.querySelectorAll('[data-fnp-year]').forEach(button => {
        const year = Number(button.getAttribute('data-fnp-year')), mark = isDirty(year);
        const has = !!button.querySelector('.fnp-dot');
        if (mark && !has) { button.insertAdjacentHTML('beforeend', ' <span class="fnp-dot" aria-hidden="true"></span>'); button.title = 'Texte pas encore enregistré'; }
        if (!mark && has) { button.querySelector('.fnp-dot').remove(); button.textContent = String(year); button.removeAttribute('title'); }
      });
    }

    // --- Lecture ----------------------------------------------------------------------------------------------------------------------------
    async function loadYearPreference() {
      prefsRowId = null;
      let preferred = null;
      try {
        if (!(await CoreGrist.tableExists(PREFS_TABLE))) return null; // table absente : rien à lire (et aucune lecture ratée notée dans le diagnostic d'accès)
        const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true });
        const row = CoreUtils.findCachedPrefsRow(rows);
        if (row) { prefsRowId = row.id; preferred = row.Plan_engagement_annee; }
      } catch (err) { /* préférences illisibles : l'année en cours */ }
      return preferred;
    }
    async function load() {
      const token = ++state.loadToken;
      state.status = 'loading'; render();
      try {
        const spec = L().SPECS[cfg.key];
        const schema = await CoreSafeSchema.inspect(spec, { live: true });
        if (token !== state.loadToken) return;
        if (schema.state === 'unreadable') throw new Error(schema.error || 'structure illisible');
        state.schema = schema;
        // Table absente : la page se lit vide ; colonnes absentes : lignes lues telles quelles (le texte manquant est vide).
        state.rows = schema.state === 'missing-table' ? [] : ((await CoreGrist.getTable(spec.table)) || []);
        if (cfg.byYear) {
          const preferred = cfg.year ? cfg.year.read() : await loadYearPreference();
          state.years = L().yearsFor(state.rows);
          if (!state.year || !state.years.includes(state.year)) state.year = L().defaultYear(state.years, preferred, new Date());
        }
        if (token !== state.loadToken) return;
        state.status = 'ready'; state.error = '';
      } catch (err) {
        if (token !== state.loadToken) return;
        state.status = 'error'; state.error = `Lecture impossible : ${CoreUtils.failureReason(err, { what: cfg.title, table: L().SPECS[cfg.key].table })}`;
      }
      render();
    }

    // --- Écriture ---------------------------------------------------------------------------------------------------------------------------
    async function save() {
      const key = keyOf();
      if (state.busy || state.status !== 'ready' || !isDirty(key)) return false;
      const spec = L().SPECS[cfg.key], text = draftOf(key), chipBefore = state.schema.state !== 'ready';
      state.busy = true; syncChrome();
      try {
        if (state.schema.state !== 'ready') {
          const made = await CoreSafeSchema.ensure(spec, { fromUser: true });
          if (made.status === 'refused' || made.status === 'failed') {
            state.createError = made.reason || 'Création impossible.';
            if (made.status === 'failed') CoreUtils.toastFailure(made.error, `Création de ${spec.table} impossible`, { what: `création de la table ${spec.table}`, table: spec.table });
            else CoreUtils.showToast(state.createError, true);
            state.busy = false; render();
            return false;
          }
          state.schema = { state: 'ready', missing: [] }; state.createError = '';
          if (made.status === 'created') CoreGrist.invalidateTable(spec.table);
        }
        const api = CoreGrist.gristInstance.docApi, row = rowOfKey(key);
        if (row) {
          await api.applyUserActions([['UpdateRecord', spec.table, row.id, { Texte: text }]]);
          row.Texte = text;
        } else {
          const values = cfg.byYear ? { Annee: key, Texte: text } : { Texte: text };
          const result = await api.applyUserActions([['AddRecord', spec.table, null, values]]);
          state.rows.push(Object.assign({ id: CoreUtils.extractAddedRecordId(result) }, values));
        }
        if (draftOf(key) === text) delete state.drafts[key]; // ce qui a été tapé pendant l'écriture reste un brouillon
        state.savedAt[key] = new Date();
        state.busy = false;
        if (chipBefore) renderKeepingFocus(); else syncChrome();
        return true;
      } catch (err) {
        state.busy = false;
        CoreUtils.toastFailure(err, 'Enregistrement impossible', { what: `enregistrement du texte (${cfg.title})`, table: spec.table });
        render();
        return false;
      }
    }

    // L'année choisie est retenue par utilisateur. La colonne `Plan_engagement_annee` de Preferences_Widget est créée à ce geste seulement (sans quoi l'année ne reste
    // retenue que pour la session) ; la table Preferences_Widget, elle, n'est jamais créée ici.
    async function persistYear(year) {
      try {
        const spec = L().SPECS.planYear;
        let schema = await CoreSafeSchema.inspect(spec);
        if (schema.state === 'missing-table' || schema.state === 'unreadable') return false;
        if (schema.state !== 'ready') {
          const made = await CoreSafeSchema.ensure(spec, { fromUser: true });
          if (made.status !== 'created' && made.status !== 'already') return false;
        }
        const api = CoreGrist.gristInstance.docApi;
        if (!prefsRowId) prefsRowId = (await CoreUtils.ensurePrefsRow(null, PREFS_TABLE)).id; // une seule création de la ligne pour toutes les pages (js/core/utils.js)
        await api.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, { Plan_engagement_annee: year }]]);
        CoreGrist.invalidateTable(PREFS_TABLE);
        return true;
      } catch (err) { console.warn('Année du plan d\'engagement non retenue :', err && err.message); return false; }
    }
    const persistSoon = CoreUtils.debounce(() => persistYear(state.year), 400);
    if (cfg.byYear && !cfg.year) document.addEventListener('visibilitychange', () => { if (document.hidden) persistSoon.flush(); });

    function chooseYear(year) {
      if (!state.years.includes(year) || year === state.year) return;
      const area = $(cfg.root) && $(cfg.root).querySelector('[data-fnp-text]');
      if (area) { const key = keyOf(); if (area.value !== savedText(key) || draftOf(key) != null) state.drafts[key] = area.value; }
      state.year = year;
      render();
      if (cfg.year) cfg.year.save(year); else persistSoon();
    }

    // --- Événements -------------------------------------------------------------------------------------------------------------------------
    function onClick(event) {
      const target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      const yearButton = target.closest('[data-fnp-year]');
      if (yearButton) { chooseYear(Number(yearButton.getAttribute('data-fnp-year'))); return; }
      if (target.closest('[data-fnp-save]')) { save(); return; }
      if (target.closest('[data-fnp-retry]')) load();
    }
    function onInput(event) {
      if (!event.target || !event.target.matches || !event.target.matches('[data-fnp-text]')) return;
      const key = keyOf();
      if (event.target.value === savedText(key)) delete state.drafts[key]; else state.drafts[key] = event.target.value;
      syncChrome();
    }
    function onKeydown(event) {
      if (event.target && event.target.matches && event.target.matches('[data-fnp-text]') && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); save(); }
    }
    function wire() {
      const root = $(cfg.root);
      if (!root || wired === root) return;
      wired = root;
      root.addEventListener('click', onClick);
      root.addEventListener('input', onInput);
      root.addEventListener('keydown', onKeydown);
    }

    async function open() {
      wire();
      if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(cfg.view);
      else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $(cfg.view)?.classList.remove('hidden'); }
      document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // Finance reste allumé (sous-header)
      await load();
    }
    function resetState() { state = fresh(); prefsRowId = null; }
    const isShown = cfg.isShown || (() => { const view = $(cfg.view); return !!view && !view.classList.contains('hidden'); });
    // Dans une autre page : dessine et lit, sans changer de page. Un texte en cours de saisie reste.
    const show = () => { wire(); return load(); };

    // Une annulation (Ctrl+Z) ou un rétablissement de CETTE table : relire. Les brouillons ne sont pas touchés.
    if (global.CoreUndo && typeof global.CoreUndo.onApplied === 'function') {
      global.CoreUndo.onApplied(({ tables }) => {
        if (isShown() && state.status === 'ready' && (tables || []).includes(L().SPECS[cfg.key].table)) return CoreGrist.getTable(L().SPECS[cfg.key].table).then(rows => { state.rows = rows || []; render(); }, () => null);
        return null;
      });
    }

    return {
      open, show, load, render, save, resetState, onFinanceurChanged: () => {} /* ces textes ne sont pas rangés par financeur : rien à redessiner (la carte le dit) */, persistNow: () => { persistSoon.cancel(); return persistYear(state.year); }, state: () => state, financeur: () => 'inn',
      chooseYear, config: cfg
    };
  }

  global.FinanceNotesPages = { create: createPage };
  global.PlanEngagementPage = createPage({
    key: 'plan', view: 'view-plan-engagement', root: 'plan-root', title: 'Plan d\'engagement', byYear: true,
    fieldHelp: 'Texte libre, un par année, partagé avec toute l\'équipe.'
  });
  global.RhPage = createPage({
    key: 'rh', view: 'view-rh', root: 'rh-root', title: 'RH', byYear: false,
    fieldHelp: 'Texte libre, partagé avec toute l\'équipe.'
  });
})(window);
