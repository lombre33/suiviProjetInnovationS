/**
 * Panneau « Montants négatifs » (Antoine, 08/12/2026 : « un filtre macro qui ne prend pas en compte les montants négatifs et me les affiche à part »).
 *
 * Une puce dans le sous-header de toutes les pages Finance (et dans la légende du contrôle de gestion, dont la barre cache le sous-header) dit combien de montants
 * négatifs sont écartés et pour combien d'euros ; un clic ouvre ce panneau : le choix du mode (Écartés / À part / Inclus, retenu par utilisateur), le bilan par table lue,
 * et, hors du mode « Écartés » (qui n'affiche rien), la liste de chaque montant, du plus négatif au moins négatif, avec son N° OPE cliquable.
 *
 * Les règles de lecture sont dans `NegativeAmounts` (js/core/negative-amounts.js) ; ce composant n'écrit rien dans Grist et ne calcule aucun total : il affiche `DashboardPage.negativesReport()`.
 * `puceParts(report)` et `html(report, view)` sont pures (testées) ; `wire()` pose les écouteurs une seule fois.
 */
(function (global) {
  'use strict';

  const PANEL_ID = 'neg-panel';
  const VISIBLE_ROWS = 8;
  const view = { open: false, more: false };

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const NA = () => global.NegativeAmounts;
  const eur = value => (global.DashboardLogic ? global.DashboardLogic.eurExact(value) : String(value)).replace(/^-/, '−');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const page = () => global.DashboardPage;

  // La puce : un libellé de 3 mots au plus et le montant. Défaut (écartés) = gris, tout autre mode = bleu (une modification du réglage), jamais orange (ce n'est pas un souci).
  function puceParts(report) {
    const mode = report.mode, n = report.count;
    if (report.pending && !n) return { label: 'Négatifs : lecture…', amount: '', title: 'Les dépenses sont en cours de lecture.', set: false, mode };
    const label = !n ? 'Négatifs : aucun'
      : mode === 'a-part' ? `${plural(n, 'négatif', 'négatifs')} à part`
        : mode === 'inclus' ? `${plural(n, 'négatif', 'négatifs')} inclus`
          : `${plural(n, 'négatif', 'négatifs')} ${n > 1 ? 'écartés' : 'écarté'}`;
    const title = !n ? 'Aucun montant négatif dans les lignes OPE, les dépenses et l\'export UB Invest.'
      : `${plural(n, 'montant négatif', 'montants négatifs')} : ${eur(report.total)}. ${NA() ? NA().MODE_SENTENCES[mode] : ''} Clic : voir et choisir.`;
    return { label, amount: n ? eur(report.total) : '', title, set: mode !== (NA() ? NA().DEFAULT_MODE : 'ecartes'), mode };
  }

  // Le contenu de la puce (même balisage dans le sous-header et dans la légende du contrôle de gestion).
  function puceHtml(report) {
    const part = puceParts(report);
    return `<button type="button" class="neg-chip${part.set ? ' is-set' : ''}" data-subnav-neg aria-haspopup="dialog" aria-expanded="${view.open ? 'true' : 'false'}" title="${esc(part.title)}"><span class="neg-chip-l">${esc(part.label)}</span>${part.amount ? ` <b class="neg-chip-a">${esc(part.amount)}</b>` : ''}</button>`;
  }

  const yearText = year => (year ? String(year) : '—');
  // Les lignes du détail : source, N° OPE (cliquable quand la ligne OPE existe), année, colonne, montant.
  function listHtml(report, opts) {
    const rows = report.list, shown = opts.more ? rows : rows.slice(0, VISIBLE_ROWS);
    const body = shown.map(item => {
      const known = opts.knownOpe && opts.knownOpe(item.ope);
      const ope = item.ope ? (known ? `<button type="button" class="neg-ref" data-neg-ope="${esc(item.ope)}" title="Ouvrir la ligne OPE">${esc(item.ope)}</button>` : esc(item.ope)) : '<span class="neg-none">sans N° OPE</span>';
      return `<tr><td>${esc(item.sourceLabel)}</td><td>${ope}</td><td>${yearText(item.year)}</td><td>${esc(item.label)}</td><td class="neg-r">${esc(eur(item.amount))}</td></tr>`;
    }).join('');
    const rest = rows.length - VISIBLE_ROWS;
    const more = rest > 0 ? `<button type="button" class="neg-more" data-neg-more>${opts.more ? 'Voir moins' : `Voir les ${rest} autres`}</button>` : '';
    return `<table class="neg-t neg-list"><thead><tr><th>Table</th><th>N° OPE</th><th>Année</th><th>Détail</th><th class="neg-r">Montant</th></tr></thead><tbody>${body}</tbody></table>${more}`;
  }

  // Le panneau entier. `opts` : { more, knownOpe(code) }.
  function html(report, opts) {
    const N = NA(), mode = report.mode, options = opts || {};
    const modes = N.MODES.map(id => `<button type="button" class="subnav-btn${id === mode ? ' is-active' : ''}" data-neg-mode="${id}" aria-pressed="${id === mode}">${esc(N.MODE_LABELS[id])}</button>`).join('');
    const summary = report.count
      ? `<table class="neg-t"><thead><tr><th>Table lue</th><th class="neg-r">Montants</th><th class="neg-r">Total</th></tr></thead><tbody>${report.bySource.map(item => `<tr><td>${esc(item.label)}</td><td class="neg-r">${item.count}</td><td class="neg-r">${esc(eur(item.total))}</td></tr>`).join('')}<tr class="neg-sum"><td>Total</td><td class="neg-r">${report.count}</td><td class="neg-r">${esc(eur(report.total))}</td></tr></tbody></table>`
      : '<p class="neg-empty">Aucun montant négatif dans les lignes OPE, les dépenses et l\'export UB Invest.</p>';
    const detail = report.count && mode !== 'ecartes' ? listHtml(report, options) : '';
    const hint = report.count && mode === 'ecartes' ? '<p class="neg-hint"><button type="button" class="neg-more" data-neg-mode="a-part">Afficher à part</button></p>' : '';
    return `<div class="neg-head"><strong>Montants négatifs</strong><button type="button" class="neg-x" data-neg-close aria-label="Fermer">×</button></div>`
      + `<div class="neg-modes" role="group" aria-label="Traitement des montants négatifs">${modes}</div>`
      + `<p class="neg-sentence">${esc(N.MODE_SENTENCES[mode])}</p>${summary}${hint}${detail}`;
  }

  // --- Dans la page ---------------------------------------------------------------------------------------
  const reportNow = () => (page() && page().negativesReport ? page().negativesReport() : { mode: NA() ? NA().mode() : 'ecartes', count: 0, total: 0, bySource: [], list: [] });
  function knownOpe(code) {
    const key = global.DashboardLogic ? global.DashboardLogic.opeKey(code) : String(code);
    const table = (global.CoreState && global.CoreState.getTable('Lignes_OPE')) || [];
    return !!key && table.some(row => global.DashboardLogic.opeKey(row.N_OPE) === key);
  }
  function ligneIdOf(code) {
    const key = global.DashboardLogic.opeKey(code), table = (global.CoreState && global.CoreState.getTable('Lignes_OPE')) || [];
    const row = table.find(item => global.DashboardLogic.opeKey(item.N_OPE) === key);
    return row ? Number(row.id) : 0;
  }
  function host() {
    let el = document.getElementById(PANEL_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = PANEL_ID; el.className = 'neg-panel'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Montants négatifs'); el.hidden = true;
      document.body.appendChild(el);
    }
    return el;
  }
  const anchor = () => Array.from(document.querySelectorAll('[data-subnav-neg]')).find(el => el.offsetParent !== null) || null;
  function place(el) {
    const a = anchor();
    const rect = a ? a.getBoundingClientRect() : { bottom: 96, right: window.innerWidth - 24 };
    el.style.top = `${Math.round(rect.bottom + 6)}px`;
    el.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
  }
  function render() {
    const el = host();
    if (!view.open) { el.hidden = true; return; }
    el.innerHTML = html(reportNow(), { more: view.more, knownOpe });
    el.hidden = false;
    place(el);
  }
  function open() { view.open = true; render(); refreshChips(); }
  function close() { if (!view.open) return false; view.open = false; view.more = false; render(); refreshChips(); return true; }
  const toggle = () => { if (view.open) close(); else open(); };
  const isOpen = () => view.open;
  // Redessine les puces (sous-header, légende du contrôle) et le panneau s'il est ouvert.
  function refreshChips() {
    const report = reportNow();
    document.querySelectorAll('.subnav-neg').forEach(group => { group.innerHTML = puceHtml(report); });
  }
  function refresh() { refreshChips(); if (view.open) render(); }

  function setMode(mode) {
    const done = global.SubNav && global.SubNav.setNegatifs ? global.SubNav.setNegatifs(mode) : (page() && page().setNegatifs ? page().setNegatifs(mode) : false);
    refresh();
    return done;
  }

  let wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    document.addEventListener('click', event => {
      const target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      if (target.closest('[data-subnav-neg]')) { toggle(); return; }
      const mode = target.closest('[data-neg-mode]');
      if (mode) { setMode(mode.getAttribute('data-neg-mode')); return; }
      if (target.closest('[data-neg-close]')) { close(); return; }
      if (target.closest('[data-neg-more]')) { view.more = !view.more; render(); return; }
      const ope = target.closest('[data-neg-ope]');
      if (ope) { const id = ligneIdOf(ope.getAttribute('data-neg-ope')); if (id && typeof global.openEditOpeModal === 'function') global.openEditOpeModal(id, () => refresh()); return; }
      if (view.open && !target.closest(`#${PANEL_ID}`)) close();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && view.open && !event.defaultPrevented && !(global.EscapeClose && global.EscapeClose.topModal && global.EscapeClose.topModal())) { event.preventDefault(); close(); }
    });
    window.addEventListener('resize', () => { if (view.open) place(host()); });
    if (global.NegativeAmounts) global.NegativeAmounts.onChange(() => refresh());
    refresh();
  }

  global.NegativePanel = { PANEL_ID, VISIBLE_ROWS, puceParts, puceHtml, html, listHtml, render, open, close, toggle, isOpen, refresh, refreshChips, setMode, wire, state: view };
})(window);
