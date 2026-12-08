/* Contrôles génériques de l'écran, injectés dans le VRAI index.html par tests/run-parcours.js (aucune dépendance, aucun test de page en particulier).
 * Un contrôle = une règle de la maison que n'importe quel écran doit respecter, vérifiée sur ce qui est réellement affiché :
 *   texte      : jamais « undefined », « NaN », « [object Object] », « Invalid Date », « null », ni une référence Grist brute (L,3) à l'écran ;
 *   injection  : un titre contenant du HTML s'affiche tel quel, il ne fabrique jamais d'élément ;
 *   masque     : un élément `hidden` n'est jamais affiché (une classe `display:` qui écrase l'attribut) ;
 *   deborde    : rien ne dépasse de la fenêtre à droite ou à gauche (sauf dans une zone qui défile) ;
 *   coupe      : un texte coupé par un `overflow:hidden` porte un title qui le redit (règle « rien de coupé sans title ») ;
 *   grise      : un bouton grisé dit pourquoi (title / aria-label), règle « jamais de bouton grisé sans explication » ;
 *   nom        : un bouton, lien ou champ a un nom accessible ;
 *   id         : aucun identifiant en double dans la page ;
 *   impasse    : un message d'alerte ou de refus (role=alert / alertdialog) propose un bouton ou un lien qui règle le problème (règle d'Antoine, 08/12 : « zéro impasse ») ; un correctif du contrôle de gestion
 *                est « automatique » ou porte un bouton, jamais « à la main » ;
 *                « Compris », « Fermer », « Garder » ne règlent rien ; seuls les messages de saisie d'un formulaire (`allowedAlerts`) s'en passent : le champ est l'action ;
 *   nouvel-onglet : toute entrée de navigation visible (onglet de la barre, entrée du sous-header, onglet ou vue d'une page) est inscrite au registre de js/core/new-tab.js,
 *                donc s'ouvre dans un nouvel onglet au clic molette / Ctrl+clic (règle d'Antoine, 30/11 puis 08/12) : voir __navControls() plus bas ;
 *   liste-projets : jamais une liste de projets (de références cliquables) en texte à la suite dans un même bloc : au plus 2 boutons séparés par une virgule, au-delà « N projets » puis une ligne par projet
 *                (règle d'Antoine, 07/12 puis 08/12 : « le pâté » de la ligne « Sans N° OPE » du rapprochement avec UB Invest) ;
 *   couleur    : pas de vert ni de rouge vif en texte hors liste (code couleur orange / bleu / gris, plus le vert « validé ») ; la liste est donnée par l'appelant (`allowedColors`, `allowedSelector` pour les éléments exemptés : le vert « validé », voir docs/ui-guidelines.md §5).
 */
