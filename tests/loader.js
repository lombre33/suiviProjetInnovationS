/* Chargeur de tests/index.html : charge les fichiers un à un puis lance la suite.
 * Ce code est dans un fichier à part (et non dans un <script> de la page) : la page de tests n'a ainsi aucun script en ligne. */
// Scripts are loaded one after the other through a <script src> whose address
// carries a throw-away query string, so re-running this page during development
// always reflects the files on disk (a plain <script src> can otherwise be served
// stale from the browser's HTTP cache against a python -m http.server backend,
// which sends no cache-control headers to tell it not to). No eval(): the page
// never turns text into code (Gw audit C-XSS-03).
const RUN_ID = Date.now();

// Rapport de chargement (constat E2 de l'audit du 15/12/2026) : pour chaque script, les erreurs levées PENDANT son chargement et le nombre de tests qu'il a enregistrés.
// Un script qui lève déclenche pourtant son `load` : sans ce rapport, une suite qui plante (même à sa première ligne) disparaissait et le lanceur affichait « tout vert » sur ce qui restait.
// tests/run-headless.js (via tests/filet.js) et tests/suite-filet-tests.js le relisent ; `window.__LOAD_REPORT__` reste en place après le chargement.
const LOAD_REPORT = window.__LOAD_REPORT__ = { files: [], errors: [] };
window.addEventListener('error', event => { LOAD_REPORT.errors.push(event.message || String(event.error)); });
const suiteTests = () => (typeof window.__suiteStats === 'function' ? window.__suiteStats().tests : 0); // le harnais n'existe pas encore pour les premiers scripts

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const errorsBefore = LOAD_REPORT.errors.length, testsBefore = suiteTests();
    script.async = false;
    script.onload = () => {
      LOAD_REPORT.files.push({ file: url, tests: suiteTests() - testsBefore, errors: LOAD_REPORT.errors.slice(errorsBefore) });
      resolve();
    };
    script.onerror = () => { LOAD_REPORT.files.push({ file: url, missing: true, tests: 0, errors: [] }); reject(new Error(`Failed to load ${url}`)); };
    script.src = url + '?run=' + RUN_ID;
    document.head.appendChild(script);
  });
}

