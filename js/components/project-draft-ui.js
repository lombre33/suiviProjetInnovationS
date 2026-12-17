/**
 * Brouillon et droits dans la fenêtre « Créer un projet » (demande d'Antoine du 15/12/2026).
 *
 * Trois pièces dans l'en-tête de la fenêtre (aucune ligne de plus : elles se rangent à droite du titre, à gauche de la croix) :
 *  - l'état du brouillon (« ✓ Brouillon enregistré », « Brouillon local », « Brouillon non gardé ») : la saisie est gardée au fil de l'eau, sans geste (js/core/drafts.js) ;
 *  - « Brouillons N » : le menu pour les retrouver et les reprendre (un clic), ou les supprimer (annulable sur la ligne) ;
 *  - « N droits manquants » : ce que Grist a déjà refusé à ce compte (js/core/rights.js), dit AVANT la saisie ; chaque ligne a son bouton, et « Copier la demande » écrit le message
 *    à envoyer à la personne qui gère les droits.
 * Et, quand l'enregistrement échoue, les boutons du message d'erreur (« Réessayer », « Copier la demande », « Voir les droits ») : aucun refus sans geste qui règle le problème.
 *
 * Menus : `aria-haspopup` + `aria-expanded`, fermés par un clic ailleurs (écoute sur le document, en capture) et par Échap (règle d'Antoine du 10/12/2026).
 * API : mount(m, hooks) → { begin, schedule, flushNow, safeToClose, consumed, refused, failureActions, refresh, key }. hooks : { snapshot(), title(snapshot), mode(), pick(item) }.
 */