(function () {
  'use strict';
  const BAD_TEXT = /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|\bInfinity\b|\bnull\b|(^|[\s(])L,\d+|\['L'/;
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION']);

  function visible(el) {
    if (!el || !el.getClientRects || el.getClientRects().length === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function describe(el) {
    if (!el || !el.tagName) return '?';
    const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (text ? ` « ${text} »` : '');
  }
  function hasTitleAbove(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) if (n.getAttribute && (n.getAttribute('title') || n.getAttribute('aria-label'))) return true;
    return false;
  }
  function accessibleName(el) {
    const direct = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
    if (direct) return direct;
    const by = el.getAttribute('aria-labelledby');
    if (by) { const text = by.split(/\s+/).map(id => (document.getElementById(id) || {}).textContent || '').join(' ').trim(); if (text) return text; }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      if (el.id) { const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (label && label.textContent.trim()) return label.textContent.trim(); }
      const wrap = el.closest('label'); if (wrap && wrap.textContent.trim()) return wrap.textContent.trim();
      return (el.getAttribute('placeholder') || '').trim() || (['button', 'submit'].includes(el.type) ? (el.value || '').trim() : '');
    }
    return (el.textContent || '').trim() || (el.querySelector('img[alt]') ? el.querySelector('img[alt]').alt.trim() : '');
  }
  // Une zone qui défile ou coupe : le plus proche ancêtre dont l'overflow horizontal n'est pas « visible ».
  function clipper(el) {
    for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const ox = getComputedStyle(n).overflowX;
      if (ox !== 'visible') return { node: n, mode: ox };
    }
    return null;
  }

  window.__auditDom = function (options) {
    const opts = Object.assign({ allowedColors: null, allowedSelector: null, allowedAlerts: null }, options || {});
    const problems = [];
    // `where` sert à regrouper : sans le texte de l'élément (une même classe en défaut cent fois = un seul problème) ; `sample` garde un exemple lisible.
    const add = (kind, el, detail) => problems.push({ kind, where: describe(el).replace(/ « .*$/, ''), sample: describe(el), detail: (detail || '').replace(/« [^»]{0,80} »/g, '« … »') });
    const W = window.innerWidth;

    // --- texte visible, injection ---
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, el = node.parentElement;
      if (!el || SKIP_TAGS.has(el.tagName) || !visible(el)) continue;
      const text = node.textContent;
      if (!text.trim()) continue;
      const hit = text.match(BAD_TEXT);
      if (hit) add('texte', el, `« ${hit[0].trim()} » dans « ${text.trim().slice(0, 60)} »`);
    }
    document.querySelectorAll('b').forEach(el => { if (['gras', 'X'].includes(el.textContent) && visible(el)) add('injection', el, 'du HTML saisi dans un titre est devenu un élément'); });

    // --- attribut hidden ignoré ---
    document.querySelectorAll('[hidden]').forEach(el => { if (getComputedStyle(el).display !== 'none') add('masque', el, 'hidden mais affiché (display ' + getComputedStyle(el).display + ')'); });

    // --- débordements ---
    const scroller = document.scrollingElement || document.documentElement;
    if (scroller.scrollWidth > W + 1) add('deborde', document.body, `la page défile horizontalement (${scroller.scrollWidth} px pour ${W})`);
    const all = document.body.querySelectorAll('*');
    for (const el of all) {
      if (SKIP_TAGS.has(el.tagName) || el.tagName === 'svg' || el.closest('svg') || !visible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (rect.right > W + 1 || rect.left < -1) {
        const c = clipper(el);
        if (!c) add('deborde', el, `dépasse de la fenêtre (${Math.round(rect.left)} → ${Math.round(rect.right)} pour ${W})`);
        else if (/hidden|clip/.test(c.mode) && c.node.getBoundingClientRect().right <= W + 1) add('coupe', el, `coupé par ${describe(c.node).replace(/ « .*$/, '')} (${Math.round(rect.left)} → ${Math.round(rect.right)} px pour ${W})`);
      }
      const cs = getComputedStyle(el);
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && /hidden|clip/.test(cs.overflowX) && el.clientWidth > 8 && el.scrollWidth > el.clientWidth + 1 && !/sr-only|visually-hidden/.test(el.className)) {
        // Un texte coupé doit se retrouver en entier au survol.
        if (!hasTitleAbove(el)) add('coupe', el, `texte coupé sans title (${el.scrollWidth} px dans ${el.clientWidth})`);
      }
      // Un champ en lecture seule qui montre un texte à copier (formule, code) ne doit jamais le couper à droite : il passe à la ligne (08/12/2026, fenêtre « Formule Grist »).
      if (el.tagName === 'TEXTAREA' && el.readOnly && el.clientWidth > 8 && el.scrollWidth > el.clientWidth + 1) add('coupe', el, `texte à copier coupé à droite (${el.scrollWidth} px dans ${el.clientWidth}) : le champ doit renvoyer à la ligne`);
    }

    // --- boutons grisés, noms accessibles ---
    document.querySelectorAll('button:disabled, input:disabled, select:disabled').forEach(el => { if (visible(el) && !hasTitleAbove(el) && !el.closest('[data-why]')) add('grise', el, 'grisé sans title ni aria-label'); });
    document.querySelectorAll('button, [role=button], a[href], input:not([type=hidden]), select, textarea').forEach(el => {
      if (!visible(el) || accessibleName(el)) return;
      add('nom', el, 'aucun nom accessible (ni texte, ni title, ni aria-label, ni label)');
    });

    // --- impasses : une alerte sans action qui règle le problème ---
    const DISMISS = /^(compris|fermer|ok|garder|annuler|non|×|✕|x)$/i;
    document.querySelectorAll('[role="alert"], [role="alertdialog"]').forEach(el => {
      if (!visible(el) || !(el.textContent || '').trim() || (opts.allowedAlerts && el.matches(opts.allowedAlerts))) return;
      const actions = Array.from(el.querySelectorAll('button, [role=button], a[href], input[type=submit]')).filter(b => visible(b) && !DISMISS.test(accessibleName(b).trim()));
      if (!actions.length) add('impasse', el, 'message sans bouton ni lien qui règle le problème : « ' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70) + ' »');
    });

    // --- correctifs du contrôle de gestion : jamais « à la main », jamais un correctif sans bouton qui agit (Antoine, 08/12/2026 : « le code dit « à la main », c'est si dur à identifier partout et à corriger ? ») ---
    // Seul un correctif « automatique » (l'import le règle à « Écrire ») peut se passer de bouton : la bande « Dans l'import » du dossier porte alors ses boutons.
    document.querySelectorAll('.cg-gap .cg-gf').forEach(cell => {
      if (!visible(cell)) return;
      const tone = cell.querySelector('.cg-fx'), word = tone ? (tone.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (/à la main/i.test(word) || /à la main|manuellement/i.test(cell.textContent || '')) add('impasse', cell, '« à la main » : un correctif a toujours un bouton qui agit (ouvrir la fiche, la ligne OPE, l\'import ou créer)');
      else if (tone && !tone.classList.contains('is-auto') && !cell.querySelector('button, a[href]')) add('impasse', cell, 'correctif « ' + word + ' » sans aucun bouton : « ' + (cell.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70) + ' »');
    });

    // --- une liste de projets en texte : 3 boutons (ou liens) ou plus, séparés par des virgules, dans un même bloc ---
    document.querySelectorAll('td, li, p, div, span, small').forEach(el => {
      if (!visible(el)) return;
      const refs = Array.from(el.children).filter(child => /^(BUTTON|A)$/.test(child.tagName));
      if (refs.length < 3) return;
      const commas = Array.from(el.childNodes).filter(node => node.nodeType === 3 && /^\s*[,;]\s*$/.test(node.textContent)).length;
      if (commas >= 2) add('liste-projets', el, `${refs.length} références cliquables à la suite, séparées par des virgules : « N projets » puis une ligne par projet`);
    });

    // --- identifiants en double ---
    const seen = new Map();
    document.querySelectorAll('[id]').forEach(el => { seen.set(el.id, (seen.get(el.id) || 0) + 1); });
    seen.forEach((count, id) => { if (count > 1) add('id', document.getElementById(id), `id « ${id} » présent ${count} fois`); });

    // --- polices trop petites, couleurs de texte ---
    const colorBy = new Map(), colorEl = new Map();
    const w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w2.nextNode()) {
      const node = w2.currentNode, el = node.parentElement;
      if (!el || SKIP_TAGS.has(el.tagName) || !node.textContent.trim() || !visible(el)) continue;
      if (opts.allowedSelector && el.closest(opts.allowedSelector)) continue;   // exceptions voulues par Antoine (le vert « validé » : coche ✓, 100 % exact, enregistré, prêt)
      const cs = getComputedStyle(el);
      colorBy.set(cs.color, (colorBy.get(cs.color) || 0) + node.textContent.trim().length);
      if (!colorEl.has(cs.color)) colorEl.set(cs.color, el);
    }
    if (opts.allowedColors) {
      colorBy.forEach((chars, color) => {
        const m = color.match(/\d+(\.\d+)?/g); if (!m) return;
        const [r, g, b] = m.map(Number);
        const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
        const hue = d === 0 ? 0 : (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
        const strong = d / (max || 1) > 0.45 && max > 60;
        const green = strong && hue >= 80 && hue <= 170, red = strong && (hue < 14 || hue > 340);
        if ((green || red) && !opts.allowedColors.includes(color)) add('couleur', colorEl.get(color), `texte ${green ? 'vert' : 'rouge'} ${color}`);
      });
    }
    return problems;
  };

  // Entrées de navigation affichées : tout ce qui change de page ou d'onglet. Repérées par ce qu'elles SONT, pas par le registre qu'elles devraient
  // figurer dans : barre (.nav-btn), sous-header (data-subnav), role="tab", une classe « …-tab », un attribut data-…-tab / data-…-view. Hors
  // fenêtres (fiche projet, diagnostic, aide : une fenêtre n'est pas une page). `registered` = js/core/new-tab.js sait où mène l'élément.
  window.__navControls = function () {
    const NT = window.NewTab;
    const windows = (NT && NT.WINDOW_SELECTOR) || '.cp-modal, [role=dialog]';
    const isTab = el => {
      if (el.matches('.nav-btn[data-view], [data-subnav], [role="tab"]')) return true;
      if ((el.getAttribute('class') || '').split(/\s+/).some(c => /(^|-)tab$/.test(c))) return true;
      // data-…-tab : un onglet ; data-…-view : un onglet seulement s'il marque l'élément en cours (aria-selected / aria-pressed) — « data-access-view » de la pastille ⚠ nomme une page, ne la change pas.
      const marked = el.hasAttribute('aria-selected') || el.hasAttribute('aria-pressed');
      return Array.from(el.attributes).some(a => /^data-.+-tab$/.test(a.name) || (marked && /^data-.+-view$/.test(a.name)));
    };
    document.querySelectorAll('[data-nt]').forEach(el => el.removeAttribute('data-nt'));
    const out = [];
    document.querySelectorAll('button, a, [role="tab"], [data-subnav], .nav-btn, [class*="tab"], [class*="-tab"]').forEach(el => {
      if (!visible(el) || el.closest(windows) || (el.getAttribute('aria-disabled') === 'true' && el.tagName === 'SPAN') || !isTab(el)) return;
      const target = NT && NT.targetOf ? NT.targetOf(el) : null;
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      el.setAttribute('data-nt', String(out.length));
      out.push({ n: out.length, label: describe(el), registered: !!target, target, global: el.matches('.nav-btn[data-view]'),
        current: el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-current') === 'page' || /(^|[\s-])(on|active)(\s|$)/.test(el.getAttribute('class') || '') });
    });
    return out;
  };
  // Ce qui se voit d'un onglet à l'autre : la page affichée, l'onglet de la barre allumé, tous les marquages aria-… — inchangé après un Ctrl+clic.
  window.__navState = function () {
    const view = document.querySelector('.view:not(.hidden)');
    const marks = Array.from(document.querySelectorAll('[aria-selected], [aria-pressed], [aria-current]')).map(el => [el.getAttribute('aria-selected'), el.getAttribute('aria-pressed'), el.getAttribute('aria-current')].join('.')).join('|');
    return JSON.stringify([view ? view.id : '', (document.querySelector('.nav-btn.active') || {}).id || '', marks]);
  };

  // Éléments à cliquer : tout ce qui se clique (boutons, onglets, résumés, lignes de tableau marquées), marqués d'un numéro pour que Playwright les retrouve.
  window.__markClickables = function (scopeSelector) {
    const inScope = el => !scopeSelector || !!el.closest(scopeSelector) || !!el.closest('.cp-modal, [role=dialog], .in-modal, .ih-modal, .popover, .help-popover');
    document.querySelectorAll('[data-pc]').forEach(el => el.removeAttribute('data-pc'));
    const base = Array.from(document.querySelectorAll('button, summary, [role=button], [role=tab], [role=menuitem], [role=option], a[href^="#"], label.chip, input[type=checkbox], input[type=radio]'));
    const pointer = Array.from(document.body.querySelectorAll('*')).filter(el => !base.includes(el) && getComputedStyle(el).cursor === 'pointer' && !el.closest('button, summary, [role=button], a')
      && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer'));
    const list = base.concat(pointer).filter(el => inScope(el) && visible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.type !== 'file');
    const out = [];
    const bySignature = new Map();
    list.forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      const signature = el.tagName + '|' + (el.getAttribute('class') || '') + '|' + (el.getAttribute('data-act') || el.getAttribute('data-action') || '') + '|' + text.replace(/\d+/g, '#');
      const n = bySignature.get(signature) || 0;
      if (n >= 2) return;                      // deux exemplaires de chaque sorte de bouton suffisent
      bySignature.set(signature, n + 1);
      el.setAttribute('data-pc', String(out.length));
      out.push({ n: out.length, label: describe(el) });
    });
    return out;
  };
})();
