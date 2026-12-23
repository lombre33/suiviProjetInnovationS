/**
 * Copier en un geste un N° OPE, un montant ou un acronyme de projet, partout dans le widget (Antoine, 10/12/2026 : « j'ai besoin de pouvoir copier-coller facilement les
 * numéros d'OPE, les montants et les acronymes »).
 *
 * Pourquoi la sélection à la souris ne suffit pas : un N° OPE ou un acronyme est un BOUTON qui ouvre une fiche (règle permanente du 07/12) et un navigateur ne laisse pas
 * sélectionner le texte d'un bouton ; un double-clic ne prend de toute façon qu'un morceau de « OPE-2024-0609 » (le tiret coupe le mot) et un montant est découpé par ses espaces.
 *
 * Ce qui est fait : UNE seule puce « copier » partagée par tout le widget (un seul élément dans la page, aucun ajout dans les tableaux, aucune ligne qui grandit, rien d'affiché au repos).
 * Elle apparaît à côté de la valeur survolée, au bout d'un instant, et copie sa valeur exacte ; pas de puce quand on ne fait que traverser un tableau.
 * Aussi : Ctrl+C pendant qu'on survole une valeur, sans rien sélectionner, copie cette valeur. Un texte sélectionné à la souris se copie comme toujours (rien n'est changé).
 *
 * Ce qui est copiable est reconnu à ce que la valeur EST, pas à la page qui l'affiche (une page nouvelle en profite sans rien faire) :
 *  - un N° OPE (« OPE-2024-0609 ») : copié tel quel ;
 *  - un montant exact (« 15 372 € », « −33 550 », « 8 007 813,96 € ») : copié en nombre (« 15372 », « -33550 », « 8007813,96 ») pour se coller dans un tableur ou une cellule Grist ;
 *    un montant arrondi (« 0,7 M€ », « 518 k€ ») ne se copie pas (ce n'est pas le montant), pas plus qu'un nombre sans espace de milliers ni « € » (année, compte) ;
 *  - un acronyme de projet : tout bouton/lien qui ouvre la fiche d'un projet (`PROJECT_REFS`), sans l'étiquette de type (« · Prolongation ») ;
 *  - ce qu'une page désigne elle-même : `data-copy="valeur"` sur l'élément (sa valeur) ; `data-no-copy` sur lui ou un parent (jamais de puce).
 * Jamais dans un champ de saisie (on y sélectionne et copie comme d'habitude).
 *
 * Si le navigateur refuse l'écriture dans le presse-papiers (widget dans un cadre sans autorisation), la valeur est SÉLECTIONNÉE et la puce dit « Ctrl+C pour copier » : jamais d'impasse.
 *
 * API : targetOf(node), parseAmount(text), acronymOf(text), copyText(text), show(hit), hide(), state(), config ({ delay, feedback }), PROJECT_REFS, EXCLUDE.
 */