(function (global) {
  'use strict';

  const settings = { autosaveMs: 300 };   // la frappe s'arrête : on compare, puis le navigateur garde (synchrone) et Grist suit (CoreDrafts.config.debounceMs)
  const D = () => global.CoreDrafts, R = () => global.CoreRights, A = () => global.CoreAccess;
  const esc = value => (global.CoreUtils && global.CoreUtils.escapeHtml ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  // « 15/12 à 10:41 » (l'année seulement si ce n'est pas l'année en cours) : même format que les droits.
  const when = at => (R() && R().formatAt ? R().formatAt(at) : '');

  function copyText(value) {
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') return global.navigator.clipboard.writeText(value).then(() => true, () => legacyCopy(value));
    } catch (err) { /* repli ci-dessous */ }
    return Promise.resolve(legacyCopy(value));
  }
  function legacyCopy(value) {
    try {
      const area = document.createElement('textarea');
      area.value = value; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(area); area.select();
      const ok = document.execCommand && document.execCommand('copy');
      area.remove();
      return !!ok;
    } catch (err) { return false; }
  }
  const toast = (message, isError) => { if (global.CoreUtils && global.CoreUtils.showToast) global.CoreUtils.showToast(message, !!isError); };

  // Un menu ancré à un bouton : ouvre / ferme, clic ailleurs et Échap le ferment (écoute sur le document tant qu'il est ouvert).
  function popover(button, panel, onOpen) {
    let open = false;
    const onDocClick = event => { if (!panel.contains(event.target) && !button.contains(event.target)) close(); };
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); button.focus(); } };
    function close() {
      if (!open) return;
      open = false; panel.hidden = true; button.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDocClick, true); document.removeEventListener('keydown', onKey, true);
    }
    function show() {
      if (open) return;
      open = true; panel.hidden = false; button.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDocClick, true); document.addEventListener('keydown', onKey, true);
      if (onOpen) onOpen();
    }
    button.addEventListener('click', event => { event.preventDefault(); if (open) close(); else show(); });
    return { close, show, isOpen: () => open };
  }

  function mount(m, hooks) {
    const head = m.querySelector('[data-cp-head-tools]');
    if (!head) return null;
    head.innerHTML =
      `<button type="button" class="cp-chip" data-cp-draft-state hidden></button>` +
      `<span class="cp-chip-wrap"><button type="button" class="cp-chip" data-cp-drafts aria-haspopup="menu" aria-expanded="false" hidden></button><div class="cp-pop" data-cp-drafts-pop role="menu" aria-label="Brouillons" hidden></div></span>` +
      `<span class="cp-chip-wrap"><button type="button" class="cp-chip is-warn" data-cp-rights aria-haspopup="dialog" aria-expanded="false" hidden></button><div class="cp-pop cp-pop-rights" data-cp-rights-pop role="dialog" aria-label="Droits manquants" hidden></div></span>`;
    const stateBtn = head.querySelector('[data-cp-draft-state]');
    const draftsBtn = head.querySelector('[data-cp-drafts]'), draftsPop = head.querySelector('[data-cp-drafts-pop]');
    const rightsBtn = head.querySelector('[data-cp-rights]'), rightsPop = head.querySelector('[data-cp-rights-pop]');

    const ctl = { key: null, baseline: '', last: '', timer: null, mode: 'create', count: 0, dirty: false, finished: false, removed: new Map() };
    const isCreate = () => ctl.mode === 'create';

    // --- Enregistrement au fil de l'eau ---------------------------------------------------------------------------------------------------------------
    function check() {
      if (!isCreate() || !D() || ctl.finished) return;   // fini : le projet est créé, sa saisie n'est plus un brouillon
      let snap;
      try { snap = hooks.snapshot(); } catch (err) { return; }
      if (!snap) return;
      const json = JSON.stringify(snap);
      if (json === ctl.last) return;
      if (!ctl.key && json === ctl.baseline) return;   // rien de saisi : une fiche qu'on ouvre et referme ne laisse aucun brouillon
      if (!ctl.key) ctl.key = D().newKey();
      ctl.last = json; ctl.dirty = true;
      D().save(ctl.key, { titre: hooks.title(snap), donnees: json, refus: '' });
      paintState(); refreshCount();
    }
    function schedule() {
      if (!isCreate()) return;
      clearTimeout(ctl.timer);
      ctl.timer = setTimeout(check, settings.autosaveMs);
    }
    function flushNow() {
      clearTimeout(ctl.timer); ctl.timer = null;
      check();
      return D() ? D().flush() : Promise.resolve();
    }

    // --- État du brouillon courant --------------------------------------------------------------------------------------------------------------------
    function paintState() {
      const st = isCreate() && ctl.key && D() ? D().status(ctl.key) : null;
      stateBtn.hidden = !st;
      if (!st) return;
      const text = { grist: '✓ Brouillon enregistré', pending: 'Enregistrement…', local: 'Brouillon local', none: 'Brouillon non gardé' }[st.where] || '';
      stateBtn.textContent = text;
      stateBtn.className = `cp-chip${st.where === 'grist' ? ' is-ok' : ''}${st.where === 'none' ? ' is-warn' : ''}`;
      const tips = {
        grist: 'Gardé dans Grist et dans ce navigateur : vous le retrouvez depuis n\'importe quel ordinateur, dans « Brouillons ».',
        pending: 'Enregistrement du brouillon…',
        local: `Gardé dans ce navigateur seulement : ${st.reason || 'Grist n\'a pas encore enregistré le brouillon'}. Cliquer pour réessayer dans Grist.`,
        none: `Le brouillon n'est gardé nulle part : ${st.reason || 'le navigateur refuse le stockage'}. Cliquer pour réessayer.`
      };
      stateBtn.title = tips[st.where] || '';
      stateBtn.setAttribute('aria-label', tips[st.where] || text);
      // Seuls les états « local » et « non gardé » proposent quelque chose (réessayer) : « Enregistré » et « Enregistrement » n'ont rien à régler.
      stateBtn.dataset.retry = st.where === 'local' || st.where === 'none' ? '1' : '';
    }
    stateBtn.addEventListener('click', () => { if (stateBtn.dataset.retry && D()) { toast('Nouvel essai dans Grist…'); D().retryRemote(); } });

    // --- Menu « Brouillons » --------------------------------------------------------------------------------------------------------------------------
    async function refreshCount() {
      if (!D()) return;
      ctl.count = D().count();
      paintDraftsButton();
      try {
        const all = await D().list();
        ctl.count = all.length;
      } catch (err) { /* le décompte du navigateur reste */ }
      paintDraftsButton();
      if (draftsMenu.isOpen()) renderDrafts();
    }
    function paintDraftsButton() {
      const show = isCreate() && ctl.count > 0;
      draftsBtn.hidden = !show;
      draftsBtn.textContent = `Brouillons ${ctl.count}`;
      draftsBtn.title = 'Retrouver, reprendre ou supprimer un brouillon';
      if (!show && draftsMenu && draftsMenu.isOpen()) draftsMenu.close();
    }
    async function renderDrafts() {
      const all = D() ? await D().list() : [];
      draftsPop.textContent = '';
      all.forEach(item => {
        const row = document.createElement('div');
        row.className = 'cp-pop-row'; row.dataset.draft = item.cle; row.setAttribute('role', 'none');
        const current = item.cle === ctl.key;
        const name = item.titre || 'Sans nom';
        row.innerHTML = `<span class="cp-pop-main"><strong title="${esc(name)}">${esc(name)}</strong><small>${esc(when(item.modifie))}${item.refus ? ' · refusé' : ''}</small></span>` +
          (current ? '<span class="cp-pop-note">En cours</span>' : `<button type="button" class="cp-pop-btn" data-draft-open role="menuitem">Reprendre</button>`) +
          `<button type="button" class="cp-pop-x" data-draft-del aria-label="Supprimer le brouillon ${esc(name)}" title="Supprimer le brouillon">×</button>`;
        if (item.refus) row.querySelector('small').title = item.refus;
        draftsPop.appendChild(row);
      });
      ctl.removed.forEach((item, cle) => {
        if (all.some(entry => entry.cle === cle)) return;
        const row = document.createElement('div');
        row.className = 'cp-pop-row is-removed'; row.dataset.draft = cle;
        row.innerHTML = `<span class="cp-pop-main"><strong>${esc(item.titre || 'Sans nom')}</strong><small>Supprimé</small></span><button type="button" class="cp-pop-btn" data-draft-undo>Annuler</button>`;
        draftsPop.appendChild(row);
      });
      if (!draftsPop.children.length) draftsPop.innerHTML = '<p class="cp-pop-empty">Aucun brouillon.</p>';
    }
    const draftsMenu = popover(draftsBtn, draftsPop, () => { ctl.removed.clear(); renderDrafts(); });
    draftsPop.addEventListener('click', async event => {
      const row = event.target.closest('[data-draft]');
      if (!row || !D()) return;
      const cle = row.dataset.draft;
      if (event.target.closest('[data-draft-open]')) {
        await flushNow();
        const item = D().get(cle);
        draftsMenu.close();
        if (item && hooks.pick) hooks.pick(item);
      } else if (event.target.closest('[data-draft-del]')) {
        const item = D().get(cle);
        const wasCurrent = cle === ctl.key;
        if (wasCurrent) { ctl.key = null; ctl.baseline = ctl.last; }   // la saisie reste à l'écran ; elle ne refera un brouillon qu'au prochain changement
        if (item) ctl.removed.set(cle, Object.assign({}, item, { wasCurrent }));
        await D().remove(cle);
        paintState(); await refreshCount(); renderDrafts();
      } else if (event.target.closest('[data-draft-undo]')) {
        const item = ctl.removed.get(cle);
        ctl.removed.delete(cle);
        if (item) { const { wasCurrent, ...plain } = item; D().restore(plain); if (wasCurrent) ctl.key = cle; }
        paintState(); await refreshCount(); renderDrafts();
      }
    });

    // --- Menu « Droits manquants » --------------------------------------------------------------------------------------------------------------------
    function paintRights() {
      const rows = isCreate() && R() ? R().rows() : [];
      rightsBtn.hidden = !rows.length;
      if (rows.length) {
        rightsBtn.textContent = `${plural(rows.length, 'droit manquant', 'droits manquants')}`;
        rightsBtn.title = 'Ce que Grist a déjà refusé à votre compte : à régler avant de saisir';
      } else if (rightsMenu && rightsMenu.isOpen()) rightsMenu.close();
      if (rightsMenu && rightsMenu.isOpen()) renderRights();
    }
    function renderRights() {
      const rows = R() ? R().rows() : [];
      rightsPop.textContent = '';
      const title = document.createElement('div');
      title.className = 'cp-pop-title'; title.textContent = 'Droits manquants';
      rightsPop.appendChild(title);
      rows.forEach(item => {
        const row = document.createElement('div');
        row.className = 'cp-pop-row'; row.dataset.right = item.id;
        const detail = item.state === 'refused' ? `Refusé par Grist${item.at ? ` · ${when(item.at)}` : ''}` : 'Illisible avec votre compte';
        row.innerHTML = `<span class="cp-pop-mark" aria-hidden="true">✕</span><span class="cp-pop-main"><strong>${esc(item.label)}</strong><small>${esc(detail)}</small></span>` +
          (item.state === 'refused' ? '<button type="button" class="cp-pop-btn" data-right-ok title="Les droits ont été corrigés : oublier ce refus (le prochain enregistrement le vérifiera)">Droit obtenu</button>' : '<button type="button" class="cp-pop-btn" data-right-reread>Relire</button>');
        rightsPop.appendChild(row);
      });
      const foot = document.createElement('div');
      foot.className = 'cp-pop-foot';
      foot.innerHTML = '<button type="button" class="cp-pop-btn is-primary" data-right-copy>Copier la demande</button><button type="button" class="cp-pop-btn" data-right-see>Voir les droits</button>';
      rightsPop.appendChild(foot);
    }
    const rightsMenu = popover(rightsBtn, rightsPop, renderRights);
    rightsPop.addEventListener('click', async event => {
      if (!R()) return;
      const row = event.target.closest('[data-right]');
      if (event.target.closest('[data-right-ok]') && row) { R().forget(row.dataset.right); toast('Refus oublié : le prochain enregistrement vérifiera le droit.'); }
      else if (event.target.closest('[data-right-reread]') && row) {
        const table = row.dataset.right.split('|')[0];
        try { if (global.CoreGrist && global.CoreGrist.getTable) await global.CoreGrist.getTable(table); } catch (err) { /* l'état de lecture dit pourquoi */ }
        if (A() && typeof A().flush === 'function') A().flush();
        paintRights();
      } else if (event.target.closest('[data-right-copy]')) {
        const ok = await copyText(R().requestText());
        toast(ok ? 'Demande copiée : collez-la dans un message à la personne qui gère les droits.' : 'Copie impossible : sélectionnez le texte à la main.', !ok);
      } else if (event.target.closest('[data-right-see]')) { rightsMenu.close(); if (A()) A().openPanel(); }
    });
    if (R()) R().subscribe(paintRights);
    if (A() && typeof A().onChange === 'function') A().onChange(() => { if (m.classList.contains('cp-hidden')) return; paintRights(); });
    if (D()) D().onChange(event => { if (m.classList.contains('cp-hidden')) return; if (event.type === 'status' || event.type === 'saved') paintState(); });

    // --- Saisie : tout geste dans la fenêtre relance la comparaison ------------------------------------------------------------------------------------
    ['input', 'change', 'click', 'focusout'].forEach(type => m.addEventListener(type, event => {
      if (event.target && event.target.closest && event.target.closest('[data-cp-head-tools]')) return;   // les menus de l'en-tête ne sont pas une saisie
      schedule();
    }, true));
    // La fenêtre se referme (croix, Annuler, Échap, enregistrement) : ce qui attend est envoyé, et la personne est prévenue que sa saisie est gardée.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(() => {
        if (!m.classList.contains('cp-hidden')) return;
        draftsMenu.close(); rightsMenu.close();
        const kept = isCreate() && ctl.key && ctl.dirty;
        flushNow();
        if (kept) toast('Brouillon gardé : retrouvez-le dans « Brouillons » (Créer un projet).');
        ctl.key = null; ctl.dirty = false;
      }).observe(m, { attributes: true, attributeFilter: ['class'] });
    }

    // --- Cycle de la fenêtre --------------------------------------------------------------------------------------------------------------------------
    // À la fin de open() : la fiche est dans son état de départ (défauts, brouillon repris ou projet à modifier) ; tout écart avec cet état est une saisie.
    function begin(options) {
      clearTimeout(ctl.timer);
      ctl.mode = options && options.mode === 'edit' ? 'edit' : 'create';
      ctl.removed.clear(); ctl.dirty = false; ctl.finished = false;
      draftsMenu.close(); rightsMenu.close();
      let snap = null;
      try { snap = hooks.snapshot(); } catch (err) { snap = null; }
      ctl.baseline = snap ? JSON.stringify(snap) : '';
      ctl.last = ctl.baseline;
      ctl.key = options && options.draft ? options.draft.cle : null;
      paintState(); paintRights();
      ctl.count = D() && isCreate() ? D().count() : 0;
      paintDraftsButton();
      if (isCreate()) refreshCount();
    }
    // Fermer la fenêtre perd-elle quelque chose ? Non si rien n'est saisi par rapport au départ, ou si la saisie est gardée en brouillon (navigateur ou Grist) ; oui si le
    // brouillon ne peut être gardé nulle part. Lu par la base commune des fenêtres (window-guard.js) avant de poser « Abandonner la saisie ? ».
    function safeToClose() {
      if (!isCreate() || !D() || ctl.finished) return false;
      let snap;
      try { snap = hooks.snapshot(); } catch (err) { return false; }
      if (!snap) return false;
      check();
      if (!ctl.key) return JSON.stringify(snap) === ctl.baseline;
      const st = D().status(ctl.key);
      return !!st && st.where !== 'none';
    }
    // Le projet est créé : le brouillon a fait son travail.
    function consumed() {
      clearTimeout(ctl.timer); ctl.timer = null;
      const key = ctl.key;
      ctl.key = null; ctl.dirty = false; ctl.finished = true;
      if (key && D()) D().remove(key);
    }
    // L'enregistrement a été refusé : le brouillon garde la raison (visible dans la table de Grist pour la personne qui gère les droits).
    function refused(err) {
      if (!isCreate() || !D() || ctl.finished) return;
      check();
      if (!ctl.key) { ctl.key = D().newKey(); ctl.last = ''; check(); }
      if (ctl.key) { let why = ''; try { why = A() ? A().explain(err, {}).headline : String((err && err.message) || err || ''); } catch (e) { why = String((err && err.message) || ''); } D().save(ctl.key, { refus: why }); }
      paintState(); refreshCount();
    }

    // Les boutons du message d'erreur d'enregistrement : jamais un refus sans geste qui règle le problème. « Réessayer » toujours ; un refus de droits ajoute la demande à copier et le détail.
    function failureActions(box, err, retry) {
      if (!box) return;
      const denial = !!(A() && err && A().isDenial(A().classify(err).kind));
      const wrap = document.createElement('div');
      wrap.className = 'cp-error-actions';
      const kept = isCreate() && ctl.key && D() && D().get(ctl.key);
      if (kept) { const note = document.createElement('span'); note.className = 'cp-error-note'; note.textContent = 'Votre saisie est gardée en brouillon.'; wrap.appendChild(note); }
      const add = (label, attr, handler, primary) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = `cp-pop-btn${primary ? ' is-primary' : ''}`; b.setAttribute(attr, ''); b.textContent = label; b.addEventListener('click', handler);
        wrap.appendChild(b);
        return b;
      };
      add('Réessayer', 'data-cp-retry', () => { wrap.remove(); retry(); }, true);
      if (denial && R()) {
        add('Copier la demande', 'data-cp-copy-request', async () => {
          const items = R().fromError(err).concat(R().rows().filter(row => !R().fromError(err).some(own => own.request === row.request)));
          const ok = await copyText(R().requestText(items));
          toast(ok ? 'Demande copiée : collez-la dans un message à la personne qui gère les droits.' : 'Copie impossible : sélectionnez le texte à la main.', !ok);
        });
        add('Voir les droits', 'data-cp-see-rights', () => { if (A()) A().openPanel(); });
      }
      box.appendChild(wrap);
    }

    return { begin, schedule, flushNow, safeToClose, consumed, refused, failureActions, refresh: () => { paintState(); paintRights(); refreshCount(); }, key: () => ctl.key, state: ctl };
  }

  global.ProjectDraftUi = { mount, settings };
})(window);
