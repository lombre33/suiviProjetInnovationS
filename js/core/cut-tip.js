/**
 * Un texte coupé par « … » dit toujours son texte entier (17/12/2026, audit M7 : 16 textes coupés sans bulle sur Installation, 10 sur Notifications).
 *
 * Une seule règle pour tout le widget, au lieu d'un `title` écrit à la main à chaque endroit qui coupe : après chaque rendu, tout élément dont le texte est
 * coupé (`text-overflow: ellipsis` et plus large que sa boîte) reçoit son texte entier en infobulle, s'il n'en a pas déjà une et si aucun parent n'en porte une.
 * Un titre écrit à la main reste maître : jamais écrasé. Le balayage ne lit que les nœuds ajoutés (un seul rendu de l'import = un seul passage, après 120 ms),
 * puis la fenêtre entière quand sa largeur change.
 *
 * API : sweep(root), isCut(el), TEXT_LIMIT (testés).
 */
(function (global) {
  'use strict';

  const DELAY = 120;
  const TEXT_LIMIT = 400; // une bulle n'est pas un paragraphe
  const SKIP = 'script, style, svg, input, textarea, select, option, .visually-hidden';

  const textOf = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
  // Coupé = une boîte plus étroite que son texte ET des points de suspension prévus (une boîte coupée sans points est un autre défaut, mesuré par le parcours).
  function isCut(el) {
    if (!el || el.nodeType !== 1 || el.matches(SKIP)) return false;
    if (!(el.scrollWidth > el.clientWidth + 1) || el.clientWidth <= 0) return false;
    const style = global.getComputedStyle(el);
    return style.textOverflow === 'ellipsis' && style.overflowX !== 'visible';
  }

  // Ajoute l'infobulle manquante aux éléments coupés de `root` (lecture de toutes les tailles d'abord, écriture ensuite : une seule mise en page).
  function sweep(root) {
    const base = root && root.nodeType === 1 ? root : (root && root.nodeType === 3 ? root.parentElement : null);
    if (!base || !base.isConnected) return 0;
    const candidates = [base].concat(Array.from(base.querySelectorAll('*'))).filter(el => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0);
    const cut = candidates.filter(el => !el.hasAttribute('title') && !el.closest('[title]') && isCut(el));
    let added = 0;
    cut.forEach(el => { const text = textOf(el); if (text) { el.setAttribute('title', text.slice(0, TEXT_LIMIT)); el.setAttribute('data-cut-tip', ''); added++; } });
    return added;
  }

  // Les éléments éphémères (la puce « copier ») changent à chaque survol : ils n'ont rien à couper et ne doivent jamais déclencher un passage.
  const EPHEMERAL = '.copy-chip, [data-cut-tip-skip]';
  const ephemeral = node => { const el = node && (node.nodeType === 1 ? node : node.parentElement); return !!(el && el.closest && el.closest(EPHEMERAL)); };

  const pending = new Set();
  let timer = null, lastWidth = 0;
  function flush() {
    timer = null;
    const roots = Array.from(pending); pending.clear();
    roots.forEach(root => { try { sweep(root); } catch (err) { /* un rendu en cours de remplacement : le prochain passage reprendra */ } });
  }
  function schedule(root) { pending.add(root); if (!timer) timer = setTimeout(flush, DELAY); }

  function start() {
    if (!global.MutationObserver || !global.document || !document.body) return;
    // Une page qui se ré-affiche (classe « hidden » retirée) découvre ses textes coupés sans qu'aucun nœud ne soit ajouté : on repasse sur elle.
    const REVEALS = /hidden|active|open|show|expand|collaps|fold|is-on/i;
    new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        if (ephemeral(mutation.target)) return;
        if (mutation.type === 'attributes') {
          const was = String(mutation.oldValue || '').split(/\s+/).filter(Boolean), now = String(mutation.target.getAttribute(mutation.attributeName) || '').split(/\s+/).filter(Boolean);
          const changed = mutation.attributeName === 'hidden' || was.filter(t => !now.includes(t)).concat(now.filter(t => !was.includes(t))).some(t => REVEALS.test(t));
          if (changed) schedule(mutation.target);
          return;
        }
        if (mutation.type === 'characterData') { const parent = mutation.target.parentElement; if (parent) schedule(parent); return; }
        mutation.addedNodes.forEach(node => { if (ephemeral(node)) return; if (node.nodeType === 1) schedule(node); else if (node.nodeType === 3 && node.parentElement) schedule(node.parentElement); });
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true });
    global.addEventListener('resize', () => { if (global.innerWidth !== lastWidth) { lastWidth = global.innerWidth; schedule(document.body); } });
    lastWidth = global.innerWidth;
    schedule(document.body);
  }

  global.CoreCutTip = { sweep, isCut, TEXT_LIMIT, start, flush };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