async function main() {
  // Test-only scripts, must load before the app's core so window.grist exists
  // before CoreGrist.ready() starts polling for it.
  await loadScript('fixtures.js');
  await loadScript('fixtures-xlsx.js');
  await loadScript('mock-grist.js');
  await loadScript('harness.js');

  // App source, same load order as the real index.html. js/app.js is loaded last
  // with its auto-init disabled (__SUIVI_SKIP_AUTOINIT__): its own DOMContentLoaded
  // init would race with per-test setup — tests call window.SuiviApp.initializeApp()
  // (or CoreGrist.ready()/loadAllTables()) explicitly.
  await loadScript('../js/core/utils.js');
  await loadScript('../js/core/write-changed.js');
  await loadScript('../js/core/labels.js');
  await loadScript('../js/core/ub-link.js');
  await loadScript('../js/core/program-years.js');
  // La suite tourne à une date FIXE (17/12/2026) : les années à venir et l'année en cours ne dépendent jamais de l'horloge de la machine qui la joue (suite-annees-une-seule-liste.js teste le passage au 01/01/2027).
  window.CoreYears.setToday(new Date('2026-12-17T12:00:00Z'));
  await loadScript('../js/core/negative-amounts.js');
  await loadScript('../js/core/project-opes.js');
  await loadScript('../js/core/ope-reversement.js');
  await loadScript('../js/core/project-type.js');
  await loadScript('../js/core/project-family.js');
  await loadScript('../js/core/kanban-status.js');
  await loadScript('../js/core/ope-type.js');
  await loadScript('../js/core/ope-totals.js');
  await loadScript('../js/core/structure-audit.js');
  await loadScript('../js/core/deletion-history.js');
  await loadScript('../js/core/access-diagnostic.js');
  await loadScript('../js/core/access-expectations.js');
  await loadScript('../js/core/perf-trace.js');
  await loadScript('../js/core/undo.js');
  await loadScript('../js/core/state.js');
  await loadScript('../js/core/source-guard.js');
  await loadScript('../js/core/grist-api.js');
  await loadScript('../js/core/safe-schema.js');
  await loadScript('../js/core/rights.js');
  await loadScript('../js/core/drafts.js');
  await loadScript('../js/core/attachments.js');
  await loadScript('../js/core/new-tab.js');
  await loadScript('../js/core/escape-close.js');
  await loadScript('../js/core/window-guard.js');
  await loadScript('../js/core/shared-filters.js');
  await loadScript('../js/core/admin-group.js');
  await loadScript('../js/core/project-focus.js');
  await loadScript('../js/core/copy-value.js');
  await loadScript('../js/core/signal.js');
  await loadScript('../js/core/cut-tip.js');
  await loadScript('../js/core/subnav.js');
  await loadScript('../js/core/nav-history.js');
  await loadScript('../js/core/xlsx-reader.js');
  await loadScript('../js/core/embed-hosts.js');
  await loadScript('../js/core/grist-bridge.js');
  await loadScript('../js/core/virtual-doc.js');
  // Dossier du widget pour js/components/pdf-viewer.js : pdf.js (signature/vendor/pdfjs) est chargé à la demande.
  window.SUIVI_ROOT = location.origin + '/';
  await loadScript('../js/components/help-tooltip.js');
  await loadScript('../js/components/negative-toggle.js');
  await loadScript('../js/components/filter-combo.js');
  await loadScript('../js/components/search-select.js');
  await loadScript('../js/components/date-input.js');
  await loadScript('../js/components/pdf-viewer.js');
  await loadScript('../js/components/pp-reader.js');
  await loadScript('../js/components/project-draft-ui.js');
  await loadScript('../js/components/project-way.js');
  await loadScript('../js/components/project-modal.js');
  await loadScript('../js/components/poste-modal.js');
  await loadScript('../js/components/person-modal.js');
  await loadScript('../js/components/person-create.js');
  await loadScript('../js/components/ope-modal.js');
  await loadScript('../js/components/structure-modal.js');
  await loadScript('../js/pages/page-projets.js');
  await loadScript('../js/pages/visa-mail.js');
  await loadScript('../js/pages/page-administratif.js');
  await loadScript('../js/pages/page-installation.js');
  await loadScript('../js/pages/page-todo.js');
  await loadScript('../js/pages/redaction-variables.js');
  await loadScript('../js/pages/page-redaction.js');
  await loadScript('../js/pages/instances-logic.js');
  await loadScript('../js/pages/instances-data.js');
  await loadScript('../js/pages/instances-links.js');
  await loadScript('../js/pages/instances-move.js');
  await loadScript('../js/pages/instances-recap.js');
  await loadScript('../js/pages/instances-print.js');
  await loadScript('../js/pages/page-instances.js');
  await loadScript('../js/pages/page-annuaire.js');
  await loadScript('../js/pages/dashboard-logic.js');
  await loadScript('../js/pages/alerts-logic.js');
  await loadScript('../js/pages/ope-control-logic.js');
  await loadScript('../js/pages/control-gestion-logic.js');
  await loadScript('../js/pages/duplicates-logic.js');
  await loadScript('../js/pages/parent-check-logic.js');
  await loadScript('../js/pages/dashboard-bi.js');
  await loadScript('../js/pages/page-dashboard.js');
  await loadScript('../js/pages/import-rattachements-logic.js');
  await loadScript('../js/pages/import-sens-inverse-logic.js');
  await loadScript('../js/pages/import-rangs-logic.js');
  await loadScript('../js/pages/import-correspondances-logic.js');
  await loadScript('../js/pages/import-recap-logic.js');
  await loadScript('../js/pages/anomalies-panel.js');
  await loadScript('../js/pages/page-controle-gestion.js');
  await loadScript('../js/pages/duplicates-ui.js');
  await loadScript('../js/pages/parent-check-ui.js');
  await loadScript('../js/pages/ope-types-logic.js');
  await loadScript('../js/pages/page-ope.js');
  await loadScript('../js/pages/finance-notes-logic.js');
  await loadScript('../js/pages/page-finance-notes.js');
  await loadScript('../js/pages/import-historique-logic.js');
  await loadScript('../js/pages/import-waiting-logic.js');
  await loadScript('../js/pages/structure-compare-logic.js');
  await loadScript('../js/pages/import-lots-logic.js');
  await loadScript('../js/pages/import-form.js');
  await loadScript('../js/pages/import-detail-logic.js');
  await loadScript('../js/pages/import-rattachements.js');
  await loadScript('../js/pages/import-sens-inverse.js');
  await loadScript('../js/pages/import-correspondances.js');
  await loadScript('../js/pages/import-recap.js');
  await loadScript('../js/pages/page-import-historique.js');
  await loadScript('../js/pages/finance-v2-logic.js');
  await loadScript('../js/pages/finance-v2-import-logic.js');
  await loadScript('../js/pages/page-finance-v2-import.js');
  await loadScript('../js/pages/page-finance-v2-structure.js');
  await loadScript('../js/pages/page-finance-v2.js');
  window.__SUIVI_SKIP_AUTOINIT__ = true;
  await loadScript('../js/app.js');

  // Outil de signature (signature/, URL dédiée) : mêmes fichiers que la vraie page, hors index.html/boot.js.
  window.SIG_ROOT = location.origin + '/signature/';
  await loadScript('../signature/vendor/pdf-lib/pdf-lib.min.js');
  await loadScript('../signature/js/util.js');
  await loadScript('../signature/js/acl.js');
  await loadScript('../signature/js/pdf-stamp.js');
  await loadScript('../signature/js/grist-io.js');
  await loadScript('../signature/js/signer.js');
  await loadScript('../signature/js/pdf-view.js');
  await loadScript('../signature/js/app.js');

  // Test suites, one per audited feature.
  await loadScript('suite-kanban.js');
  await loadScript('suite-kanban-filtres-recherche.js');
  await loadScript('suite-kanban-bailleur.js');
  await loadScript('suite-kanban-a-classer.js');
  await loadScript('suite-kanban-tous-les-projets.js');
  await loadScript('suite-help-tooltip.js');
  await loadScript('suite-date-input.js');
  await loadScript('suite-project-modal.js');
  await loadScript('suite-project-modal-complements.js');
  await loadScript('suite-project-modal-email-porteur.js');
  await loadScript('suite-project-modal-edition-jamais-bloquante.js');
  await loadScript('suite-project-modal-ecrit-le-modifie.js');
  await loadScript('suite-ecrit-le-modifie-partout.js');
  await loadScript('suite-modale-contraste-champs.js');
  await loadScript('suite-theme-sombre.js');
  await loadScript('suite-modale-projet-suivant.js');
  await loadScript('suite-project-modal-cofinancement.js');
  await loadScript('suite-project-modal-ope-multiples.js');
  await loadScript('suite-modale-pieces-jointes-croix.js');
  await loadScript('suite-bailleur-ope.js');
  await loadScript('suite-ope-totaux.js');
  await loadScript('suite-colonnes-reference.js');
  await loadScript('suite-references-simples.js');
  await loadScript('suite-person-modal.js');
  await loadScript('suite-person-create.js');
  await loadScript('suite-poste-modal.js');
  await loadScript('suite-ope-modal.js');
  await loadScript('suite-structure-modal.js');
  await loadScript('suite-administratif.js');
  await loadScript('suite-administratif-convention-pdf.js');
  await loadScript('suite-administratif-derniere-action.js');
  await loadScript('suite-administratif-conventions-structure.js');
  await loadScript('suite-visa-mail.js');
  await loadScript('suite-liens-surs.js');
  await loadScript('suite-hotes-widgets-imbriques.js');
  await loadScript('suite-memoire-par-document.js');
  await loadScript('suite-installation.js');
  await loadScript('suite-installation-filtres.js');
  await loadScript('suite-todo.js');
  await loadScript('suite-todo-complements.js');
  await loadScript('suite-bridge.js');
  await loadScript('suite-bridge-complements.js');
  await loadScript('suite-redaction.js');
  await loadScript('suite-redaction-variables.js');
  await loadScript('suite-pp-reader.js');
  await loadScript('suite-signature.js');
  await loadScript('suite-instances.js');
  await loadScript('suite-instances-complements.js');
  await loadScript('suite-instances-heure-fin.js');
  await loadScript('suite-instances-schema-gel.js');
  await loadScript('suite-instances-cellule-general.js');
  await loadScript('suite-instances-print.js');
  await loadScript('suite-instances-premiere.js');
  await loadScript('suite-instances-relecture.js');
  await loadScript('suite-instances-invitation.js');
  await loadScript('suite-instances-recap.js');
  await loadScript('suite-instances-links.js');
  await loadScript('suite-instances-notes.js');
  await loadScript('suite-instances-move.js');
  await loadScript('suite-instances-recap-dnd.js');
  await loadScript('suite-instances-programmes.js');
  await loadScript('suite-instances-cellule.js');
  await loadScript('suite-instances-options.js');
  await loadScript('suite-instances-glisser-balayage.js');
  await loadScript('suite-instances-acces.js');
  await loadScript('suite-undo.js');
  await loadScript('suite-instances-undo.js');
  await loadScript('suite-annuaire.js');
  await loadScript('suite-dashboard.js');
  await loadScript('suite-alerts.js');
  await loadScript('suite-ope-control.js');
  await loadScript('suite-dashboard-attribue-ope.js');
  await loadScript('suite-dashboard-rapprochement.js');
  await loadScript('suite-dashboard-sans-numero-ope.js');
  await loadScript('suite-annees-une-seule-liste.js');
  await loadScript('suite-dashboard-bailleur-ope.js');
  await loadScript('suite-dashboard-axe-reattrib.js');
  await loadScript('suite-dashboard-rattache.js');
  await loadScript('suite-dashboard-date-limite.js');
  await loadScript('suite-dashboard-alerts-page.js');
  await loadScript('suite-dashboard-import-attente.js');
  await loadScript('suite-controle-gestion.js');
  await loadScript('suite-dashboard-decisions-alerte.js');
  await loadScript('suite-structure-compare.js');
  await loadScript('suite-controle-ecrire-bout-en-bout.js');
  await loadScript('suite-controle-declare-dernier-envoi.js');
  await loadScript('suite-controle-ope-pas-dans-grist.js');
  await loadScript('suite-signaler.js');
  await loadScript('suite-controle-jamais-a-la-main.js');
  await loadScript('suite-clic-exterieur.js');
  await loadScript('suite-copier-valeurs.js');
  await loadScript('suite-code-couleur-hors-finance.js');
  await loadScript('suite-budget-ecran.js');
  await loadScript('suite-controle-aucune-fenetre.js');
  await loadScript('suite-retirer-ope-dossier-sans-numero.js');
  await loadScript('suite-import-installe-ub-invest.js');
  await loadScript('suite-import-part-sans-masse.js');
  await loadScript('suite-project-modal-sans-masse.js');
  await loadScript('suite-ecrire-retour-embarque.js');
  await loadScript('suite-filtres-partout.js');
  await loadScript('suite-montants-negatifs.js');
  await loadScript('suite-libelles-clairs.js');
  await loadScript('suite-structure-comptage-export.js');
  await loadScript('suite-import-noms-jamais-tronques.js');
  await loadScript('suite-dashboard-bi.js');
  await loadScript('suite-xlsx-reader.js');
  await loadScript('suite-import-historique.js');
  await loadScript('suite-import-historique-ope-multiples.js');
  await loadScript('suite-import-ope-rangs.js');
  await loadScript('suite-import-textes.js');
  await loadScript('suite-import-type-projet.js');
  await loadScript('suite-type-projet-partout.js');
  await loadScript('suite-import-commentaires.js');
  await loadScript('suite-search-select.js');
  await loadScript('suite-listes-recherche.js');
  await loadScript('suite-import-reversement.js');
  await loadScript('suite-import-relecture.js');
  await loadScript('suite-import-bailleur.js');
  await loadScript('suite-import-instance.js');
  await loadScript('suite-import-decision-numero.js');
  await loadScript('suite-import-ope-sans-numero-reconnu.js');
  await loadScript('suite-import-libelle-ligne-budgetaire.js');
  await loadScript('suite-import-annees-programme.js');
  await loadScript('suite-import-notes-dates.js');
  await loadScript('suite-import-dates-fin.js');
  await loadScript('suite-import-couleurs.js');
  await loadScript('suite-import-type-ope-icone.js');
  await loadScript('suite-import-bailleur-resolution.js');
  await loadScript('suite-import-fenetres-sans-doublon.js');
  await loadScript('suite-import-choix-puis-ecrire.js');
  await loadScript('suite-import-appliquer-aux-autres.js');
  await loadScript('suite-import-libelles-nom.js');
  await loadScript('suite-import-ecrire-retour-visible.js');
  await loadScript('suite-import-rh-pool.js');
  await loadScript('suite-import-colonnes.js');
  await loadScript('suite-import-ecarts-groupes.js');
  await loadScript('suite-import-plus-tard.js');
  await loadScript('suite-import-tri-filtre.js');
  await loadScript('suite-import-fenetre-ecriture.js');
  await loadScript('suite-import-compteurs-filtres.js');
  await loadScript('suite-import-montant-attribue.js');
  await loadScript('suite-import-recherche.js');
  await loadScript('suite-import-nom-annee.js');
  await loadScript('suite-import-projet-pris.js');
  await loadScript('suite-import-deplacer-ope.js');
  await loadScript('suite-import-sens-inverse.js');
  await loadScript('suite-import-correspondances.js');
  await loadScript('suite-import-recap.js');
  await loadScript('suite-import-rattachements.js');
  await loadScript('suite-import-lots.js');
  await loadScript('suite-ub-une-ligne-un-financement.js');
  await loadScript('suite-source-guard.js');
  await loadScript('suite-acronymes-ecrases.js');
  await loadScript('suite-import-form.js');
  await loadScript('suite-import-detail.js');
  await loadScript('suite-import-bo-fichier-reel.js');
  await loadScript('suite-import-bo-relecture.js');
  await loadScript('suite-import-bo-masse.js');
  await loadScript('suite-access-diagnostic.js');
  await loadScript('suite-brouillon-droits.js');
  await loadScript('suite-performance.js');
  await loadScript('suite-perf-trace.js');
  await loadScript('suite-column-audit.js');
  await loadScript('suite-structure-audit.js');
  await loadScript('suite-structure-decisions.js');
  await loadScript('suite-deletion-history.js');
  await loadScript('suite-duplicates.js');
  await loadScript('suite-duplicates-ui.js');
  await loadScript('suite-navigation.js');
  await loadScript('suite-ouverture-sans-ecriture.js');
  await loadScript('suite-new-tab.js');
  await loadScript('suite-new-tab-balayage.js');
  await loadScript('suite-parcours-mesure-nouvel-onglet.js');
  await loadScript('suite-subnav.js');
  await loadScript('suite-financeur-sous-header.js');
  await loadScript('suite-financeur-reel.js');
  await loadScript('suite-ope-types.js');
  await loadScript('suite-safe-schema.js');
  await loadScript('suite-plan-engagement-rh.js');
  await loadScript('suite-ope-reversement.js');
  await loadScript('suite-project-modal-reversement.js');
  await loadScript('suite-nav-history.js');
  await loadScript('suite-utils.js');
  await loadScript('suite-filtres-complements.js');
  await loadScript('suite-filtres-partages.js');
  await loadScript('suite-admin-group.js');
  await loadScript('suite-accessibilite.js');
  await loadScript('suite-echap-ferme.js');
  await loadScript('suite-fenetre-base-commune.js');
  await loadScript('suite-fiche-budget-mise-en-page.js');
  await loadScript('suite-nom-projet.js');
  await loadScript('suite-da-vert-valide.js');
  await loadScript('suite-zero-impasse.js');
  await loadScript('suite-projet-parent.js');
  await loadScript('suite-type-arret.js');
  await loadScript('suite-modale-projet-famille.js');
  await loadScript('suite-fenetre-etroite.js');
  await loadScript('suite-entete-responsive.js');
  await loadScript('suite-place-au-contenu.js');
  await loadScript('suite-grise.js');
  await loadScript('suite-zones-clic.js');
  await loadScript('suite-ou-en-est-il.js');
  await loadScript('suite-finance-v2.js');
  await loadScript('suite-finance-v2-import.js');
  await loadScript('suite-traces-debug.js');
  await loadScript('suite-demarrage-reel.js');
  await loadScript('suite-lien-ub-invest.js');
  await loadScript('suite-publication-prod.js');
  await loadScript('suite-filet-tests.js'); // le rapport de chargement ci-dessus, relu comme un test : ouvrir tests/index.html à la main montre aussi une suite qui plante
  await loadScript('suite-csp.js'); // toujours la dernière : elle vérifie qu'aucune autre suite n'a été bloquée par la CSP

  await window.CoreGrist.ready();
  await window.runAllTests();
}

main().catch(err => {
  window.__LOADER_ERROR__ = String(err && err.stack || err); // tests/run-headless.js le lit tout de suite, sans attendre un résumé qui ne viendra pas
  document.getElementById('test-results').innerHTML = `<pre style="color:#b42318">${window.__LOADER_ERROR__.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</pre>`;
});
