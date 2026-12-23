/**
 * « Signaler » : un message prêt à coller (messagerie, mail) pour la personne qui peut régler ce que le widget ne peut pas écrire lui-même (23/12/2026, règle d'Antoine : une OPE de Grist absente du dernier envoi
 * d'UB Invest « ne devrait jamais arriver, sauf erreur de saisie »). Zéro impasse : le problème a un bouton ; le bouton ne FAIT RIEN dans Grist ni dans UB Invest, il prépare le texte et le copie.
 *
 * UN SEUL code pour tous les écrans (Montants du Contrôle de gestion, Finance V2) : une demande = une entrée de `ASKS` (à qui, en deux mots, le constat, la question). Recette du fil expert (23/12) : « mêmes libellés
 * que Finance V2 » : « Signaler à la DR / à la gestion / à la personne qui suit le projet », cas « OPE à rattacher / Numéro à vérifier / Fiche à relire » ; les deux écrans lisent ces mêmes mots ici, jamais deux copies.
 * ctx : { codes: ['OPE-2026-0123'], projects: ['ACRONYME'], name: 'ACRONYME' } (texte déjà mis en forme par l'écran ; tout est facultatif).
 */
(function (global) {
  'use strict';

  const text = value => (value == null ? '' : String(value).trim());
  const listOf = items => (Array.isArray(items) ? items : [items]).map(text).filter(Boolean);
  const esc = value => text(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch]));

  const ASKS = {
    // L'OPE est dans Grist, le dernier envoi d'UB Invest ne la porte pas : trois causes possibles, trois personnes. Le widget ne sait pas laquelle ; la première est la plus probable (OPE pas encore rattachée).
    absente: ctx => {
      const codes = listOf(ctx.codes), many = codes.length > 1, code = join(codes), manyP = listOf(ctx.projects).length > 1;
      return [
        // Le widget sait seulement que l'OPE n'est pas dans le dernier envoi (le numéro peut être faux) : il ne dit jamais qu'elle n'est « pas rattachée » (recette du fil expert, 23/12/2026).
        { to: 'la DR', short: 'OPE à rattacher', why: `${code || 'cette OPE'} ${many ? 'ne sont pas' : 'n\'est pas'} dans le dernier envoi d'UB Invest.`,
          ask: `Peux-tu vérifier ${many ? `qu'elles sont bien rattachées à ${manyP ? 'leurs projets' : 'leur projet'}` : 'qu\'elle est bien rattachée à son projet'} ?` },
        { to: 'la gestion', short: 'Numéro à vérifier', why: `${many ? 'les N°' : 'le N°'} ${code || 'de cette OPE'} ${many ? 'n\'existent pas' : 'n\'existe pas'} dans le dernier envoi d'UB Invest.`,
          ask: `Peux-tu vérifier ${many ? 'le numéro de ces OPE' : 'le numéro de cette OPE'} ?` },
        { to: 'la personne qui suit le projet', short: 'Fiche à relire', why: `${manyP ? 'les fiches des projets portent' : 'la fiche du projet porte'} ${code || 'une OPE'}, ${many ? 'qui ne sont pas' : 'qui n\'est pas'} dans le dernier envoi d'UB Invest.`,
          ask: `Peux-tu vérifier ${manyP ? 'le N° OPE des fiches projets' : 'le N° OPE de la fiche projet'} ?` }
      ];
    }
  };
  // Le titre du bouton « Signaler » : ce qu'il fait, et ce qu'il ne fait pas.
  const TITLES = { absente: 'Prépare un message à copier (DR, gestion ou personne qui suit le projet). Rien n\'est envoyé, rien n\'est écrit dans Grist.' };

  const asks = (kind, ctx) => (ASKS[kind] ? ASKS[kind](ctx || {}) : []);
  const title = kind => TITLES[kind] || 'Prépare un message à copier. Rien n\'est envoyé.';
  // Le message, prêt à coller : le projet (et son OPE), le constat, la question. `which` : l'indice de la demande choisie (0 = la première).
  function message(kind, ctx, which) {
    const list = asks(kind, ctx), one = list[which || 0];
    if (!one) return '';
    const c = ctx || {}, codes = listOf(c.codes), projects = listOf(c.projects), name = text(c.name) || (projects.length > 4 ? `${projects.length} projets` : join(projects)); // une longue liste de projets ne se récite pas : le nombre suffit, les N° OPE sont dans le message
    const why = /^[A-ZÀ-Ý][a-zà-ÿ' ]/.test(one.why) ? one.why.charAt(0).toLowerCase() + one.why.slice(1) : one.why;
    const lead = name ? `${name}${codes.length && !codes.every(code => one.why.includes(code)) ? ` (${codes.join(', ')})` : ''} : ` : '';
    return `Bonjour,\n\n${lead}${why}\n\n${one.ask}\n\nMerci`;
  }
  function join(items) { return items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}` : (items[0] || ''); }

  // Copie un message ; rend { ok, text } (jamais d'exception : l'écran dit ✓ « copié » ou ✕ la raison, et garde le texte sous les yeux quand la copie échoue).
  function copy(kind, ctx, which) {
    const body = message(kind, ctx, which);
    if (!body) return Promise.resolve({ ok: false, text: '', reason: 'demande inconnue' });
    const CoreCopy = global.CoreCopy;
    if (!CoreCopy || typeof CoreCopy.copyText !== 'function') return Promise.resolve({ ok: false, text: body, reason: 'la copie n\'est pas disponible ici' });
    return Promise.resolve(CoreCopy.copyText(body)).then(ok => (ok ? { ok: true, text: body } : { ok: false, text: body, reason: 'le navigateur refuse l\'accès au presse-papiers' }), err => ({ ok: false, text: body, reason: (err && err.message) || 'la copie a échoué' }));
  }

  // La fenêtre « Signaler à … » : le même dessin que Finance V2 (`fv-mail`, puces de cas, message, « Copier le message »). Un clic sur le voile, « Fermer », × ou Échap la ferme.
  // `opts` : { from: le bouton d'où l'on vient (le focus y revient), onCopied(outcome, ask), onFailed(outcome, ask) }. Rend la fenêtre (ou null si la demande est inconnue). Aucune écriture.
  function open(kind, ctx, opts) {
    const list = asks(kind, ctx), doc = global.document, o = opts || {};
    if (!list.length || !doc) return null;
    const modal = doc.createElement('div');
    modal.className = 'cp-modal cp-person-modal fv-mail sg-mail'; modal.id = 'sg-mail';
    let which = 0;
    modal.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true" aria-labelledby="sg-mail-t"><div class="cp-head"><h2 id="sg-mail-t"></h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>`
      + `<div class="cp-body">${list.length > 1 ? `<div class="fv-chips fv-asks" role="group" aria-label="Ce qu'on demande">${list.map((item, i) => `<button type="button" class="fv-chip" data-sg-ask="${i}" aria-pressed="${i === 0}">${esc(item.short)}</button>`).join('')}</div>` : ''}`
      + `<p class="fv-msg" id="sg-mail-m"></p><p class="sg-res" id="sg-mail-r" role="status"></p></div>`
      + `<div class="cp-actions"><button type="button" class="fv-b is-quiet" data-cp-cancel>Fermer</button><button type="button" class="fv-b is-full" data-sg-copy>Copier le message</button></div></div>`;
    const $ = id => modal.querySelector(id);
    const paint = () => { $('#sg-mail-t').textContent = `Signaler à ${list[which].to}`; $('#sg-mail-m').textContent = message(kind, ctx, which); $('#sg-mail-r').textContent = ''; $('[data-sg-copy]').textContent = 'Copier le message'; };
    const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    function close() {
      doc.removeEventListener('keydown', onKey, true); modal.remove();
      if (o.from && o.from.isConnected && typeof o.from.focus === 'function') o.from.focus({ preventScroll: true });
    }
    modal.addEventListener('click', event => {
      const pick = event.target.closest('[data-sg-ask]');
      if (pick) { which = Number(pick.getAttribute('data-sg-ask')); modal.querySelectorAll('[data-sg-ask]').forEach(el => el.setAttribute('aria-pressed', String(el === pick))); paint(); return; }
      if (event.target === modal || event.target.closest('[data-cp-close], [data-cp-cancel]')) { close(); return; }
      if (!event.target.closest('[data-sg-copy]')) return;
      const picked = list[which];
      copy(kind, ctx, which).then(outcome => {
        if (outcome.ok) { close(); if (typeof o.onCopied === 'function') o.onCopied(outcome, picked); return; }
        // Zéro impasse : la raison exacte, le texte sélectionné (Ctrl+C le copie), et le bouton devient « Réessayer ».
        $('#sg-mail-r').textContent = `✕ Non copié : ${outcome.reason}. Le message est sélectionné : Ctrl+C le copie.`; $('[data-sg-copy]').textContent = 'Réessayer';
        if (global.getSelection) { try { global.getSelection().selectAllChildren($('#sg-mail-m')); } catch (err) { /* sélection impossible : le texte reste visible */ } }
        if (typeof o.onFailed === 'function') o.onFailed(outcome, picked);
      });
    });
    paint();
    doc.body.appendChild(modal); doc.addEventListener('keydown', onKey, true);
    const first = $('[data-sg-copy]'); if (first) first.focus({ preventScroll: true });
    return modal;
  }

  global.CoreSignal = { ASKS, asks, title, message, copy, open };
})(typeof window !== 'undefined' ? window : globalThis);
