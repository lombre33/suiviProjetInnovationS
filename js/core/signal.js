/**
 * « Signaler » : un message prêt à coller (messagerie, mail) pour la personne qui peut régler ce que le widget ne peut pas écrire lui-même (23/12/2026, règle d'Antoine : une OPE de Grist absente du dernier envoi
 * d'UB Invest « ne devrait jamais arriver, sauf erreur de saisie »). Zéro impasse : le problème a un bouton ; le bouton ne FAIT RIEN dans Grist ni dans UB Invest, il copie le texte et dit qu'il l'a copié.
 *
 * Un seul code pour tous les écrans (Montants du Contrôle de gestion, Finance V2) : une demande = une entrée de `KINDS` (qui doit la lire, le texte) ; l'écran ne fait que dire la situation (`ctx`) et appeler `copy`.
 * ctx : { codes: ['OPE-2026-0123'], projects: ['ACRONYME'], amount: '50 400 €' } (texte déjà mis en forme par l'écran ; tout est facultatif).
 */
(function (global) {
  'use strict';

  const text = value => (value == null ? '' : String(value).trim());
  const listOf = items => (Array.isArray(items) ? items : [items]).map(text).filter(Boolean);
  const join = items => (items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}` : (items[0] || ''));

  const KINDS = {
    // L'OPE est dans Grist, le dernier envoi d'UB Invest ne la porte pas : deux causes possibles, deux personnes différentes. Le widget ne sait pas laquelle, le message pose les deux.
    absente: {
      who: 'le gestionnaire (numéro mal saisi) ou la DR (OPE pas encore rattachée)',
      title: 'Copie un message à envoyer au gestionnaire (numéro mal saisi) ou à la DR (OPE pas rattachée). Rien n\'est écrit dans Grist.',
      build: ctx => {
        const codes = listOf(ctx.codes), projects = listOf(ctx.projects);
        const what = `${codes.length > 1 ? 'Les OPE' : 'L\'OPE'} ${join(codes) || '(numéro à préciser)'}`;
        const where = [projects.length ? `projet ${join(projects)}` : '', text(ctx.amount) ? `${text(ctx.amount)} sur ${codes.length > 1 ? 'les lignes OPE' : 'la ligne OPE'} de Grist` : ''].filter(Boolean).join(', ');
        return [
          'Bonjour,',
          `${what}${where ? ` (${where})` : ''} ${codes.length > 1 ? 'sont dans Grist mais ne sont pas' : 'est dans Grist mais n\'est pas'} dans le dernier envoi d'UB Invest.`,
          `- Si ${codes.length > 1 ? 'un numéro' : 'le numéro'} est mal saisi : pouvez-vous le corriger dans UB Invest (gestionnaire) ?`,
          codes.length > 1 ? '- Si une OPE n\'est pas encore rattachée : pouvez-vous la rattacher (DR) ?' : '- Si l\'OPE n\'est pas encore rattachée : pouvez-vous la rattacher (DR) ?',
          'Merci.'
        ].join('\n');
      }
    }
  };

  const message = (kind, ctx) => (KINDS[kind] ? KINDS[kind].build(ctx || {}) : '');
  // Copie le message ; rend { ok, text } (jamais d'exception : l'écran dit ✓ « copié » ou ✕ la raison, et garde le texte sous les yeux quand la copie échoue).
  function copy(kind, ctx) {
    const body = message(kind, ctx);
    if (!body) return Promise.resolve({ ok: false, text: '', reason: 'demande inconnue' });
    const CoreCopy = global.CoreCopy;
    if (!CoreCopy || typeof CoreCopy.copyText !== 'function') return Promise.resolve({ ok: false, text: body, reason: 'la copie n\'est pas disponible ici' });
    return Promise.resolve(CoreCopy.copyText(body)).then(ok => (ok ? { ok: true, text: body } : { ok: false, text: body, reason: 'le navigateur refuse l\'accès au presse-papiers' }), err => ({ ok: false, text: body, reason: (err && err.message) || 'la copie a échoué' }));
  }

  global.CoreSignal = { KINDS, message, copy };
})(typeof window !== 'undefined' ? window : globalThis);