(function (global) {
  'use strict';

  const SP = '[ \\u00a0\\u202f]';          // espace, insécable, insécable fine : les séparateurs de milliers que le widget écrit
  const SIGN = '(?:[−–\\-]|\\+)?';           // moins typographique (U+2212), demi-cadratin, trait d'union, plus
  const EURO_AMOUNT = new RegExp(`^${SIGN} ?\\d+(?:${SP}\\d{3})*(?:,\\d{1,2})?${SP}?€$`);
  const GROUPED_AMOUNT = new RegExp(`^${SIGN} ?\\d{1,3}(?:${SP}\\d{3})+(?:,\\d{1,2})?$`);
  const OPE_NUMBER = /^OPE-\d{4}-[0-9A-Za-z_-]{1,16}$/;

  // Les boutons et liens qui ouvrent la fiche d'un projet : leur texte est son acronyme (jamais le titre : règle du 07/12).
  const PROJECT_REFS = '[data-open-project], [data-db-open-project], [data-cg-project], [data-ih-open-project], [data-opg-project], [data-ih-sv-proj], [data-fv-project]';
  // Ce qui n'a jamais de puce : champs de saisie, la puce elle-même, ce qu'une page exclut (`data-no-copy`), les dessins.
  const EXCLUDE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], [data-no-copy], .copy-chip, svg, script, style';
  // On cherche la valeur sur l'élément survolé et ses trois parents, sans traverser une cellule ou une ligne : la valeur d'une autre colonne n'est pas la sienne.
  const BOUNDARY = /^(?:TD|TH|TR|TABLE|THEAD|TBODY|LI|UL|OL|SECTION|ARTICLE|MAIN|ASIDE|HEADER|FOOTER|NAV|FORM|DIALOG)$/;
  const MAX_TEXT = 48;
  const NO_ACRONYM = 'Sans acronyme';   // le texte que les cartes affichent quand le projet n'a pas d'acronyme : rien à copier

  const config = { delay: 220, feedback: 1300, grace: 160 };

  const clean = value => String(value == null ? '' : value).replace(/[\s  ]+/g, ' ').trim();

  // « −33 550 » → « -33550 » ; « 8 007 813,96 € » → « 8007813,96 » ; autre chose → null.
  function parseAmount(text) {
    const t = clean(text);
    if (!t || t.length > MAX_TEXT || !(EURO_AMOUNT.test(t) || GROUPED_AMOUNT.test(t))) return null;
    const negative = /^[−–-]/.test(t);
    const digits = t.replace(/[^\d,]/g, '');
    return (negative ? '-' : '') + digits;
  }

  // L'acronyme d'un libellé de projet : sans l'étiquette de type que certaines listes ajoutent (« INNOVX · Prolongation » → « INNOVX »).
  function acronymOf(text) {
    let label = clean(text);
    const PT = global.CoreProjectType;
    if (PT && label.includes(' · ')) {
      const tags = [PT.TAG_INITIAL, PT.TAG_CHECK].concat(Object.values(PT.LABELS || {}), Object.values(PT.DERIVED || {}).filter(item => typeof item === 'string')).filter(item => typeof item === 'string' && item);
      const tag = tags.find(item => label.endsWith(` · ${item}`));
      if (tag) label = label.slice(0, label.length - tag.length - 3).trim();
    }
    return label;
  }

  // L'acronyme écrit dans un bouton de projet : le bouton d'une carte porte aussi le nom du porteur, l'étiquette de type… on ne prend que le nom (`.project-acronym` quand il existe),
  // jamais le texte d'une pastille (`small`, `.type-tag`) ni d'une icône.
  function projectLabel(el) {
    const root = el.querySelector('.project-acronym') || el;
    let text = '';
    const walk = node => node.childNodes.forEach(child => {
      if (child.nodeType === 3) text += child.textContent;
      else if (child.nodeType === 1 && !child.matches('small, .type-tag, svg, [aria-hidden="true"]')) walk(child);
    });
    walk(root);
    return { text, anchor: root };
  }

  function valueOf(el) {
    const explicit = el.getAttribute('data-copy');
    if (explicit !== null) return explicit ? { el, anchor: el, value: explicit, kind: 'custom' } : null;
    if (el.matches(PROJECT_REFS)) {
      const label = projectLabel(el), value = acronymOf(label.text);
      return value && value !== NO_ACRONYM ? { el, anchor: label.anchor, value, kind: 'acronym' } : null;
    }
    if (el.childNodes.length > 8 || el.childElementCount > 3) return null;
    const text = clean(el.textContent);
    if (!text || text.length > MAX_TEXT) return null;
    if (OPE_NUMBER.test(text)) return { el, anchor: el, value: text, kind: 'ope' };
    const amount = parseAmount(text);
    return amount === null ? null : { el, anchor: el, value: amount, kind: 'amount' };
  }

  // La valeur copiable à l'endroit du pointeur : { el, value, kind } ou null.
  function targetOf(node) {
    let el = node && node.nodeType === 3 ? node.parentElement : node;
    if (!el || !el.closest || el.closest(EXCLUDE)) return null;
    for (let depth = 0; el && depth < 4; depth += 1, el = el.parentElement) {
      if (el === document.body || el === document.documentElement) return null;
      const hit = valueOf(el);
      if (hit) return hit;
      if (BOUNDARY.test(el.tagName)) return null;
    }
    return null;
  }

  // --- Presse-papiers -------------------------------------------------------------------------------------------------------
  function copyText(value) {
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = value; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(area); area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      area.remove();
      return ok;
    };
    const clip = global.navigator && global.navigator.clipboard;
    if (clip && clip.writeText) { try { return clip.writeText(value).then(() => true, () => fallback()); } catch (err) { return Promise.resolve(fallback()); } }
    return Promise.resolve(fallback());
  }

  // --- La puce --------------------------------------------------------------------------------------------------------------
  let chip = null, hot = null, shown = null, showTimer = 0, hideTimer = 0, doneTimer = 0;

  const ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';

  function ensureChip() {
    if (chip && chip.isConnected) return chip;
    chip = document.createElement('button');
    chip.type = 'button'; chip.className = 'copy-chip'; chip.tabIndex = -1; chip.hidden = true;
    chip.innerHTML = `${ICON}<span class="copy-chip-label" hidden></span>`;
    // Un appui sur la puce ne doit ni déplacer le focus ni défaire une sélection.
    chip.addEventListener('mousedown', event => event.preventDefault());
    chip.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); if (shown) copyShown(); });
    chip.addEventListener('mouseenter', () => { clearTimeout(hideTimer); });
    chip.addEventListener('mouseleave', () => scheduleHide());
    document.body.appendChild(chip);
    return chip;
  }

  function rectsOf(el) {
    // Le texte lui-même (une cellule est plus large que son chiffre) ; à défaut, la boîte de l'élément.
    try {
      const range = document.createRange(); range.selectNodeContents(el);
      const all = range.getClientRects(), box = range.getBoundingClientRect();
      if (box && (box.width || box.height)) return { box, first: all[0] || box };
    } catch (err) { /* repli */ }
    const box = el.getBoundingClientRect();
    return { box, first: box };
  }

  // Ce qu'une puce posée là cacherait : le texte, une icône ou un contrôle d'un AUTRE élément que la valeur survolée. On échantillonne neuf points de la puce ; `elementsFromPoint` donne ce qui s'y trouve.
  const CONTENT = 'svg, img, input, select, textarea, button, a, [role="button"]';
  function coveredBy(rect, hit) {
    const c = chip;
    const inner = { l: rect.left + 1.5, r: rect.right - 1.5, t: rect.top + 1.5, b: rect.bottom - 1.5 };
    if (inner.r <= inner.l || inner.b <= inner.t) return 0;
    const old = c.style.pointerEvents; c.style.pointerEvents = 'none';
    const seen = new Set(); let count = 0;
    const inside = el => el === c || c.contains(el) || hit.el.contains(el) || (hit.anchor && hit.anchor.contains(el)) || el.contains(hit.el);
    for (const x of [inner.l, (inner.l + inner.r) / 2, inner.r]) {
      for (const y of [inner.t, (inner.t + inner.b) / 2, inner.b]) {
        document.elementsFromPoint(x, y).forEach(el => {
          if (seen.has(el) || inside(el)) return;
          seen.add(el);
          if (el.matches(CONTENT)) { count += 1; return; }
          el.childNodes.forEach(node => {
            if (node.nodeType !== 3 || !node.textContent.trim()) return;
            const range = document.createRange(); range.selectNodeContents(node);
            for (const q of range.getClientRects()) if (q.right > inner.l && q.left < inner.r && q.bottom > inner.t && q.top < inner.b) { count += 1; return; }
          });
        });
      }
    }
    c.style.pointerEvents = old;
    return count;
  }

  // Où poser la puce : l'angle haut-droit de la valeur (à cheval sur la marge de la ligne), sinon à droite, à gauche, sous elle, sur l'autre angle, au bout de sa cellule : le premier endroit qui ne cache rien d'autre (dans
  // « ATELIER ▢ OPE-2024-0001 » une puce à droite de l'acronyme cachait le début du N° OPE ; dans une cellule à deux lignes serrées, l'angle haut-droit cachait la ligne du dessus).
  // Aucun endroit libre : celui qui cache le moins.
  function place(hit) {
    const c = ensureChip();
    const { box, first } = rectsOf(hit.anchor || hit.el);
    const size = c.offsetHeight || 20, width = c.offsetWidth || 20;
    const room = global.innerWidth || document.documentElement.clientWidth || 1100;
    const fit = (left, top) => ({ left: Math.max(4, Math.min(left, room - width - 4)), top: Math.max(2, top) });
    const candidates = {
      above: () => fit(box.right - Math.min(10, width / 2), first.top - size + 3),
      right: () => fit(box.right + 3, first.top + (first.height - size) / 2),
      left: () => fit(box.left - width - 3, first.top + (first.height - size) / 2),
      below: () => fit(box.right - Math.min(10, width / 2), first.bottom - 3),
      aboveLeft: () => fit(box.left - Math.min(10, width / 2), first.top - size + 3),
      belowLeft: () => fit(box.left - Math.min(10, width / 2), first.bottom - 3),
      // Au bout de la cellule : loin de la valeur, mais dans la même ligne et sur du vide.
      cell: () => { const holder = hit.el.closest('td, th, li'); const edge = holder ? holder.getBoundingClientRect().right : box.right + 60; return fit(edge - width - 4, first.top + (first.height - size) / 2); }
    };
    const order = hit.side ? [hit.side] : ['above', 'right', 'left', 'below', 'aboveLeft', 'belowLeft', 'cell'];
    let best = null;
    for (const side of order) {
      const at = candidates[side]();
      const hidden = coveredBy({ left: at.left, top: at.top, right: at.left + width, bottom: at.top + size }, hit);
      if (!best || hidden < best.hidden) best = { side, at, hidden };
      if (hidden === 0) break;
    }
    hit.side = best.side;
    hit.covered = best.hidden;
    c.style.left = `${Math.round(best.at.left)}px`; c.style.top = `${Math.round(best.at.top)}px`;
  }

  function setLabel(text) {
    const label = chip.querySelector('.copy-chip-label');
    label.textContent = text || ''; label.hidden = !text;
    chip.classList.toggle('has-label', !!text);
  }

  function show(hit) {
    clearTimeout(showTimer); clearTimeout(hideTimer); clearTimeout(doneTimer);
    if (!hit || !hit.el.isConnected) return hide();
    const c = ensureChip();
    shown = hit; hot = hit;
    c.classList.remove('is-done', 'is-failed'); setLabel('');
    c.title = `Copier ${hit.kind === 'amount' ? 'le montant' : hit.kind === 'ope' ? 'le N° OPE' : hit.kind === 'acronym' ? 'l\'acronyme' : 'la valeur'} « ${hit.value} » (ou Ctrl+C en le survolant)`;
    c.setAttribute('aria-label', `Copier ${hit.value}`);
    c.hidden = false;
    place(hit);
    c.classList.add('is-on');
  }

  function hide() {
    clearTimeout(showTimer); clearTimeout(hideTimer); clearTimeout(doneTimer);
    shown = null;
    if (chip) { chip.classList.remove('is-on', 'is-done', 'is-failed'); chip.hidden = true; }
  }
  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { hot = null; hide(); }, config.grace);
  }

  function selectContents(el) {
    try { const sel = global.getSelection(); sel.removeAllRanges(); const range = document.createRange(); range.selectNodeContents(el); sel.addRange(range); } catch (err) { /* sans sélection */ }
  }

  async function copyShown() {
    const hit = shown;
    if (!hit) return false;
    const ok = await copyText(hit.value);
    if (!shown || shown !== hit) return ok;
    if (!ok) selectContents(hit.anchor || hit.el);
    chip.classList.add(ok ? 'is-done' : 'is-failed');
    setLabel(ok ? 'Copié' : 'Ctrl+C pour copier');
    place(hit);
    clearTimeout(doneTimer);
    doneTimer = setTimeout(() => { hot = null; hide(); }, ok ? config.feedback : config.feedback * 2);
    return ok;
  }

  // --- Écoutes du document (une seule fois) ---------------------------------------------------------------------------------
  function onOver(event) {
    const target = event.target;
    if (chip && chip.contains(target)) { clearTimeout(hideTimer); return; }
    const hit = targetOf(target);
    if (!hit) { if (hot) scheduleHide(); return; }
    if (hot && hot.el === hit.el) { clearTimeout(hideTimer); return; }
    hot = hit;
    hide();
    if (config.delay <= 0) { show(hit); return; }
    showTimer = setTimeout(() => { if (hot === hit && hit.el.isConnected) show(hit); }, config.delay);
  }
  // Un appui, un défilement, une touche : la puce ne reste pas affichée au-dessus d'une fenêtre qui s'ouvre ou à côté d'une ligne qui bouge.
  function dropOnGesture(event) { if (chip && event.target && chip.contains(event.target)) return; hot = null; hide(); }

  // Ctrl+C sans texte sélectionné, valeur survolée : on copie cette valeur.
  function onCopy(event) {
    if (!hot || !hot.el.isConnected || !event.clipboardData) return;
    const active = document.activeElement;
    if (active && active.matches && active.matches('input, textarea, select, [contenteditable="true"]')) return;
    const selection = global.getSelection ? String(global.getSelection()) : '';
    if (selection.trim()) return;
    event.clipboardData.setData('text/plain', hot.value);
    event.preventDefault();
  }

  document.addEventListener('mouseover', onOver);
  document.addEventListener('mousedown', dropOnGesture, true);
  document.addEventListener('scroll', dropOnGesture, true);
  document.addEventListener('keydown', event => { if (event.key !== 'Control' && event.key !== 'Meta' && event.key !== 'c' && event.key !== 'C') dropOnGesture(event); }, true);
  document.addEventListener('copy', onCopy);
  global.addEventListener('blur', () => { hot = null; hide(); });
  document.documentElement.addEventListener('mouseleave', () => { hot = null; hide(); });

  function state() { return { hot: hot && { value: hot.value, kind: hot.kind }, shown: !!(chip && !chip.hidden && shown), value: shown ? shown.value : null, label: chip ? (chip.querySelector('.copy-chip-label').textContent || '') : '', chip }; }

  global.CoreCopy = { PROJECT_REFS, EXCLUDE, config, parseAmount, acronymOf, targetOf, copyText, show, hide, copyShown, state };
})(window);
