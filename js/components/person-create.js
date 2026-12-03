/**
 * « + Créer une personne » : le composant commun de toutes les listes où l'on CHOISIT une personne (demande d'Antoine du 03/12/2026 :
 * « à chaque fois que l'on doit choisir une personne dans une liste, un bouton pour la créer, qui rappelle la modale de création de personne déjà disponible »).
 *
 * Une seule entrée, toujours la DERNIÈRE de la liste (collée en bas quand la liste défile : jamais une ligne de plus dans la page) ; un clic ouvre la modale
 * « Créer une personne » (person-modal.js, la même que l'Annuaire), préremplie avec ce qui est tapé dans la recherche de la liste, puis la personne créée est CHOISIE
 * dans le champ d'où l'on vient. Annuler la modale ne change rien.
 *
 * Trois façons de s'en servir, selon la façon dont la liste est écrite :
 *  - liste écrite en HTML (Instances, Administratif) : `entryHtml({ query, cls })` donne le bouton (marqueur `data-create-person`), la page fait le reste au clic avec
 *    `create({ query, onCreated })` ; `sync(racine, texte)` tient le libellé à jour pendant la frappe sans redessiner la liste ;
 *  - liste construite en DOM, champ qui porte déjà un id (modale projet) : `create({ query, originInput })`, la modale remplit le champ elle-même ;
 *  - rien de tout cela : `open({ query })` rend la ligne de l'Annuaire créée, ou null (modale fermée sans enregistrer).
 *
 * L'email de la personne est facultatif, sauf `emailRequired: true` (champ Porteur 1 à 3 de la modale projet seulement : le projet exige l'email de ses porteurs).
 *
 * `onCreated({ id, name, row })` est appelé une fois la personne enregistrée (la ligne est déjà dans CoreState.Annuaire, nom calculé par Grist compris) : c'est là que
 * la page la choisit. Rien d'autre à brancher : l'Annuaire se met à jour tout seul (évènement `directory-changed`).
 */
(function (global) {
  'use strict';

  const LABEL = 'Créer une personne';
  const text = value => value == null ? '' : String(value);
  const clean = value => text(value).replace(/\s+/g, ' ').trim();
  const escapeHtml = value => global.CoreUtils.escapeHtml(value);
  const cut = (value, max) => value.length > max ? value.slice(0, max - 1).trimEnd() + '…' : value;

  // Texte du bouton : « + Créer une personne », ou avec le nom déjà tapé (« + Créer une personne « Dupont » »).
  function entryLabel(query) {
    const q = clean(query);
    return q ? `+ ${LABEL} « ${cut(q, 28)} »` : `+ ${LABEL}`;
  }

  // Le bouton, en HTML (les pages Instances et Administratif écrivent leurs listes en chaîne). `cls` : classes de la liste d'accueil (elles reçoivent le préfixe de la
  // page, comme tout le reste du rendu) ; `attrs` : attributs en plus (data-act de la page…).
  function entryHtml({ query = '', cls = 'pc-create', attrs = '' } = {}) {
    return `<button type="button" class="${escapeHtml(cls)}" data-create-person="${escapeHtml(clean(query))}"${attrs ? ' ' + attrs : ''}>${escapeHtml(entryLabel(query))}</button>`;
  }

  // Remet le libellé et le nom retenu à jour dans une liste déjà dessinée, quand le texte tapé change (la liste n'est pas redessinée pendant la frappe).
  function sync(root, query) {
    if (!root || !root.querySelectorAll) return;
    const q = clean(query);
    root.querySelectorAll('[data-create-person]').forEach(button => {
      button.dataset.createPerson = q;
      button.textContent = entryLabel(q);
    });
  }

  // Nom affiché d'une personne : celui que Grist calcule (nom_et_Prenom), sinon « Prénom NOM ».
  function nameOf(row) {
    if (!row) return '';
    return text(row.nom_et_Prenom).trim() || [row.Prenom, row.NOM].map(text).filter(Boolean).join(' ') || `Personne ${row.id}`;
  }

  // Ouvre la modale de création ; rend la ligne enregistrée, ou null si elle est fermée sans enregistrer. `originInput` : champ référence que la modale remplit elle-même.
  // `emailRequired` : l'email devient obligatoire dans la modale (champ Porteur d'un projet seulement, demande d'Antoine du 03/12/2026) ; faux partout ailleurs.
  function open({ query = '', originInput = null, emailRequired = false } = {}) {
    if (typeof global.openCreatePersonModal !== 'function') return Promise.resolve(null);
    return new Promise(resolve => {
      global.openCreatePersonModal(clean(query), originInput, { emailRequired: Boolean(emailRequired), onSaved: row => resolve(row || null), onCancel: () => resolve(null) });
    });
  }

  // `open` + le choix : `onCreated({ id, name, row })` est attendu avant de rendre la main. Rend la même chose, ou null si rien n'a été créé.
  async function create({ query = '', originInput = null, onCreated = null, emailRequired = false } = {}) {
    const row = await open({ query, originInput, emailRequired });
    if (!row) return null;
    const person = { id: Number(row.id), name: nameOf(row), row };
    if (typeof onCreated === 'function') await onCreated(person);
    return person;
  }

  global.PersonCreate = { LABEL, entryLabel, entryHtml, sync, nameOf, open, create };
}(window));
