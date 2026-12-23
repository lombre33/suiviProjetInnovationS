/* Contrôles génériques de l'écran, injectés dans le VRAI index.html par tests/run-parcours.js (aucune dépendance, aucun test de page en particulier).
 * Un contrôle = une règle de la maison que n'importe quel écran doit respecter, vérifiée sur ce qui est réellement affiché :
 *   texte      : jamais « undefined », « NaN », « [object Object] », « Invalid Date », « null », ni une référence Grist brute (L,3) à l'écran ;
 *   injection  : un titre contenant du HTML s'affiche tel quel, il ne fabrique jamais d'élément ;
 *   masque     : un élément `hidden` n'est jamais affiché (une classe `display:` qui écrase l'attribut) ;
 *   deborde    : rien ne dépasse de la fenêtre à droite ou à gauche (sauf dans une zone qui défile) ;
 *   coupe      : un texte coupé par un `overflow:hidden` porte un title qui le redit (règle « rien de coupé sans title ») ;
 *   entete     : au-dessus de 880 px l'en-tête du widget tient sur UNE ligne : titre sur une ligne, chaque onglet sur une ligne, barre d'onglets entière dans la fenêtre (Antoine, 11/12 : sur un PC portable le titre
 *                passait sur 4 lignes et la barre sortait de l'écran) ; garde-fou à largeurs multiples : tests/suite-entete-responsive.js ;
 *   coupe (libellé réduit à 0 px) : un texte dont le conteneur coupe tout (largeur < 4 px) n'est pas « coupé », il a disparu (« Total » de la liste du Dashboard à 1 000 px) ;
 *   grise      : tout ce qui est grisé dit pourquoi dans SON infobulle (`title` de l'élément ou de son <label>, pas son seul nom), et son texte se lit (≥ 4,5:1) : lot 2 de l'audit d'interface, 23/12/2026 ;
 *   cible      : un bouton se vise : sa zone de clic (celle qui répond vraiment à la souris, pas son dessin) fait au moins 24 px de haut et de large, hors anciennes pages Finance et Annuaire (lot 2 de l'audit d'interface, 23/12/2026) ;
 *   nom        : un bouton, lien ou champ a un nom accessible ;
 *   id         : aucun identifiant en double dans la page ;
 *   impasse    : un message d'alerte ou de refus (role=alert / alertdialog) propose un bouton ou un lien qui règle le problème (règle d'Antoine, 08/12 : « zéro impasse ») ; un correctif du contrôle de gestion
 *                est « automatique » ou porte un bouton, jamais « à la main » ;
 *                « Compris », « Fermer », « Garder » ne règlent rien ; seuls les messages de saisie d'un formulaire (`allowedAlerts`) s'en passent : le champ est l'action ;
 *   ouvrir     : aucun correctif du contrôle de gestion ne se contente d'« Ouvrir… » (fiche, ligne OPE, import) : il écrit d'un clic ; seul un correctif que le widget ne peut pas écrire garde ce bouton, avec la raison dite à côté
 *                (règle d'Antoine, 10/12 : « la modif ne peut pas être faite par un bouton d'action comme le reste ? ») ; garde-fou général : tests/suite-controle-aucune-fenetre.js ;
 *   nouvel-onglet : toute entrée de navigation visible (onglet de la barre, entrée du sous-header, onglet ou vue d'une page) est inscrite au registre de js/core/new-tab.js,
 *                donc s'ouvre dans un nouvel onglet au clic molette / Ctrl+clic (règle d'Antoine, 30/11 puis 08/12) : voir __navControls() plus bas ;
 *   libelle    : un bouton ou une pastille ne dit jamais « Choix à faire », « À la main », « Automatique », « Garder « X » », « Prendre l'import » ni « l'export » comme un côté ; un bouton qui choisit un côté dit
 *                « Garder Grist : … » ou « Prendre UB Invest : … » (dictionnaire js/core/labels.js, règle d'Antoine du 08/12 : « garder grist : [acronyme], c'est encore le même retour, ce n'est pas clair ») ;
 *   liste-projets : jamais une liste de projets (de références cliquables) en texte à la suite dans un même bloc : au plus 2 boutons séparés par une virgule, au-delà « N projets » puis une ligne par projet
 *                (règle d'Antoine, 07/12 puis 08/12 : « le pâté » de la ligne « Sans N° OPE » du rapprochement avec UB Invest) ;
 *   contraste  : AUCUN texte ne se fond dans son fond (15/12/2026, Antoine : « le texte en blanc sur blanc, c'est le mode sombre, à corriger partout »), dans le thème clair ET dans le thème sombre de Grist
 *                (tests/run-parcours.js --theme=sombre pose data-grist-appearance="dark" + color-scheme: dark comme l'API de Grist) : rapport de contraste de la couleur du texte sur le fond réellement vu
 *                (fonds des ancêtres empilés, opacités comprises) d'au moins 3:1 ; ni un champ désactivé, ni un texte indicatif (placeholder), ni un texte sur image ou dégradé ne sont mesurés ;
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

  // ---------- contraste du texte (clair ET sombre) ----------
  const parseColor = css => {
    const m = /rgba?\(([^)]+)\)/.exec(css || '');
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (top, under) => {
    const a = top[3] + under[3] * (1 - top[3]);
    if (!a) return [0, 0, 0, 0];
    return [0, 1, 2].map(i => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a);
  };
  const luminance = ([r, g, b]) => { const [R, G, B] = [r, g, b].map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * R + 0.7152 * G + 0.0722 * B; };
  const contrastRatio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  // Fond réellement vu derrière le texte de `el` ET couleur du texte à l'écran : on empile, de la racine vers l'élément, le fond de chaque ancêtre (sa transparence multipliée par l'opacité
  // cumulée de lui-même et de ses ancêtres : une fenêtre qui apparaît en fondu s'éclaircit avec son fond), au-dessus de la toile du navigateur (blanche, ou sombre sous `color-scheme: dark`).
  // `null` = indéterminable (image ou dégradé de fond : le contraste n'y est pas mesurable honnêtement).
  function paintedColors(el) {
    const chain = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) chain.unshift(node);
    const dark = /dark/.test(getComputedStyle(document.documentElement).colorScheme || '');
    let canvas = dark ? [18, 18, 18, 1] : [255, 255, 255, 1];
    let cumulative = 1;
    for (const node of chain) {
      const cs = getComputedStyle(node);
      cumulative *= Number(cs.opacity);
      if (cs.pointerEvents === 'none' && Number(cs.opacity) < 1) return null;   // composant inactif volontairement estompé (étape hors parcours) : exempté, comme le veut WCAG
      if (cumulative < 0.05) return null;   // invisible (révélé au survol…) : rien à lire
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = parseColor(cs.backgroundColor);
      if (c && c[3] > 0) canvas = over([c[0], c[1], c[2], c[3] * cumulative], canvas);
    }
    const fg = parseColor(getComputedStyle(el).color);
    if (!fg) return null;
    return { back: canvas, fore: over([fg[0], fg[1], fg[2], fg[3] * cumulative], canvas) };
  }
  // Une transition en cours (fondu d'une fenêtre, survol) fausse la mesure d'une couleur : on la mène à son terme avant de mesurer.
  function endMovements() { try { document.getAnimations().forEach(animation => { try { animation.finish(); } catch (err) { /* animation infinie */ } }); } catch (err) { /* navigateur sans getAnimations */ } }
  window.__contrastProblems = function (minRatio) {
    endMovements();
    const found = [];
    const min = minRatio || 3;
    const all = document.body.querySelectorAll('*');
    for (const el of all) {
      if (SKIP_TAGS.has(el.tagName) || el.tagName === 'svg' || el.closest('svg') || el.tagName === 'IFRAME' || el.tagName === 'CANVAS') continue;
      const isField = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      const own = isField ? (el.tagName === 'SELECT' ? ((el.selectedOptions && el.selectedOptions[0] && el.selectedOptions[0].text) || '') : (el.value || '')) : Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('');
      if (own.length < 1 || (isField && /^(checkbox|radio|hidden|file|range|color)$/.test(el.type))) continue;
      if (!visible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[hidden], .hidden, .visually-hidden, .sr-only, [inert]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const painted = paintedColors(el);
      if (!painted) continue;
      const ratio = contrastRatio(painted.fore, painted.back);
      if (ratio < min) found.push({ el, ratio, text: own.slice(0, 40), color: getComputedStyle(el).color, back: `rgb(${painted.back.slice(0, 3).map(Math.round).join(',')})` });
    }
    return found;
  };

  // ---------- zones de clic ----------
  // Les anciennes pages Finance (remplacées par Finance V2) et l'Annuaire (remplacé par celui de GFS) ne sont plus retouchés. Deux piles serrées sont assumées : les trois actions d'un point d'ordre du jour
  // (03/12/2026, la ligne ne devait pas grandir) et les sous-étapes de l'UB (elles ouvrent une date, un clic à côté n'écrit rien).
  const SMALL_ALLOWED = '#view-dashboard, #view-import-historique, #view-controle-gestion, #view-ope, #view-plan-engagement, #view-rh, #view-annuaire, .ih-ref, .in-pact, .admin-steps';
  // La zone qui répond : on part du centre du bouton et on avance pixel par pixel tant que le navigateur rend ce bouton (un `::before` invisible compte, un voisin posé dessus aussi).
  window.__smallTargets = function (root, allowed) {
    const except = allowed === undefined ? SMALL_ALLOWED : allowed, seen = new Set(), out = [];
    (root || document).querySelectorAll('button, summary, [role=button]').forEach(el => {
      const box = el.getBoundingClientRect(); if (!visible(el) || box.width < 1 || (box.width >= 23.5 && box.height >= 23.5) || (except && el.closest(except))) return;
      const sort = el.getAttribute('class') || el.id || el.tagName; if (seen.has(sort)) return;
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      if (cx < 24 || cy < 24 || cx > window.innerWidth - 24 || cy > window.innerHeight - 24) return;
      const mine = (x, y) => { const top = document.elementFromPoint(x, y); return !!top && (top === el || el.contains(top)); };
      if (!mine(cx, cy)) return; // sous une fenêtre ou un menu ouvert : hors sujet
      const reach = (dx, dy) => { let n = 0; while (n < 24 && mine(cx + dx * (n + 0.5), cy + dy * (n + 0.5))) n += 0.5; return n; };
      const w = Math.round(reach(-1, 0) + reach(1, 0)), h = Math.round(reach(0, -1) + reach(0, 1));
      seen.add(sort); if (w < 23 || h < 23) out.push({ el, w, h });
    });
    return out;
  };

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

    // --- en-tête du widget : une seule ligne (au-dessus de 880 px, où il passe volontairement sur deux rangées) ---
    const header = document.getElementById('header');
    if (header && visible(header) && W > 880) {
      const h1 = header.querySelector('h1'), nav = header.querySelector('.nav');
      if (h1 && h1.getBoundingClientRect().height > 34) add('entete', h1, `le titre passe à la ligne (${Math.round(h1.getBoundingClientRect().height)} px de haut)`);
      if (nav) {
        const wrapped = Array.from(nav.querySelectorAll('.nav-btn')).filter(button => button.getBoundingClientRect().height > 40);
        if (wrapped.length) add('entete', nav, `${wrapped.length} onglet(s) passent à la ligne (${wrapped.map(button => (button.textContent || '').trim()).join(', ')})`);
        if (nav.getBoundingClientRect().right > W - 8) add('entete', nav, `la barre d'onglets finit à ${Math.round(nav.getBoundingClientRect().right)} px pour ${W} : elle colle au bord ou sort de la fenêtre`);
      }
    }
    // --- libellé réduit à rien : un conteneur qui coupe tout (largeur < 4 px) alors qu'il porte du texte (hors masquage voulu : position absolue) ---
    for (const el of all) {
      if (SKIP_TAGS.has(el.tagName) || el.tagName === 'svg' || el.closest('svg') || !visible(el)) continue;
      const own = Array.from(el.childNodes).filter(node => node.nodeType === 3).map(node => node.textContent.trim()).join('');
      if (own.length < 2) continue;
      const cs = getComputedStyle(el);
      if (/hidden|clip/.test(cs.overflowX) && el.getBoundingClientRect().width < 4 && !/absolute|fixed/.test(cs.position) && !el.closest('[hidden], .hidden')) add('coupe', el, `libellé réduit à ${Math.round(el.getBoundingClientRect().width)} px de large : « ${own.slice(0, 30)} » a disparu`);
    }

    // --- boutons grisés, noms accessibles ---
    endMovements();
    document.querySelectorAll('button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled="true"]').forEach(el => {
      if (!visible(el)) return;
      const why = (el.getAttribute('title') || (el.closest('label') || el).getAttribute('title') || '').trim();
      if (!why || why === (el.textContent || '').trim()) add('grise', el, 'grisé sans raison dans son infobulle (title)');
      if (/^(checkbox|radio)$/.test(el.type || '')) return;
      if (Number(getComputedStyle(el).opacity) < 1) return add('grise', el, `grisé par transparence (opacité ${getComputedStyle(el).opacity}) : un seul rendu, dans style.css`);
      const painted = paintedColors(el), ratio = painted ? contrastRatio(painted.fore, painted.back) : 99;
      if (ratio < 4.5) add('grise', el, `texte grisé à ${ratio.toFixed(2)}:1 sur son fond (4,5 au moins)`);
    });
    window.__smallTargets().forEach(hit => add('cible', hit.el, `zone de clic de ${hit.w} × ${hit.h} px : 24 au moins`));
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
    // Un correctif n'a plus de mot-pastille : il est ses boutons. Une cellule de correctif sans aucun bouton ni lien est une impasse ; seul un correctif réglé par « Écrire » (étiquette `.is-auto`) peut s'en passer, la bande « Dans l'import » du dossier porte alors ses boutons.
    document.querySelectorAll('.cg-gap .cg-gf').forEach(cell => {
      if (!visible(cell)) return;
      const label = (cell.textContent || '').replace(/\s+/g, ' ').trim();
      if (/à la main|manuellement/i.test(label)) add('impasse', cell, '« à la main » : un correctif a toujours un bouton qui agit (ouvrir la fiche, la ligne OPE, l\'import ou créer)');
      else if (!cell.querySelector('button, a[href], .is-auto')) add('impasse', cell, 'correctif sans aucun bouton : « ' + label.slice(0, 70) + ' »');
      // « Ouvrir… » : un correctif écrit (Antoine, 10/12/2026 : « la modif ne peut pas être faite par un bouton d'action comme le reste ? »). Un bouton qui ouvre une fiche n'existe que pour un correctif que le widget ne PEUT pas écrire,
      // et la raison est alors dite à côté (`.cg-bwhy`, plus de 20 signes).
      cell.querySelectorAll('button').forEach(button => {
        if (!/^Ouvrir( |$)/.test((button.textContent || '').trim())) return;
        const why = cell.querySelector('.cg-bwhy');
        if (!why || (why.textContent || '').trim().length <= 20) add('ouvrir', button, 'bouton « ' + (button.textContent || '').trim().slice(0, 50) + ' » sans la raison pour laquelle le widget ne peut pas écrire : un correctif écrit d\'un clic');
      });
    });
    // --- libellés ambigus : le dictionnaire commun (CoreLabels) dit ce qui est interdit sur un bouton ou une pastille ---
    if (window.CoreLabels && typeof window.CoreLabels.lint === 'function') {
      document.querySelectorAll('button, [role=button], [class*="pill"], [class*="chip"]').forEach(el => {
        if (!visible(el)) return;
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 120) return;
        window.CoreLabels.lint(text, 'button').forEach(why => add('libelle', el, `libellé ambigu : « ${text.slice(0, 60)} » — ${why}`));
      });
    }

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
    // --- contraste du texte, thème clair comme thème sombre ---
    if (opts.contrast !== false) {
      window.__contrastProblems(opts.minContrast || 3).forEach(hit => add('contraste', hit.el, `texte ${hit.color} sur fond ${hit.back} = ${hit.ratio.toFixed(2)}:1 (« ${hit.text} »)`));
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
  // Journal des changements d'état de l'écran (marquages aria-…, nœuds ajoutés ou retirés, pages affichées / cachées) avec l'heure : quand un contrôle dit « l'écran a changé après
  // mon clic », le message nomme ce qui a changé et à quelle heure ; __waitQuiet() attend que l'écran se calme (une page qui finit de lire ses données se redessine d'elle-même).
  window.__mutLog = [];
  window.__lastMutation = performance.now();
  (function startLog() {
    const NAV = '.view, .nav-btn, [data-subnav], [role="tab"]';
    const note = (kind, el, detail) => {
      const log = window.__mutLog; window.__lastMutation = performance.now();
      log.push({ t: window.__lastMutation, kind, where: (el && el.nodeType === 1 ? (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + ((el.getAttribute('class') || '').split(' ')[0])) : '?'), detail });
      if (log.length > 400) log.shift();
    };
    const observer = new MutationObserver(records => records.forEach(r => {
      if (r.type === 'attributes') { if (r.attributeName !== 'class' || (r.target.matches && r.target.matches(NAV))) note('attr', r.target, r.attributeName + ' ' + r.oldValue + ' → ' + r.target.getAttribute(r.attributeName)); }
      else if (r.addedNodes.length || r.removedNodes.length) note('nœuds', r.target, '+' + r.addedNodes.length + ' −' + r.removedNodes.length);
    }));
    window.__mutObserver = observer;
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current', 'hidden', 'class'] });
  })();
  window.__mutSince = function (t0) { return window.__mutLog.filter(entry => entry.t >= t0); };
  // Rend vrai quand plus rien n'a changé à l'écran depuis `quietMs`, faux si l'écran bouge encore au bout de `maxMs`. Limite connue : une page qui attend une lecture SANS rien redessiner
  // (le Contrôle de gestion réinterroge le Dashboard toutes les 100 ms) paraît calme ; c'est pourquoi __navState() ne regarde que ce qui prouve une navigation, jamais le contenu.
  window.__waitQuiet = function (quietMs, maxMs) {
    return new Promise(resolve => {
      const end = performance.now() + maxMs;
      (function poll() {
        const now = performance.now(), quiet = now - window.__lastMutation >= quietMs;
        if (quiet || now >= end) resolve(quiet); else setTimeout(poll, 30);
      })();
    });
  };

  // Attend que l'application ait fini son travail de fond : les pages restées « à refaire » (js/app.js, staleViews) sont pré-rendues une par une pendant les temps morts, donc à n'importe quel
  // moment d'un parcours (08/12/2026 : le Dashboard CACHÉ se redessinait 24 à 93 ms après un Ctrl+clic et la mesure y voyait une navigation) ; puis un écran calme. Faux si cela dure plus de `maxMs`.
  window.__waitSettled = async function (quietMs, maxMs) {
    const end = performance.now() + maxMs;
    const stale = () => (window.SuiviApp && window.SuiviApp.staleViews ? window.SuiviApp.staleViews.size : 0);
    for (;;) {
      if (!stale() && await window.__waitQuiet(quietMs, Math.max(end - performance.now(), 0)) && !stale()) return true;
      if (performance.now() >= end) return false;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
  };

  // Ce qu'un clic de navigation peut changer : la page affichée, l'onglet de la barre allumé, et l'état « en cours » de CHAQUE entrée de navigation AFFICHÉE (barre, sous-header, onglets,
  // vues). Un Ctrl+clic ne doit rien y changer. Les autres marquages de l'écran (filtres, puces, volets, tableau d'import prêté au détail d'un dossier…) n'en font pas partie, une entrée
  // se reconnaît à ses attributs data-… (jamais à son texte : « Montants (12) » devient « Montants (13) » quand la page finit de lire ses données), et une page CACHÉE n'y entre pas : l'application
  // la pré-rend d'elle-même pendant les temps morts. Une page qui se redessine n'est donc pas une navigation ; une page, un onglet de la barre ou une entrée affichée dont le marquage « en cours » change, si.
  window.__navState = function () {
    const NT = window.NewTab;
    const view = document.querySelector('.view:not(.hidden)');
    const selector = NT && NT.controlSelector ? NT.controlSelector() : '.nav-btn[data-view], [data-subnav], [role="tab"]';
    const identity = el => {
      const data = Array.from(el.attributes).filter(a => /^data-/.test(a.name) && a.name !== 'data-nt' && a.name !== 'data-pc').map(a => a.name + '=' + a.value).join(' ');
      return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (data ? ' ' + data : ' « ' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) + ' »');
    };
    const marks = Array.from(document.querySelectorAll(selector)).filter(el => visible(el) && !el.closest('.view.hidden') && !(NT && NT.WINDOW_SELECTOR && el.closest(NT.WINDOW_SELECTOR)))
      .map(el => ((el.closest('.view') || {}).id || 'en-tête') + ' ' + identity(el) + ' = ' + [el.getAttribute('aria-selected'), el.getAttribute('aria-pressed'), el.getAttribute('aria-current'), /(^|[\s-])(on|active)(\s|$)/.test(el.getAttribute('class') || '')].join('.'));
    return JSON.stringify({ view: view ? view.id : '', nav: (document.querySelector('.nav-btn.active') || {}).id || '', marks });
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
